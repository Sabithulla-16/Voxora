import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

export interface UserSession {
  number: string;
  deviceSecret: string;
  accessToken: string;
  refreshToken: string;
}

const KEYS = {
  NUMBER: 'vox_session_number',
  SECRET: 'vox_session_secret',
  ACCESS_TOKEN: 'vox_session_access_token',
  REFRESH_TOKEN: 'vox_session_refresh_token',
  PENDING_FCM: 'vox_pending_fcm_token',
};

// Helper for Base64URL encoding 32 random bytes without padding
function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa !== 'undefined'
      ? btoa(binary)
      : Buffer.from(binary, 'binary').toString('base64');

  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Low-level storage adapter with Web fallback
async function setStorageItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore web storage quota errors
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return await SecureStore.getItemAsync(key);
}

async function removeStorageItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

// Exported generic storage interface for profile / preferences
export const SecureStorage = {
  setItem: setStorageItem,
  getItem: getStorageItem,
  removeItem: removeStorageItem,
};

export const SecureSession = {
  /**
   * Generates a 32-random-byte base64url secret on the device.
   * Never log or display this value.
   */
  async generateDeviceSecret(): Promise<string> {
    const bytes = await Crypto.getRandomBytesAsync(32);
    return toBase64Url(bytes);
  },

  /**
   * Persists the active user session securely.
   */
  async saveSession(session: UserSession): Promise<void> {
    await Promise.all([
      setStorageItem(KEYS.NUMBER, session.number),
      setStorageItem(KEYS.SECRET, session.deviceSecret),
      setStorageItem(KEYS.ACCESS_TOKEN, session.accessToken),
      setStorageItem(KEYS.REFRESH_TOKEN, session.refreshToken),
    ]);
  },

  /**
   * Updates only tokens (e.g. after refresh rotation).
   */
  async updateTokens(accessToken: string, refreshToken: string): Promise<void> {
    await Promise.all([
      setStorageItem(KEYS.ACCESS_TOKEN, accessToken),
      setStorageItem(KEYS.REFRESH_TOKEN, refreshToken),
    ]);
  },

  /**
   * Reads the current session from secure storage.
   */
  async getSession(): Promise<UserSession | null> {
    const [number, deviceSecret, accessToken, refreshToken] = await Promise.all([
      getStorageItem(KEYS.NUMBER),
      getStorageItem(KEYS.SECRET),
      getStorageItem(KEYS.ACCESS_TOKEN),
      getStorageItem(KEYS.REFRESH_TOKEN),
    ]);

    if (!number || !accessToken || !refreshToken) {
      return null;
    }

    return {
      number,
      deviceSecret: deviceSecret ?? '',
      accessToken,
      refreshToken,
    };
  },

  /**
   * Retrieves the access token.
   */
  async getAccessToken(): Promise<string | null> {
    return await getStorageItem(KEYS.ACCESS_TOKEN);
  },

  /**
   * Retrieves the refresh token.
   */
  async getRefreshToken(): Promise<string | null> {
    return await getStorageItem(KEYS.REFRESH_TOKEN);
  },

  /**
   * Clears the user session (log out locally).
   */
  async clearSession(): Promise<void> {
    await Promise.all([
      removeStorageItem(KEYS.NUMBER),
      removeStorageItem(KEYS.SECRET),
      removeStorageItem(KEYS.ACCESS_TOKEN),
      removeStorageItem(KEYS.REFRESH_TOKEN),
      removeStorageItem('vox_app_lock_pin_hash'),
      removeStorageItem('vox_app_lock_pin_salt'),
    ]);
  },

  /**
   * Stores a pending FCM token that failed to send, for retry on next app launch.
   */
  async setPendingFcmToken(token: string | null): Promise<void> {
    if (token) {
      await setStorageItem(KEYS.PENDING_FCM, token);
    } else {
      await removeStorageItem(KEYS.PENDING_FCM);
    }
  },

  /**
   * Retrieves any pending FCM token waiting to be synced.
   */
  async getPendingFcmToken(): Promise<string | null> {
    return await getStorageItem(KEYS.PENDING_FCM);
  },
};
