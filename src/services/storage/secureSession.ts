import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { accountScope } from '../accounts/accountScope';

export interface UserSession {
  number: string;
  accessToken: string;
  refreshToken: string;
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

// Exported generic storage interface for app preferences
export const SecureStorage = {
  setItem: setStorageItem,
  getItem: getStorageItem,
  removeItem: removeStorageItem,
};

export const SecureSession = {
  /**
   * Persists the active user session securely using per-account scoped keys.
   * Never stores the password on the device.
   */
  async saveSession(session: UserSession): Promise<void> {
    const scope = accountScope.getScopeForNumber(session.number);
    accountScope.setActiveScope(scope);

    await Promise.all([
      setStorageItem(scope.secureKeys.ACCESS_TOKEN, session.accessToken),
      setStorageItem(scope.secureKeys.REFRESH_TOKEN, session.refreshToken),
      accountScope.setLastActiveNumber(session.number),
    ]);
  },

  /**
   * Updates only tokens (e.g. after refresh rotation).
   */
  async updateTokens(accessToken: string, refreshToken: string): Promise<void> {
    const scope = accountScope.getActiveScope();
    if (!scope) return;

    await Promise.all([
      setStorageItem(scope.secureKeys.ACCESS_TOKEN, accessToken),
      setStorageItem(scope.secureKeys.REFRESH_TOKEN, refreshToken),
    ]);
  },

  /**
   * Reads the current session from per-account secure storage.
   */
  async getSession(): Promise<UserSession | null> {
    const lastNumber = await accountScope.getLastActiveNumber();
    if (!lastNumber) {
      return null;
    }

    const scope = accountScope.getScopeForNumber(lastNumber);
    const [accessToken, refreshToken] = await Promise.all([
      getStorageItem(scope.secureKeys.ACCESS_TOKEN),
      getStorageItem(scope.secureKeys.REFRESH_TOKEN),
    ]);

    if (!accessToken || !refreshToken) {
      return null;
    }

    accountScope.setActiveScope(scope);

    return {
      number: lastNumber,
      accessToken,
      refreshToken,
    };
  },

  /**
   * Retrieves the access token for the active account.
   */
  async getAccessToken(): Promise<string | null> {
    let scope = accountScope.getActiveScope();
    if (!scope) {
      await this.getSession();
      scope = accountScope.getActiveScope();
      if (!scope) return null;
    }
    return await getStorageItem(scope.secureKeys.ACCESS_TOKEN);
  },

  /**
   * Retrieves the refresh token for the active account.
   */
  async getRefreshToken(): Promise<string | null> {
    let scope = accountScope.getActiveScope();
    if (!scope) {
      await this.getSession();
      scope = accountScope.getActiveScope();
      if (!scope) return null;
    }
    return await getStorageItem(scope.secureKeys.REFRESH_TOKEN);
  },

  /**
   * Clears the active account session keys.
   */
  async clearSession(): Promise<void> {
    const scope = accountScope.getActiveScope();
    if (scope) {
      await Promise.all([
        removeStorageItem(scope.secureKeys.ACCESS_TOKEN),
        removeStorageItem(scope.secureKeys.REFRESH_TOKEN),
        removeStorageItem(scope.secureKeys.FCM_TOKEN),
        removeStorageItem(scope.secureKeys.APP_LOCK_PIN_HASH),
        removeStorageItem(scope.secureKeys.APP_LOCK_PIN_SALT),
        removeStorageItem(scope.secureKeys.PENDING_FCM),
      ]);
    }
  },

  /**
   * Completely purges all secure keys for a specified accountId (used on erase/delete).
   */
  async eraseAccountKeys(accountId: string): Promise<void> {
    await Promise.all([
      removeStorageItem(`session.${accountId}.access_token`),
      removeStorageItem(`session.${accountId}.refresh_token`),
      removeStorageItem(`session.${accountId}.fcm_token`),
      removeStorageItem(`session.${accountId}.pin_hash`),
      removeStorageItem(`session.${accountId}.pin_salt`),
      removeStorageItem(`session.${accountId}.pending_fcm`),
      removeStorageItem(`session.${accountId}.profile_data`),
    ]);
  },

  /**
   * Stores a pending FCM token for the active account.
   */
  async setPendingFcmToken(token: string | null): Promise<void> {
    const scope = accountScope.getActiveScope();
    if (!scope) return;
    if (token) {
      await setStorageItem(scope.secureKeys.PENDING_FCM, token);
    } else {
      await removeStorageItem(scope.secureKeys.PENDING_FCM);
    }
  },

  /**
   * Retrieves any pending FCM token for the active account.
   */
  async getPendingFcmToken(): Promise<string | null> {
    const scope = accountScope.getActiveScope();
    if (!scope) return null;
    return await getStorageItem(scope.secureKeys.PENDING_FCM);
  },

  // --- Legacy Data Migration Helpers ---
  async getLegacySession(): Promise<UserSession | null> {
    const [number, accessToken, refreshToken] = await Promise.all([
      getStorageItem('vox_session_number'),
      getStorageItem('vox_session_access_token'),
      getStorageItem('vox_session_refresh_token'),
    ]);
    if (!number || !accessToken || !refreshToken) return null;
    return { number, accessToken, refreshToken };
  },

  async clearLegacySession(): Promise<void> {
    await Promise.all([
      removeStorageItem('vox_session_number'),
      removeStorageItem('vox_session_secret'),
      removeStorageItem('vox_session_access_token'),
      removeStorageItem('vox_session_refresh_token'),
      removeStorageItem('vox_pending_fcm_token'),
    ]);
  },
};
