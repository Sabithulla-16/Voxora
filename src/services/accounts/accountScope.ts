import * as FileSystem from 'expo-file-system/legacy';
import { extractVoxoraDigits } from '@voxora/shared';
import { SecureStorage } from '../storage/secureSession';

/**
 * Pure TypeScript SHA-256 implementation.
 * Enables synchronous, deterministic, zero-native-dependency accountId derivation
 * across all platforms (iOS, Android, Web, and Vitest/Node).
 */
function sha256Hex(ascii: string): string {
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let i = 0,
    j = 0;
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  let hash: number[] = [];
  let k: number[] = [];
  let primeCounter = 0;

  const isComposite: { [n: number]: boolean } = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  hash = hash.slice(0, 8);

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);

    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15],
        w2 = w[i - 2];
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (i < 16 ? w[i] : (w[i - 16] + s0 + w[i - 7] + s1) | 0) | 0;

      const s0Hash = ((hash[0] >>> 2) | (hash[0] << 30)) ^ ((hash[0] >>> 13) | (hash[0] << 19)) ^ ((hash[0] >>> 22) | (hash[0] << 10));
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const t2 = (s0Hash + maj) | 0;

      const s1Hash = ((hash[4] >>> 6) | (hash[4] << 26)) ^ ((hash[4] >>> 11) | (hash[4] << 21)) ^ ((hash[4] >>> 25) | (hash[4] << 7));
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const t1 = (hash[7] + s1Hash + ch + k[i] + w[i]) | 0;

      hash = [(t1 + t2) | 0, hash[0], hash[1], hash[2], (hash[3] + t1) | 0, hash[4], hash[5], hash[6]];
    }

    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (let b = 3; b >= 0; b--) {
      const byte = (hash[i] >> (b * 8)) & 255;
      result += (byte < 16 ? '0' : '') + byte.toString(16);
    }
  }

  return result;
}

/**
 * Account ID derivation:
 * Derives a deterministic 16-character hex accountId from a phone number using SHA-256.
 *
 * Why SHA-256 truncated:
 * 1. Safe Filesystem & SQLite Names: Phone numbers contain spaces, '+', or country prefixes
 *    which cause file path escaping issues or path traversal vulnerabilities on Android, iOS,
 *    and Windows filesystems. Pure hex [0-9a-f] is cross-platform safe.
 * 2. Privacy & Anti-Leakage: Prevents leaking the user's raw phone number in cleartext directory
 *    listings, backup archives, or SQLite database filenames (e.g. "voxora_a1b2c3d4e5f60718.db").
 * 3. Collision Resistance: 16 hex characters provide 64 bits of cryptographic entropy, guaranteeing
 *    practically zero collision probability among accounts on any single device (birthday collision
 *    bound ~ 2^32 accounts).
 */
export function deriveAccountId(number: string): string {
  const digits = extractVoxoraDigits(number);
  const normalized = digits.length >= 10 ? digits.slice(-10) : digits || number.trim();
  const fullHash = sha256Hex(normalized);
  return fullHash.slice(0, 16);
}

export interface AccountScope {
  number: string;
  accountId: string;
  dbName: string;
  filesRoot: string;
  mediaDirectory: string;
  avatarsDirectory: string;
  voiceDirectory: string;
  secureKeys: {
    ACCESS_TOKEN: string;
    REFRESH_TOKEN: string;
    FCM_TOKEN: string;
    APP_LOCK_PIN_HASH: string;
    APP_LOCK_PIN_SALT: string;
    PENDING_FCM: string;
    PROFILE_DATA: string;
  };
}

export function buildAccountScope(number: string): AccountScope {
  const accountId = deriveAccountId(number);
  const docDir = FileSystem.documentDirectory || '';
  const filesRoot = `${docDir}accounts/${accountId}/`;

  return {
    number,
    accountId,
    dbName: `voxora_${accountId}.db`,
    filesRoot,
    mediaDirectory: `${filesRoot}media/`,
    avatarsDirectory: `${filesRoot}avatars/`,
    voiceDirectory: `${filesRoot}voice/`,
    secureKeys: {
      ACCESS_TOKEN: `session.${accountId}.access_token`,
      REFRESH_TOKEN: `session.${accountId}.refresh_token`,
      FCM_TOKEN: `session.${accountId}.fcm_token`,
      APP_LOCK_PIN_HASH: `session.${accountId}.pin_hash`,
      APP_LOCK_PIN_SALT: `session.${accountId}.pin_salt`,
      PENDING_FCM: `session.${accountId}.pending_fcm`,
      PROFILE_DATA: `session.${accountId}.profile_data`,
    },
  };
}

// Active in-memory scope singleton
let activeScope: AccountScope | null = null;

// Global accounts index key (only stores lastActiveNumber to prefill login field)
const ACCOUNTS_INDEX_KEY = 'vox_accounts_index';

export interface AccountsIndexData {
  lastActiveNumber?: string;
}

export const accountScope = {
  deriveAccountId,

  setActiveScope(scope: AccountScope | null) {
    activeScope = scope;
  },

  getActiveScope(): AccountScope | null {
    return activeScope;
  },

  requireActiveScope(): AccountScope {
    if (!activeScope) {
      throw new Error('No active account session. Cannot access scoped account data.');
    }
    return activeScope;
  },

  getScopeForNumber(number: string): AccountScope {
    return buildAccountScope(number);
  },

  /**
   * Reads the global accounts index.
   * Stores solely the last signed-in number to prefill the login field.
   */
  async getLastActiveNumber(): Promise<string | null> {
    try {
      const raw = await SecureStorage.getItem(ACCOUNTS_INDEX_KEY);
      if (!raw) return null;
      const data: AccountsIndexData = JSON.parse(raw);
      return data.lastActiveNumber || null;
    } catch {
      return null;
    }
  },

  /**
   * Sets or updates the last signed-in number in the global index.
   */
  async setLastActiveNumber(number: string | null): Promise<void> {
    try {
      if (number) {
        await SecureStorage.setItem(ACCOUNTS_INDEX_KEY, JSON.stringify({ lastActiveNumber: number }));
      } else {
        await SecureStorage.removeItem(ACCOUNTS_INDEX_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  },
};
