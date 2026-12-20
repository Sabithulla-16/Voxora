import * as FileSystem from 'expo-file-system/legacy';
import { accountScope, buildAccountScope, AccountScope } from './accountScope';
import { SecureSession } from '../storage/secureSession';
import { getDatabase, closeActiveDatabase, deleteAccountDatabase } from '../../database/db';
import { wsClient } from '../websocket/client';
import { mediaTransport } from '../media/mediaTransport';
import { presenceService } from '../presence/presenceService';
import { notificationService } from '../notifications/notificationService';
import { securityService } from '../security/securityService';
import { contactsRepository } from '../../database/repositories/contactsRepository';
import { conversationsRepository } from '../../database/repositories/conversationsRepository';
import { messagesRepository } from '../../database/repositories/messagesRepository';
import { settingsRepository } from '../../database/repositories/settingsRepository';
import { blockedRepository } from '../../database/repositories/blockedRepository';
import { attachmentsRepository } from '../../database/repositories/attachmentsRepository';
import { AuthApi } from '../api/auth';
import { DevicesApi } from '../api/devices';

export interface OpenAccountProfile {
  displayName?: string;
  about?: string;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
}

export interface CloseAccountOptions {
  eraseData?: boolean;
}

export const accountLifecycle = {
  /**
   * Initializes and opens an account session.
   * Sets active scope, ensures local directories exist, opens/migrates the SQLite DB,
   * connects the WebSocket, and re-registers the push token.
   */
  async openAccount(
    number: string,
    tokens?: { accessToken: string; refreshToken: string },
    profile?: OpenAccountProfile
  ): Promise<AccountScope> {
    const scope = accountScope.getScopeForNumber(number);
    accountScope.setActiveScope(scope);

    if (tokens) {
      await SecureSession.saveSession({
        number,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      });
    }

    await accountScope.setLastActiveNumber(number);

    // 1. Ensure scoped directory trees exist
    await Promise.all([
      FileSystem.makeDirectoryAsync(scope.filesRoot, { intermediates: true }).catch(() => {}),
      FileSystem.makeDirectoryAsync(scope.mediaDirectory, { intermediates: true }).catch(() => {}),
      FileSystem.makeDirectoryAsync(scope.avatarsDirectory, { intermediates: true }).catch(() => {}),
      FileSystem.makeDirectoryAsync(scope.voiceDirectory, { intermediates: true }).catch(() => {}),
    ]);

    // 2. Open and migrate that DB
    await getDatabase();

    // 3. Save profile metadata if provided
    if (profile) {
      await settingsRepository.updateProfile({
        displayName: profile.displayName,
        about: profile.about,
        avatarKind: profile.avatarKind,
        avatarValue: profile.avatarValue,
      });
    }

    // 4. Start WebSocket
    wsClient.connect();

    // 5. Re-register FCM push token and sync any pending token
    notificationService.registerForPushNotifications().catch(() => {});
    DevicesApi.syncPendingPushToken().catch(() => {});

    // 6. Flush any queued offline logouts from other sessions
    AuthApi.syncPendingLogouts().catch(() => {});

    // 7. Background sync latest server profile & privacy
    AuthApi.getProfile()
      .then((p) => {
        if (p) {
          settingsRepository.updateProfile({
            displayName: p.displayName || undefined,
            about: p.about || undefined,
            avatarKind: p.avatar?.kind === 'photo' ? 'initial' : p.avatar?.kind,
            avatarValue: p.avatar?.value,
          }).catch(() => {});
        }
      })
      .catch(() => {});

    settingsRepository.fetchServerPrivacy().catch(() => {});

    return scope;
  },

  /**
   * Closes the active account session: stops transports, closes WebSocket normally,
   * closes SQLite DB, cancels all notifications, and resets all in-memory repository caches.
   * If eraseData is true, deletes that account's database file, files directory, and secure keys.
   */
  async closeAccount(options: CloseAccountOptions = {}): Promise<void> {
    const scope = accountScope.getActiveScope();

    // 1. Stop transports and active jobs
    mediaTransport.reset();
    presenceService.reset();

    // 2. Close WebSocket with normal closure (code 1000)
    wsClient.disconnect();
    wsClient.reset();

    // 3. Close the active SQLite DB
    await closeActiveDatabase();

    // 4. Cancel all local notifications
    await notificationService.cancelAllNotifications();

    // 5. Clear all in-memory repository caches and subscriptions
    contactsRepository.reset();
    conversationsRepository.reset();
    messagesRepository.reset();
    settingsRepository.reset();
    blockedRepository.reset();
    attachmentsRepository.reset();
    securityService.reset();

    if (scope) {
      if (options.eraseData) {
        // Permanently delete DB, files root, and secure keys
        await deleteAccountDatabase(scope.accountId);
        await FileSystem.deleteAsync(scope.filesRoot, { idempotent: true }).catch(() => {});
        await SecureSession.eraseAccountKeys(scope.accountId);

        const lastNumber = await accountScope.getLastActiveNumber();
        if (lastNumber === scope.number) {
          await accountScope.setLastActiveNumber(null);
        }
      } else {
        // Keep data on device: clear tokens so password is required to log back in
        await SecureSession.clearSession();
      }
    }

    accountScope.setActiveScope(null);
  },

  /**
   * Full logout workflow: calls POST /v1/auth/logout with refresh token first.
   * If offline or network fails, queues the server-side logout for retry and proceeds
   * with local logout immediately.
   */
  async logout(options: CloseAccountOptions = {}): Promise<void> {
    // 1. Remove device push token from backend
    await DevicesApi.deletePushToken().catch(() => {});

    const refreshToken = await SecureSession.getRefreshToken();
    if (refreshToken) {
      try {
        await AuthApi.logout(refreshToken);
      } catch (err: any) {
        // If network failed, queue token for retry on next network connection
        console.warn('[AccountLifecycle] Server logout network failure, queued for retry:', err);
        await AuthApi.queueOfflineLogout(refreshToken);
      }
    }

    await this.closeAccount(options);
  },

  /**
   * Migration of existing local data:
   * On first launch after this change: if a legacy session exists, move the existing
   * single database and media folder into that number's scope; if no session exists,
   * delete the legacy data. Idempotent and safe if interrupted.
   */
  async migrateLegacyDataIfNeeded(): Promise<void> {
    try {
      const legacy = await SecureSession.getLegacySession();
      const docDir = FileSystem.documentDirectory || '';
      const legacyDbPath = `${docDir}SQLite/voxora.db`;
      const legacyMediaDir = `${docDir}media/`;

      if (legacy?.number) {
        const scope = buildAccountScope(legacy.number);
        const targetDbPath = `${docDir}SQLite/${scope.dbName}`;

        // Ensure target directories exist
        await Promise.all([
          FileSystem.makeDirectoryAsync(scope.filesRoot, { intermediates: true }).catch(() => {}),
          FileSystem.makeDirectoryAsync(scope.mediaDirectory, { intermediates: true }).catch(() => {}),
          FileSystem.makeDirectoryAsync(`${docDir}SQLite/`, { intermediates: true }).catch(() => {}),
        ]);

        // Migrate SQLite database file if old file exists and target doesn't
        const dbInfo = await FileSystem.getInfoAsync(legacyDbPath).catch(() => null);
        if (dbInfo?.exists) {
          const targetDbInfo = await FileSystem.getInfoAsync(targetDbPath).catch(() => null);
          if (!targetDbInfo?.exists) {
            await FileSystem.moveAsync({ from: legacyDbPath, to: targetDbPath });
          } else {
            await FileSystem.deleteAsync(legacyDbPath, { idempotent: true }).catch(() => {});
          }
        }

        // Migrate media folder if old media exists
        const mediaInfo = await FileSystem.getInfoAsync(legacyMediaDir).catch(() => null);
        if (mediaInfo?.exists) {
          const targetMediaInfo = await FileSystem.getInfoAsync(scope.mediaDirectory).catch(() => null);
          if (!targetMediaInfo?.exists) {
            await FileSystem.moveAsync({ from: legacyMediaDir, to: scope.mediaDirectory });
          } else {
            await FileSystem.deleteAsync(legacyMediaDir, { idempotent: true }).catch(() => {});
          }
        }

        // Migrate session to scoped secure storage
        await SecureSession.saveSession(legacy);
        await SecureSession.clearLegacySession();
      } else {
        // No active session: purge legacy un-scoped data
        const [dbInfo, mediaInfo] = await Promise.all([
          FileSystem.getInfoAsync(legacyDbPath).catch(() => null),
          FileSystem.getInfoAsync(legacyMediaDir).catch(() => null),
        ]);

        if (dbInfo?.exists) {
          await FileSystem.deleteAsync(legacyDbPath, { idempotent: true }).catch(() => {});
        }
        if (mediaInfo?.exists) {
          await FileSystem.deleteAsync(legacyMediaDir, { idempotent: true }).catch(() => {});
        }

        await SecureSession.clearLegacySession();
      }
    } catch (err) {
      console.warn('[AccountLifecycle] Legacy data migration warning:', err);
    }
  },
};
