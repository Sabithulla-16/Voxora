import * as FileSystem from 'expo-file-system/legacy';
import pako from 'pako';

export interface ParsedPdfResult {
  pageImages: string[];
  extractedText: string;
  pageCount: number;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

function base64ToBinaryString(b64: string): string {
  const len = b64.length;
  let res = '';
  for (let i = 0; i < len; i += 4) {
    const c0 = b64.charCodeAt(i);
    const c1 = b64.charCodeAt(i + 1);
    const c2 = b64.charCodeAt(i + 2);
    const c3 = b64.charCodeAt(i + 3);

    const b0 = B64_LOOKUP[c0];
    const b1 = B64_LOOKUP[c1];
    const b2 = B64_LOOKUP[c2];
    const b3 = B64_LOOKUP[c3];

    res += String.fromCharCode((b0 << 2) | (b1 >> 4));
    if (c2 !== 61) {
      res += String.fromCharCode(((b1 & 15) << 4) | (b2 >> 2));
    }
    if (c3 !== 61) {
      res += String.fromCharCode(((b2 & 3) << 6) | b3);
    }
  }
  return res;
}

function binaryToBase64(str: string): string {
  let result = '';
  const len = str.length;
  const rem = len % 3;
  const mainLen = len - rem;

  for (let i = 0; i < mainLen; i += 3) {
    const chunk = (str.charCodeAt(i) << 16) | (str.charCodeAt(i + 1) << 8) | str.charCodeAt(i + 2);
    result +=
      B64_CHARS[(chunk >> 18) & 63] +
      B64_CHARS[(chunk >> 12) & 63] +
      B64_CHARS[(chunk >> 6) & 63] +
      B64_CHARS[chunk & 63];
  }

  if (rem === 1) {
    const chunk = str.charCodeAt(mainLen) << 16;
    result += B64_CHARS[(chunk >> 18) & 63] + B64_CHARS[(chunk >> 12) & 63] + '==';
  } else if (rem === 2) {
    const chunk = (str.charCodeAt(mainLen) << 16) | (str.charCodeAt(mainLen + 1) << 8);
    result +=
      B64_CHARS[(chunk >> 18) & 63] +
      B64_CHARS[(chunk >> 12) & 63] +
      B64_CHARS[(chunk >> 6) & 63] +
      '=';
  }

  return result;
}

/**
 * Parses a PDF file to extract embedded high-res page images and text content.
 * 100% self-contained and Hermes/React Native safe without external polyfill dependencies.
 */
export async function parsePdfFile(localUri: string): Promise<ParsedPdfResult> {
  try {
    const base64Data = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!base64Data || typeof base64Data !== 'string') {
      return { pageImages: [], extractedText: '', pageCount: 0 };
    }

    const str = base64ToBinaryString(base64Data);

    // 1. Extract embedded JPEG images (/Filter /DCTDecode)
    const pageImages: string[] = [];
    let idx = 0;
    while (true) {
      const p1 = str.indexOf('/Filter /DCTDecode', idx);
      const p2 = str.indexOf('/Filter/DCTDecode', idx);
      let fIdx = -1;
      if (p1 !== -1 && p2 !== -1) fIdx = Math.min(p1, p2);
      else fIdx = p1 !== -1 ? p1 : p2;

      if (fIdx === -1) break;

      const streamStart = str.indexOf('stream', fIdx);
      if (streamStart !== -1) {
        let start = streamStart + 6;
        if (str.charCodeAt(start) === 13) start++; // \r
        if (str.charCodeAt(start) === 10) start++; // \n
        const end = str.indexOf('endstream', start);
        if (end !== -1 && end > start) {
          const imgSlice = str.slice(start, end);
          if (imgSlice.length > 5000) {
            // Valid page images are typically > 5KB
            const imgB64 = binaryToBase64(imgSlice);
            pageImages.push(`data:image/jpeg;base64,${imgB64}`);
          }
        }
      }
      idx = fIdx + 17;
    }

    // 2. Count pages from PDF catalog
    const pageMatches = str.match(/\/Type\s*\/Page[^s]/g);
    const catalogPageCount = pageMatches ? pageMatches.length : 0;

    // 3. Extract text streams (/Filter /FlateDecode)
    idx = 0;
    const textLines: string[] = [];
    while (true) {
      const fIdx = str.indexOf('/Filter /FlateDecode', idx);
      if (fIdx === -1) break;
      const streamStart = str.indexOf('stream', fIdx);
      if (streamStart !== -1) {
        let start = streamStart + 6;
        if (str.charCodeAt(start) === 13) start++;
        if (str.charCodeAt(start) === 10) start++;
        const end = str.indexOf('endstream', start);
        if (end !== -1 && end > start) {
          try {
            const deflatedStr = str.slice(start, end);
            const deflatedBytes = new Uint8Array(deflatedStr.length);
            for (let b = 0; b < deflatedStr.length; b++) {
              deflatedBytes[b] = deflatedStr.charCodeAt(b);
            }
            const inflatedRaw = pako.inflate(deflatedBytes);
            let inflated = '';
            for (let i = 0; i < inflatedRaw.length; i++) {
              inflated += String.fromCharCode(inflatedRaw[i]);
            }

            // Extract text enclosed in parens before Tj, TJ, etc.
            const regex = /\(([^)]{1,500})\)\s*(?:Tj|TJ|'|")/g;
            let match: RegExpExecArray | null;
            let streamText = '';
            while ((match = regex.exec(inflated)) !== null) {
              const rawToken = match[1];
              const cleanToken = rawToken.replace(/\\[0-9]{3}/g, ' ').replace(/\\./g, '').trim();
              if (cleanToken.length > 0 && /[a-zA-Z0-9]/.test(cleanToken)) {
                streamText += (streamText ? ' ' : '') + cleanToken;
              }
            }
            if (streamText.length > 3) {
              textLines.push(streamText);
            }
          } catch {
            // Compressed stream was not text
          }
        }
      }
      idx = fIdx + 20;
    }

    const extractedText = textLines.join('\n\n');
    const pageCount = Math.max(catalogPageCount, pageImages.length, extractedText ? 1 : 0);

    return {
      pageImages,
      extractedText,
      pageCount,
    };
  } catch (err) {
    console.warn('[PdfParser] Failed to parse PDF:', err);
    return { pageImages: [], extractedText: '', pageCount: 0 };
  }
}
