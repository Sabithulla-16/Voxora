import { getDatabase } from '../db';
import { SecureStorage, SecureSession } from '../../services/storage';
import { PrivacyApi } from '../../services/api/privacy';
import { securityService, AutoLockTimeout, SecuritySettings } from '../../services/security/securityService';

export type { AutoLockTimeout, SecuritySettings };

export interface LocalProfile {
  displayName: string;
  about: string;
  avatarUri: string | null;
  phoneNumber: string;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export type NotificationPreviewMode = 'show_all' | 'sender_only' | 'hide_all';

export interface NotificationSettings {
  enabled: boolean;
  sound: boolean;
  vibrate: boolean;
  previewMode: NotificationPreviewMode;
}

export interface PrivacySettings {
  readReceipts: boolean;
  discoverability: boolean;
  linkPreviews: boolean;
  typingIndicators: boolean;
  lastSeen: 'everyone' | 'nobody';
  onlineStatus: 'everyone' | 'same_as_last_seen';
  profileVisibility: 'everyone' | 'nobody';
}

export interface MediaSettings {
  autoDownloadMode: 'always' | 'wifi_only' | 'never';
  autoDownloadVoice: 'wifi' | 'always' | 'never';
  saveToGallery: boolean;
}

export interface CallingSettings {
  useLessDataForCalls: boolean;
  alwaysRelayCalls: boolean;
  speakerDefaultVideo: boolean;
}

interface SettingRow {
  key: string;
  value: string;
  updatedAt: string;
}

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener error
    }
  });
}

/**
 * Settings Repository backed by SQLite `local_settings` table.
 * Provides live subscriptions and strongly typed keys.
 */
class SettingsRepository {
  private seeded = false;

  private async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    try {
      const db = await getDatabase();
      const existing = await db.getAllAsync<SettingRow>('SELECT key, value FROM local_settings');
      const map = new Map(existing.map((r) => [r.key, r.value]));

      // If profile not yet in local_settings, seed from session/secure storage
      if (!map.has('profile.displayName')) {
        const [session, secureName, secureAbout, secureAvatar] = await Promise.all([
          SecureSession.getSession().catch(() => null),
          SecureStorage.getItem('display_name').catch(() => null),
          SecureStorage.getItem('profile_status').catch(() => null),
          SecureStorage.getItem('avatar_uri').catch(() => null),
        ]);

        const displayName = secureName || (session?.number ? `User ${session.number.slice(-4)}` : 'Voxora User');
        const about = secureAbout || 'Available on Voxora';
        const now = new Date().toISOString();

        await db.runAsync(
          'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
          'profile.displayName',
          displayName,
          now
        );
        await db.runAsync(
          'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
          'profile.about',
          about,
          now
        );
        if (secureAvatar) {
          await db.runAsync(
            'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
            'profile.avatarUri',
            secureAvatar,
            now
          );
        }
      }

      this.seeded = true;
    } catch {
      // Ignore seeding error on early access
    }
  }

  /**
   * Retrieves a setting by key, with optional default value.
   */
  async get(key: string, defaultValue: string | null = null): Promise<string | null> {
    await this.ensureSeeded();
    try {
      const db = await getDatabase();
      const row = await db.getFirstAsync<SettingRow>(
        'SELECT value FROM local_settings WHERE key = ?',
        key
      );
      return row ? row.value : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  /**
   * Sets or updates a setting by key.
   */
  async set(key: string, value: string): Promise<void> {
    await this.ensureSeeded();
    const db = await getDatabase();
    await db.runAsync(
      'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
      key,
      value,
      new Date().toISOString()
    );
    notifyListeners();
  }

  /**
   * Retrieves the current user profile from local_settings.
   * PhoneNumber is read-only from the verified session.
   */
  async getProfile(): Promise<LocalProfile> {
    await this.ensureSeeded();
    const session = await SecureSession.getSession().catch(() => null);
    const phoneNumber = session?.number || '';

    const [displayName, about, avatarUri, avatarKind, avatarValue] = await Promise.all([
      this.get('profile.displayName', phoneNumber ? `User ${phoneNumber.slice(-4)}` : 'Voxora User'),
      this.get('profile.about', 'Available on Voxora'),
      this.get('profile.avatarUri', null),
      this.get('profile.avatarKind', 'initial'),
      this.get('profile.avatarValue', 'blue'),
    ]);

    return {
      displayName: displayName || 'Voxora User',
      about: about || 'Available on Voxora',
      avatarUri: avatarUri || null,
      phoneNumber,
      avatarKind: (avatarKind as any) || 'initial',
      avatarValue: avatarValue || 'blue',
    };
  }

  /**
   * Updates user profile fields in local_settings.
   * DisplayName is validated, trimmed, and capped at 32 chars.
   */
  async updateProfile(updates: {
    displayName?: string;
    about?: string;
    avatarUri?: string | null;
    avatarKind?: 'initial' | 'preset';
    avatarValue?: string;
  }): Promise<void> {
    await this.ensureSeeded();
    const db = await getDatabase();
    const now = new Date().toISOString();

    if (updates.displayName !== undefined) {
      const trimmed = updates.displayName.trim().slice(0, 32);
      if (trimmed.length > 0) {
        await db.runAsync(
          'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
          'profile.displayName',
          trimmed,
          now
        );
      }
    }

    if (updates.about !== undefined) {
      const trimmedAbout = updates.about.trim().slice(0, 80);
      await db.runAsync(
        'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
        'profile.about',
        trimmedAbout,
        now
      );
    }

    if (updates.avatarUri !== undefined) {
      if (updates.avatarUri) {
        await db.runAsync(
          'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
          'profile.avatarUri',
          updates.avatarUri,
          now
        );
      } else {
        await db.runAsync('DELETE FROM local_settings WHERE key = ?', 'profile.avatarUri');
      }
    }

    if (updates.avatarKind !== undefined) {
      await db.runAsync(
        'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
        'profile.avatarKind',
        updates.avatarKind,
        now
      );
    }

    if (updates.avatarValue !== undefined) {
      await db.runAsync(
        'INSERT OR REPLACE INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)',
        'profile.avatarValue',
        updates.avatarValue,
        now
      );
    }

    notifyListeners();
  }

  /**
   * Retrieves the current appearance theme preference.
   */
  async getTheme(): Promise<ThemePreference> {
    const theme = await this.get('appearance.theme', 'system');
    if (theme === 'light' || theme === 'dark' || theme === 'system') {
      return theme;
    }
    return 'system';
  }

  /**
   * Sets the appearance theme preference.
   */
  async setTheme(theme: ThemePreference): Promise<void> {
    await this.set('appearance.theme', theme);
  }

  /**
   * Retrieves the current notification settings.
   */
  async getNotificationSettings(): Promise<NotificationSettings> {
    const [enabledStr, soundStr, vibrateStr, previewModeStr] = await Promise.all([
      this.get('notifications.enabled', 'true'),
      this.get('notifications.sound', 'true'),
      this.get('notifications.vibrate', 'true'),
      this.get('notifications.previewMode', 'show_all'),
    ]);

    const previewMode = (
      previewModeStr === 'sender_only' || previewModeStr === 'hide_all'
        ? previewModeStr
        : 'show_all'
    ) as NotificationPreviewMode;

    return {
      enabled: enabledStr !== 'false',
      sound: soundStr !== 'false',
      vibrate: vibrateStr !== 'false',
      previewMode,
    };
  }

  /**
   * Updates notification settings in local_settings.
   */
  async updateNotificationSettings(updates: Partial<NotificationSettings>): Promise<void> {
    if (updates.enabled !== undefined) {
      await this.set('notifications.enabled', String(updates.enabled));
    }
    if (updates.sound !== undefined) {
      await this.set('notifications.sound', String(updates.sound));
    }
    if (updates.vibrate !== undefined) {
      await this.set('notifications.vibrate', String(updates.vibrate));
    }
    if (updates.previewMode !== undefined) {
      await this.set('notifications.previewMode', updates.previewMode);
    }
  }

  /**
   * Retrieves current privacy settings.
   */
  async getPrivacySettings(): Promise<PrivacySettings> {
    const [
      readReceiptsStr,
      discoverabilityStr,
      linkPreviewsStr,
      typingIndicatorsStr,
      lastSeenStr,
      onlineStatusStr,
      profileVisibilityStr,
    ] = await Promise.all([
      this.get('privacy.readReceipts', 'true'),
      this.get('privacy.discoverability', 'true'),
      this.get('privacy.linkPreviews', 'false'),
      this.get('privacy.typingIndicators', 'true'),
      this.get('privacy.lastSeen', 'everyone'),
      this.get('privacy.onlineStatus', 'everyone'),
      this.get('privacy.profileVisibility', 'everyone'),
    ]);

    return {
      readReceipts: readReceiptsStr !== 'false',
      discoverability: discoverabilityStr !== 'false',
      linkPreviews: linkPreviewsStr === 'true',
      typingIndicators: typingIndicatorsStr !== 'false',
      lastSeen: (lastSeenStr === 'nobody' ? 'nobody' : 'everyone') as 'everyone' | 'nobody',
      onlineStatus: (onlineStatusStr === 'same_as_last_seen' ? 'same_as_last_seen' : 'everyone') as
        | 'everyone'
        | 'same_as_last_seen',
      profileVisibility: (profileVisibilityStr === 'nobody' ? 'nobody' : 'everyone') as 'everyone' | 'nobody',
    };
  }

  /**
   * Updates privacy settings and immediately synchronizes settings to the server
   * with offline retry queue support.
   */
  async updatePrivacySettings(updates: Partial<PrivacySettings>): Promise<void> {
    const serverPayload: {
      discoverable?: boolean;
      typing_enabled?: boolean;
      last_seen_visibility?: 'everyone' | 'nobody';
      online_visibility?: 'everyone' | 'same_as_last_seen';
      profile_visibility?: 'everyone' | 'nobody';
    } = {};

    if (updates.readReceipts !== undefined) {
      await this.set('privacy.readReceipts', String(updates.readReceipts));
    }
    if (updates.linkPreviews !== undefined) {
      await this.set('privacy.linkPreviews', String(updates.linkPreviews));
    }
    if (updates.discoverability !== undefined) {
      await this.set('privacy.discoverability', String(updates.discoverability));
      serverPayload.discoverable = updates.discoverability;
    }
    if (updates.typingIndicators !== undefined) {
      await this.set('privacy.typingIndicators', String(updates.typingIndicators));
      serverPayload.typing_enabled = updates.typingIndicators;
    }
    if (updates.lastSeen !== undefined) {
      await this.set('privacy.lastSeen', updates.lastSeen);
      serverPayload.last_seen_visibility = updates.lastSeen;
    }
    if (updates.onlineStatus !== undefined) {
      await this.set('privacy.onlineStatus', updates.onlineStatus);
      serverPayload.online_visibility = updates.onlineStatus;
    }
    if (updates.profileVisibility !== undefined) {
      await this.set('privacy.profileVisibility', updates.profileVisibility);
      serverPayload.profile_visibility = updates.profileVisibility;
    }

    if (Object.keys(serverPayload).length > 0) {
      try {
        await PrivacyApi.updatePrivacy(serverPayload);
        await this.set('privacy.pending_sync', 'false');
      } catch (err) {
        console.warn('[SettingsRepository] Privacy server update failed, queued offline sync:', err);
        // Enqueue offline sync for next launch or network restore
        await this.set('privacy.pending_sync', 'true');
      }
    }
  }

  /**
   * Fetches latest privacy settings from server if authenticated and saves to local SQLite.
   */
  async fetchServerPrivacy(): Promise<void> {
    try {
      const token = await SecureSession.getAccessToken().catch(() => null);
      if (!token) return;

      const serverSettings = await PrivacyApi.getPrivacy();
      if (serverSettings) {
        if (serverSettings.discoverable !== undefined) {
          await this.set('privacy.discoverability', String(serverSettings.discoverable));
        }
        if (serverSettings.typing_enabled !== undefined) {
          await this.set('privacy.typingIndicators', String(serverSettings.typing_enabled));
        }
        if (serverSettings.last_seen_visibility) {
          await this.set('privacy.lastSeen', serverSettings.last_seen_visibility);
        }
        if (serverSettings.online_visibility) {
          await this.set('privacy.onlineStatus', serverSettings.online_visibility);
        }
        if (serverSettings.profile_visibility) {
          await this.set('privacy.profileVisibility', serverSettings.profile_visibility);
        }
      }
    } catch {
      // Offline or network error: keep local SQLite values
    }
  }

  /**
   * Retries syncing any queued privacy settings to server.
   */
  async syncPendingPrivacy(): Promise<void> {
    try {
      const pending = await this.get('privacy.pending_sync', 'false');
      if (pending === 'true') {
        const current = await this.getPrivacySettings();
        await PrivacyApi.updatePrivacy({
          discoverable: current.discoverability,
          typing_enabled: current.typingIndicators,
          last_seen_visibility: current.lastSeen,
          online_visibility: current.onlineStatus,
          profile_visibility: current.profileVisibility,
        });
        await this.set('privacy.pending_sync', 'false');
      } else {
        // Sync any server changes down to local SQLite
        await this.fetchServerPrivacy();
      }
    } catch {
      // Keep queued on failure
    }
  }

  /**
   * Retrieves media auto-download preferences.
   */
  async getMediaSettings(): Promise<MediaSettings> {
    const [modeStr, voiceStr, saveStr] = await Promise.all([
      this.get('media.autoDownloadMode', 'never'),
      this.get('media.autoDownload.voice', 'wifi'),
      this.get('media.saveToGallery', 'false'),
    ]);

    const autoDownloadMode =
      modeStr === 'always' || modeStr === 'wifi_only' ? modeStr : 'never';
    const autoDownloadVoice =
      voiceStr === 'always' || voiceStr === 'never' ? voiceStr : 'wifi';

    return {
      autoDownloadMode,
      autoDownloadVoice,
      saveToGallery: saveStr === 'true',
    };
  }

  /**
   * Updates media auto-download preferences.
   */
  async updateMediaSettings(updates: Partial<MediaSettings>): Promise<void> {
    if (updates.autoDownloadMode !== undefined) {
      await this.set('media.autoDownloadMode', updates.autoDownloadMode);
    }
    if (updates.autoDownloadVoice !== undefined) {
      await this.set('media.autoDownload.voice', updates.autoDownloadVoice);
    }
    if (updates.saveToGallery !== undefined) {
      await this.set('media.saveToGallery', String(updates.saveToGallery));
    }
  }

  /**
   * Retrieves security settings including passcode lock, timeouts, and hardware keystore status.
   */
  async getSecuritySettings(): Promise<SecuritySettings> {
    const [appLockStr, timeoutStr, screenSecStr, incognitoStr, hasPin] = await Promise.all([
      this.get('security.appLockEnabled', 'false'),
      this.get('security.autoLockTimeout', 'immediately'),
      this.get('security.screenSecurity', 'false'),
      this.get('security.incognitoKeyboard', 'false'),
      securityService.hasPin(),
    ]);

    const validTimeouts: AutoLockTimeout[] = ['immediately', '1_min', '5_min', '15_min', '1_hour'];
    const autoLockTimeout = validTimeouts.includes(timeoutStr as AutoLockTimeout)
      ? (timeoutStr as AutoLockTimeout)
      : 'immediately';

    return {
      appLockEnabled: appLockStr === 'true' && hasPin,
      autoLockTimeout,
      screenSecurity: screenSecStr === 'true',
      incognitoKeyboard: incognitoStr === 'true',
      hasPin,
    };
  }

  /**
   * Updates security settings in local_settings and updates live security policy.
   */
  async updateSecuritySettings(updates: Partial<Omit<SecuritySettings, 'hasPin'>>): Promise<void> {
    if (updates.appLockEnabled !== undefined) {
      await this.set('security.appLockEnabled', String(updates.appLockEnabled));
    }
    if (updates.autoLockTimeout !== undefined) {
      await this.set('security.autoLockTimeout', updates.autoLockTimeout);
    }
    if (updates.screenSecurity !== undefined) {
      await this.set('security.screenSecurity', String(updates.screenSecurity));
    }
    if (updates.incognitoKeyboard !== undefined) {
      await this.set('security.incognitoKeyboard', String(updates.incognitoKeyboard));
    }

    // Refresh live security policy
    const current = await this.getSecuritySettings();
    securityService.updatePolicy({
      appLockEnabled: current.appLockEnabled,
      autoLockTimeout: current.autoLockTimeout,
    });
  }

  /**
   * Retrieves calling and network preferences from local_settings.
   */
  async getCallingSettings(): Promise<CallingSettings> {
    const [useLessDataStr, alwaysRelayStr, speakerDefaultStr] = await Promise.all([
      this.get('calling.useLessData', 'false'),
      this.get('calling.alwaysRelay', 'false'),
      this.get('calling.speakerDefaultVideo', 'true'),
    ]);

    return {
      useLessDataForCalls: useLessDataStr === 'true',
      alwaysRelayCalls: alwaysRelayStr === 'true',
      speakerDefaultVideo: speakerDefaultStr !== 'false',
    };
  }

  /**
   * Updates calling and network preferences in local_settings.
   */
  async updateCallingSettings(updates: Partial<CallingSettings>): Promise<void> {
    if (updates.useLessDataForCalls !== undefined) {
      await this.set('calling.useLessData', String(updates.useLessDataForCalls));
    }
    if (updates.alwaysRelayCalls !== undefined) {
      await this.set('calling.alwaysRelay', String(updates.alwaysRelayCalls));
    }
    if (updates.speakerDefaultVideo !== undefined) {
      await this.set('calling.speakerDefaultVideo', String(updates.speakerDefaultVideo));
    }
  }

  /**
   * Subscribes to any changes in local_settings.
   */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /**
   * Resets in-memory listeners and seeded flag when the active account changes.
   */
  reset(): void {
    this.seeded = false;
    listeners.clear();
  }
}

export const settingsRepository = new SettingsRepository();
