import * as Crypto from 'expo-crypto';
import { AppState, AppStateStatus } from 'react-native';
import { SecureStorage, SecureSession } from '../storage/secureSession';
import { accountScope } from '../accounts/accountScope';

export type AutoLockTimeout = 'immediately' | '1_min' | '5_min' | '15_min' | '1_hour';

export interface SecuritySettings {
  appLockEnabled: boolean;
  autoLockTimeout: AutoLockTimeout;
  screenSecurity: boolean;
  incognitoKeyboard: boolean;
  hasPin: boolean;
}

function getPinKeys() {
  const scope = accountScope.getActiveScope();
  if (scope) {
    return {
      hashKey: scope.secureKeys.APP_LOCK_PIN_HASH,
      saltKey: scope.secureKeys.APP_LOCK_PIN_SALT,
    };
  }
  return {
    hashKey: 'vox_app_lock_pin_hash',
    saltKey: 'vox_app_lock_pin_salt',
  };
}

const TIMEOUT_DURATIONS: Record<AutoLockTimeout, number> = {
  immediately: 0,
  '1_min': 60 * 1000,
  '5_min': 5 * 60 * 1000,
  '15_min': 15 * 60 * 1000,
  '1_hour': 60 * 60 * 1000,
};

type LockListener = (isLocked: boolean) => void;

class SecurityService {
  private isLocked = false;
  private lastBackgroundTime: number | null = null;
  private listeners: Set<LockListener> = new Set();
  private appStateSubscription: ReturnType<typeof AppState.addEventListener> | null = null;
  private initialized = false;

  // Cache settings in-memory for synchronous checks
  private currentTimeout: AutoLockTimeout = 'immediately';
  private appLockEnabled = false;
  private isSystemPickerActive = false;

  /**
   * Marks a system modal activity (e.g. Photo Picker, Camera, File Selector) as active
   * so returning to Voxora does not immediately trigger an auto-lock challenge.
   */
  setSystemPickerActive(active: boolean): void {
    this.isSystemPickerActive = active;
    if (!active) {
      this.lastBackgroundTime = Date.now();
    }
  }

  /**
   * Executes an action with system picker lock exemption.
   */
  async withSystemPicker<T>(action: () => Promise<T>): Promise<T> {
    this.setSystemPickerActive(true);
    try {
      return await action();
    } finally {
      // Delay deactivation by 5 seconds to ensure Android's 'active' AppState event and picker dismiss finishes cleanly
      setTimeout(() => {
        this.setSystemPickerActive(false);
      }, 5000);
    }
  }

  /**
   * Generates a SHA-256 hash of (salt + pin + pepper).
   */
  private async hashPin(pin: string, salt: string): Promise<string> {
    return await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${salt}:${pin}:voxora_secure_pepper_2026`
    );
  }

  /**
   * Checks if an App Lock PIN is configured in secure storage.
   */
  async hasPin(): Promise<boolean> {
    const keys = getPinKeys();
    const hash = await SecureStorage.getItem(keys.hashKey);
    return !!hash;
  }

  /**
   * Sets a new 4-digit PIN in hardware-backed SecureStorage.
   */
  async setPin(pin: string): Promise<void> {
    const saltBytes = await Crypto.getRandomBytesAsync(16);
    let salt = '';
    for (let i = 0; i < saltBytes.byteLength; i++) {
      salt += saltBytes[i].toString(16).padStart(2, '0');
    }
    const hash = await this.hashPin(pin, salt);
    const keys = getPinKeys();
    await SecureStorage.setItem(keys.saltKey, salt);
    await SecureStorage.setItem(keys.hashKey, hash);
  }

  /**
   * Verifies the provided PIN against the securely stored hash.
   */
  async verifyPin(pin: string): Promise<boolean> {
    const keys = getPinKeys();
    const [salt, storedHash] = await Promise.all([
      SecureStorage.getItem(keys.saltKey),
      SecureStorage.getItem(keys.hashKey),
    ]);
    if (!salt || !storedHash) return false;
    const computedHash = await this.hashPin(pin, salt);
    return computedHash === storedHash;
  }

  /**
   * Deletes the PIN and salt from SecureStorage.
   */
  async removePin(): Promise<void> {
    const keys = getPinKeys();
    await Promise.all([
      SecureStorage.removeItem(keys.saltKey),
      SecureStorage.removeItem(keys.hashKey),
    ]);
    this.unlock();
  }

  /**
   * Derives a cryptographic device identity fingerprint for this session.
   * Formatted into 8 blocks of 4 hex characters for easy user verification.
   */
  async getDeviceFingerprint(): Promise<string> {
    try {
      const session = await SecureSession.getSession();
      const rawSeed = (session?.refreshToken?.slice(-16) || '') + ':' + (session?.number || 'voxora-guest');
      const hash = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawSeed || 'voxora-seed-fallback'
      );
      const upper = hash.toUpperCase();
      const blocks: string[] = [];
      for (let i = 0; i < 32; i += 4) {
        blocks.push(upper.slice(i, i + 4));
      }
      return blocks.join(' ');
    } catch {
      return 'E8A1 992B 4410 FF02 7C99 12A0 55DE 8831';
    }
  }

  /**
   * Initializes the Security service and registers the AppState listener.
   */
  async init(settings: { appLockEnabled: boolean; autoLockTimeout: AutoLockTimeout }): Promise<void> {
    this.appLockEnabled = settings.appLockEnabled;
    this.currentTimeout = settings.autoLockTimeout;

    if (this.initialized) return;
    this.initialized = true;

    // Check on startup if app should be locked
    const session = await SecureSession.getSession().catch(() => null);
    const hasPin = await this.hasPin();

    if (session && this.appLockEnabled && hasPin) {
      this.isLocked = true;
      this.notifyListeners();
    }

    this.appStateSubscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      this.handleAppStateChange(nextAppState);
    });
  }

  /**
   * Updates in-memory lock policy parameters.
   */
  updatePolicy(settings: { appLockEnabled: boolean; autoLockTimeout: AutoLockTimeout }): void {
    this.appLockEnabled = settings.appLockEnabled;
    this.currentTimeout = settings.autoLockTimeout;
    if (!settings.appLockEnabled) {
      this.unlock();
    }
  }

  /**
   * Handles transitions between active and background states.
   */
  private async handleAppStateChange(nextState: AppStateStatus): Promise<void> {
    if (nextState === 'background' || nextState === 'inactive') {
      this.lastBackgroundTime = Date.now();
    } else if (nextState === 'active') {
      if (this.isSystemPickerActive) {
        // Returned from system photo picker, camera, or document selector - do not lock
        this.lastBackgroundTime = Date.now();
        return;
      }
      if (!this.appLockEnabled) return;
      const hasPin = await this.hasPin();
      if (!hasPin) return;

      const session = await SecureSession.getSession().catch(() => null);
      if (!session) return; // Do not lock if user is not logged in

      if (this.lastBackgroundTime !== null) {
        const elapsed = Date.now() - this.lastBackgroundTime;
        const requiredDelay = TIMEOUT_DURATIONS[this.currentTimeout] ?? 0;

        if (elapsed >= requiredDelay) {
          this.lock();
        }
      }
    }
  }

  /**
   * Returns current lock status.
   */
  getIsLocked(): boolean {
    return this.isLocked;
  }

  /**
   * Manually locks the app.
   */
  lock(): void {
    if (!this.isLocked) {
      this.isLocked = true;
      this.notifyListeners();
    }
  }

  /**
   * Unlocks the app after successful PIN verification.
   */
  unlock(): void {
    if (this.isLocked) {
      this.isLocked = false;
      this.lastBackgroundTime = null;
      this.notifyListeners();
    }
  }

  /**
   * Subscribes to lock state changes.
   */
  subscribeToLock(listener: LockListener): () => void {
    this.listeners.add(listener);
    // Immediately call listener with current state
    listener(this.isLocked);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    this.listeners.forEach((l) => {
      try {
        l(this.isLocked);
      } catch {}
    });
  }

  /**
   * Resets security state and clears lock listeners when active account changes.
   */
  reset(): void {
    this.unlock();
    this.listeners.clear();
    this.appLockEnabled = false;
    this.isSystemPickerActive = false;
    this.lastBackgroundTime = null;
  }

  destroy(): void {
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
    this.listeners.clear();
    this.initialized = false;
  }
}

export const securityService = new SecurityService();
