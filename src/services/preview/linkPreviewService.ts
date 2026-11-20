import { LinkPreviewData } from '../../types/message';
import { getDatabase } from '../../database/db';
import { settingsRepository } from '../../database/repositories/settingsRepository';
import { blockedRepository } from '../../database/repositories/blockedRepository';

/**
 * Decodes common HTML entities into plain text.
 */
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCharCode(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts meta tag content by property or name attribute.
 */
function extractMeta(html: string, attr: string, value: string): string | null {
  // Matches e.g. <meta property="og:title" content="..." /> or <meta content="..." property="og:title" />
  const p1 = new RegExp(`<meta\\s+[^>]*?${attr}=["']${value}["'][^>]*?content=["']([^"']+)["']`, 'i');
  const m1 = html.match(p1);
  if (m1 && m1[1]) return decodeHtmlEntities(m1[1]);

  const p2 = new RegExp(`<meta\\s+[^>]*?content=["']([^"']+)["'][^>]*?${attr}=["']${value}["']`, 'i');
  const m2 = html.match(p2);
  if (m2 && m2[1]) return decodeHtmlEntities(m2[1]);

  return null;
}

/**
 * Link Preview Service
 *
 * Privacy Guarantees:
 * 1. Sender-side only: Only the sender's device fetches preview metadata when the
 *    local 'linkPreviews' toggle is ON.
 * 2. Receivers NEVER contact the external website (preserves receiver IP privacy).
 * 3. Short timeout (3.5s) and strict size caps (<64KB HTML, <25KB embedded image data URI).
 * 4. HTTPS only, no cookies sent or accepted (credentials: 'omit').
 * 5. Blocked contact protection: Previews are never fetched in a chat with a blocked contact.
 * 6. Local SQLite caching to avoid repeated network requests.
 */
class LinkPreviewService {
  /**
   * Extracts the first HTTPS URL from a text message.
   */
  public extractFirstHttpsUrl(text: string): string | null {
    if (!text) return null;
    const match = text.match(/https:\/\/[^\s<>"'{}|\\^`]+[^\s<>"'{}|\\^`.,;:?!)]/i);
    return match ? match[0] : null;
  }

  /**
   * Retrieves a cached link preview from SQLite or fetches from the target website.
   * Returns null if linkPreviews setting is OFF, contact is blocked, URL is invalid, or fetch fails.
   */
  public async getOrFetchPreview(
    text: string,
    recipientNumber?: string
  ): Promise<LinkPreviewData | null> {
    const url = this.extractFirstHttpsUrl(text);
    if (!url) return null;

    // 1. Verify that Link Previews setting is enabled
    const privacy = await settingsRepository.getPrivacySettings();
    if (!privacy.linkPreviews) {
      return null;
    }

    // 2. Never fetch previews if communicating with a blocked contact
    if (recipientNumber) {
      const isBlocked = await blockedRepository.isBlocked(recipientNumber);
      if (isBlocked) {
        return null;
      }
    }

    const db = await getDatabase();

    // 3. Check SQLite cache
    try {
      const cached = await db.getFirstAsync<{
        url: string;
        title: string | null;
        description: string | null;
        imageUrl: string | null;
      }>('SELECT url, title, description, imageUrl FROM link_previews WHERE url = ?', url);

      if (cached && (cached.title || cached.description || cached.imageUrl)) {
        return {
          url: cached.url,
          title: cached.title || undefined,
          description: cached.description || undefined,
          imageUrl: cached.imageUrl || undefined,
        };
      }
    } catch {
      // Ignore cache lookup error, proceed with fetch
    }

    // 4. Fetch HTML metadata from website with timeout & size limits
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'Accept': 'text/html,application/xhtml+xml',
          'User-Agent': 'Mozilla/5.0 (Mobile; Voxora/1.0)',
        },
        credentials: 'omit',
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        return null;
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        return null;
      }

      const contentLength = res.headers.get('content-length');
      if (contentLength && parseInt(contentLength, 10) > 120000) {
        return null;
      }

      const fullText = await res.text();
      // Enforce 64 KB limit on parsed slice
      const htmlSlice = fullText.slice(0, 65536);

      // Extract title
      let title =
        extractMeta(htmlSlice, 'property', 'og:title') ||
        extractMeta(htmlSlice, 'name', 'twitter:title') ||
        extractMeta(htmlSlice, 'name', 'title');

      if (!title) {
        const titleMatch = htmlSlice.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (titleMatch && titleMatch[1]) {
          title = decodeHtmlEntities(titleMatch[1]);
        }
      }

      if (title && title.length > 120) {
        title = title.slice(0, 117) + '...';
      }

      // Extract description
      let description =
        extractMeta(htmlSlice, 'property', 'og:description') ||
        extractMeta(htmlSlice, 'name', 'twitter:description') ||
        extractMeta(htmlSlice, 'name', 'description');

      if (description && description.length > 200) {
        description = description.slice(0, 197) + '...';
      }

      // Extract image URL
      let rawImageUrl =
        extractMeta(htmlSlice, 'property', 'og:image') ||
        extractMeta(htmlSlice, 'name', 'twitter:image') ||
        extractMeta(htmlSlice, 'name', 'thumbnail');

      let resolvedImageUrl: string | undefined;

      if (rawImageUrl) {
        try {
          const abs = new URL(rawImageUrl, url).href;
          if (abs.startsWith('https://')) {
            resolvedImageUrl = abs;
          }
        } catch {
          // Ignore invalid image URL
        }
      }

      // To guarantee receivers never contact the external website,
      // sender fetches the image and embeds it as a compact base64 data URI (<= 25 KB)
      let embeddedImageUrl: string | undefined;
      if (resolvedImageUrl) {
        try {
          const imgController = new AbortController();
          const imgTimeout = setTimeout(() => imgController.abort(), 2000);
          const imgRes = await fetch(resolvedImageUrl, {
            method: 'GET',
            credentials: 'omit',
            signal: imgController.signal,
          });
          clearTimeout(imgTimeout);

          if (imgRes.ok) {
            const imgType = imgRes.headers.get('content-type') || 'image/jpeg';
            if (imgType.startsWith('image/')) {
              const arrayBuffer = await imgRes.arrayBuffer();
              if (arrayBuffer.byteLength > 0 && arrayBuffer.byteLength <= 25000) {
                const base64 = Buffer.from(arrayBuffer).toString('base64');
                embeddedImageUrl = `data:${imgType};base64,${base64}`;
              }
            }
          }
        } catch {
          // Image fetch failed or timed out: omit image, preserve text metadata
        }
      }

      if (!title && !description && !embeddedImageUrl) {
        return null;
      }

      const previewData: LinkPreviewData = {
        url,
        title: title || undefined,
        description: description || undefined,
        imageUrl: embeddedImageUrl,
      };

      // 5. Persist to SQLite cache
      try {
        await db.runAsync(
          `INSERT OR REPLACE INTO link_previews (url, title, description, imageUrl, fetchedAt)
           VALUES (?, ?, ?, ?, ?)`,
          previewData.url,
          previewData.title || null,
          previewData.description || null,
          previewData.imageUrl || null,
          new Date().toISOString()
        );
      } catch {
        // Cache persistence failure is non-fatal
      }

      return previewData;
    } catch {
      clearTimeout(timeoutId);
      return null;
    }
  }
}

export const linkPreviewService = new LinkPreviewService();
