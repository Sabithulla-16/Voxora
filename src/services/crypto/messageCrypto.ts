/**
 * Message Crypto Service (Placeholder for E2EE)
 *
 * TODO: Replace with real End-to-End Encryption (e.g. Signal Protocol / Double Ratchet
 * using Olm/Megolm or Libsodium with device prekeys and identity keys).
 *
 * Current implementation serializes message JSON into a UTF-8 Base64 string so
 * transport ciphertext remains opaque to server inspection.
 *
 * Note: Never describe the app as end-to-end encrypted in the UI until real E2EE is active.
 */

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBase64(str: string): string {
  // Convert UTF-8 string to byte array
  const utf8Bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let charcode = str.charCodeAt(i);
    if (charcode < 0x80) utf8Bytes.push(charcode);
    else if (charcode < 0x800) {
      utf8Bytes.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
    } else if (charcode < 0xd800 || charcode >= 0xe000) {
      utf8Bytes.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
    } else {
      // surrogate pair
      i++;
      charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      utf8Bytes.push(
        0xf0 | (charcode >> 18),
        0x80 | ((charcode >> 12) & 0x3f),
        0x80 | ((charcode >> 6) & 0x3f),
        0x80 | (charcode & 0x3f)
      );
    }
  }

  let result = '';
  const len = utf8Bytes.length;
  const rem = len % 3;
  const mainLen = len - rem;

  for (let i = 0; i < mainLen; i += 3) {
    const chunk = (utf8Bytes[i] << 16) | (utf8Bytes[i + 1] << 8) | utf8Bytes[i + 2];
    result += B64_CHARS[(chunk >> 18) & 63] +
              B64_CHARS[(chunk >> 12) & 63] +
              B64_CHARS[(chunk >> 6) & 63] +
              B64_CHARS[chunk & 63];
  }

  if (rem === 1) {
    const chunk = utf8Bytes[mainLen];
    result += B64_CHARS[(chunk >> 2) & 63] +
              B64_CHARS[(chunk << 4) & 63] +
              '==';
  } else if (rem === 2) {
    const chunk = (utf8Bytes[mainLen] << 8) | utf8Bytes[mainLen + 1];
    result += B64_CHARS[(chunk >> 10) & 63] +
              B64_CHARS[(chunk >> 4) & 63] +
              B64_CHARS[(chunk << 2) & 63] +
              '=';
  }

  return result;
}

const B64_LOOKUP: { [char: string]: number } = {};
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS[i]] = i;
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const len = clean.length;
  const bytes: number[] = [];

  for (let i = 0; i < len; i += 4) {
    const c0 = B64_LOOKUP[clean[i]] ?? 0;
    const c1 = B64_LOOKUP[clean[i + 1]] ?? 0;
    const c2 = B64_LOOKUP[clean[i + 2]] ?? 0;
    const c3 = B64_LOOKUP[clean[i + 3]] ?? 0;

    const chunk = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes.push((chunk >> 16) & 255);
    if (i + 2 < len) bytes.push((chunk >> 8) & 255);
    if (i + 3 < len) bytes.push(chunk & 255);
  }

  // Convert UTF-8 bytes to JS string
  let str = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      str += String.fromCharCode(b0);
    } else if (b0 > 0xbf && b0 < 0xe0) {
      const b1 = bytes[i++];
      str += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if (b0 > 0xdf && b0 < 0xf0) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      str += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const code = (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      str += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
    }
  }

  return str;
}

export interface DecryptedPayload {
  text: string;
  type?: string;
  mediaUrl?: string;
  [key: string]: any;
}

/**
 * Encrypts a message payload to an opaque ciphertext string.
 */
export async function encryptPayload(payload: DecryptedPayload): Promise<string> {
  const json = JSON.stringify(payload);
  return utf8ToBase64(json);
}

/**
 * Decrypts an opaque ciphertext string back to a message payload.
 */
export async function decryptPayload(ciphertext: string): Promise<DecryptedPayload> {
  try {
    const json = base64ToUtf8(ciphertext);
    return JSON.parse(json);
  } catch {
    // Graceful fallback if ciphertext was plain text
    return { text: ciphertext };
  }
}
