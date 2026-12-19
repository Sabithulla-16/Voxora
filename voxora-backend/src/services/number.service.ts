import {
  validateVoxoraNumber,
  validatePassword,
  validateDisplayName,
  validateAbout,
  isValidAvatarDescriptor,
  AvatarDescriptor,
  DEFAULT_AVATAR,
} from '@voxora/shared';
import { IDatabase, UserProfile } from '../db/index.js';
import { AuthService, TokenPair } from './auth.service.js';
import { lockoutService } from './lockout.service.js';
import { connectionManager } from '../ws/connection-manager.js';

export interface RegistrationResult extends TokenPair {
  number: string;
  profile?: UserProfile | null;
}

export interface RegisterParams {
  number: string;
  password: string;
  device?: any;
  displayName?: string;
  about?: string;
  avatar?: AvatarDescriptor;
}

export class NumberService {
  constructor(
    private db: IDatabase,
    private authService: AuthService
  ) {}

  /**
   * Registers a user-entered phone number with password and public profile.
   * Validates password policy and sanitizes profile fields.
   */
  async register(params: RegisterParams): Promise<RegistrationResult> {
    const { number: inputNumber, password, displayName, about, avatar } = params;
    const numberValidation = validateVoxoraNumber(inputNumber);
    if (!numberValidation.valid || !numberValidation.canonical) {
      const err = new Error(numberValidation.error || 'Invalid phone number format');
      err.name = 'INVALID_PHONE_NUMBER';
      throw err;
    }
    const number = numberValidation.canonical;

    // 1. Validate password policy
    const passCheck = validatePassword(password, number);
    if (!passCheck.valid) {
      const err = new Error(passCheck.error || 'Invalid password');
      err.name = 'WEAK_PASSWORD';
      throw err;
    }

    // 2. Validate and sanitize display name
    const nameCheck = validateDisplayName(displayName || '');
    if (!nameCheck.valid) {
      const err = new Error(nameCheck.error || 'Invalid display name');
      err.name = 'INVALID_DISPLAY_NAME';
      throw err;
    }

    // 3. Validate and sanitize about
    const aboutCheck = validateAbout(about);
    if (!aboutCheck.valid) {
      const err = new Error(aboutCheck.error || 'Invalid about text');
      err.name = 'INVALID_ABOUT';
      throw err;
    }

    // 4. Validate avatar descriptor
    let cleanAvatar: AvatarDescriptor = DEFAULT_AVATAR;
    if (avatar) {
      if (!isValidAvatarDescriptor(avatar)) {
        const err = new Error('Invalid avatar descriptor');
        err.name = 'INVALID_AVATAR';
        throw err;
      }
      cleanAvatar = avatar;
    }

    // Hash password with Argon2id
    const passwordHash = await this.authService.hashPassword(password);

    // Persist registration atomically in DB; the database enforces uniqueness.
    const result = await this.db.registerNumber({
      number,
      passwordHash,
      displayName: nameCheck.value,
      about: aboutCheck.value,
      avatarKind: cleanAvatar.kind,
      avatarValue: cleanAvatar.value,
    });

    if (!result.success) {
      const err = new Error('This phone number is already registered.');
      err.name = 'NUMBER_TAKEN';
      throw err;
    }

    // Issue initial JWT access token & rotating refresh token
    const tokens = await this.authService.issueTokenPair(number);
    const profile = await this.db.getProfile(number);

    return {
      number,
      ...tokens,
      profile,
    };
  }

  /**
   * Logs in a user by verifying password against Argon2id hash.
   * Constant-time dummy verification prevents account enumeration.
   * Escalating lockout protects against brute-force attacks without leaking number existence.
   */
  async login(number: string, password: string, ip = '127.0.0.1'): Promise<RegistrationResult> {
    // 1. Check escalating lockout BEFORE any DB lookup
    const lockStatus = lockoutService.isLocked(number, ip);
    if (lockStatus.locked) {
      const err = new Error(
        `Too many failed login attempts. Please wait ${lockStatus.remainingSeconds} seconds before trying again.`
      );
      err.name = 'ACCOUNT_LOCKED';
      (err as any).retryAfterSeconds = lockStatus.remainingSeconds;
      throw err;
    }

    // 2. Query user from DB
    const user = await this.db.getNumber(number);

    // Check if user exists, is taken, and has password_hash
    if (!user || user.status !== 'taken' || (!user.password_hash && !user.secret_hash)) {
      // Timing attack countermeasure: verify against dummy hash to match Argon2id computation time
      await this.authService.verifyDummyPassword(password);
      lockoutService.recordFailure(number, ip);
      const err = new Error('Invalid number or password');
      err.name = 'INVALID_CREDENTIALS';
      throw err;
    }

    const storedHash = (user.password_hash || user.secret_hash)!;
    const isValid = await this.authService.verifyPassword(storedHash, password);
    if (!isValid) {
      lockoutService.recordFailure(number, ip);
      const err = new Error('Invalid number or password');
      err.name = 'INVALID_CREDENTIALS';
      throw err;
    }

    // Success! Clear lockout counters for this number and IP
    lockoutService.recordSuccess(number, ip);

    // On success:
    // a) Revoke ALL previous sessions/refresh tokens for that account
    await this.db.revokeAllRefreshTokensForNumber(user.number);

    // b) Delete previous device's push token
    await this.db.updateFcmToken(user.number, null);

    // c) Close old device's WebSocket with code 4003 ("Signed in on another device")
    connectionManager.closeSocketsForUser(user.number, 4003, 'Signed in on another device');

    // d) Update last_seen
    await this.db.updateLastSeen(user.number);

    // e) Issue new token pair
    const tokens = await this.authService.issueTokenPair(user.number);
    const profile = await this.db.getProfile(user.number);

    return {
      number: user.number,
      ...tokens,
      profile,
    };
  }

  /**
   * Updates an account's password.
   * Verifies current password, applies policy to new password, and revokes other sessions.
   */
  async changePassword(number: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.db.getNumber(number);
    if (!user || user.status !== 'taken' || (!user.password_hash && !user.secret_hash)) {
      await this.authService.verifyDummyPassword(currentPassword);
      const err = new Error('Invalid current password');
      err.name = 'INVALID_CREDENTIALS';
      throw err;
    }

    const storedHash = (user.password_hash || user.secret_hash)!;
    const isValid = await this.authService.verifyPassword(storedHash, currentPassword);
    if (!isValid) {
      const err = new Error('Invalid current password');
      err.name = 'INVALID_CREDENTIALS';
      throw err;
    }

    const passCheck = validatePassword(newPassword, number);
    if (!passCheck.valid) {
      const err = new Error(passCheck.error || 'Invalid new password');
      err.name = 'WEAK_PASSWORD';
      throw err;
    }

    const newHash = await this.authService.hashPassword(newPassword);
    await this.db.updatePassword(number, newHash);

    // Revoke previous sessions
    await this.db.revokeAllRefreshTokensForNumber(number);
  }

  /**
   * Updates public profile (display name, about, avatar descriptor).
   */
  async updateProfile(
    number: string,
    params: { displayName: string; about?: string; avatar?: AvatarDescriptor }
  ): Promise<UserProfile> {
    const nameCheck = validateDisplayName(params.displayName);
    if (!nameCheck.valid) {
      const err = new Error(nameCheck.error || 'Invalid display name');
      err.name = 'INVALID_DISPLAY_NAME';
      throw err;
    }

    const aboutCheck = validateAbout(params.about);
    if (!aboutCheck.valid) {
      const err = new Error(aboutCheck.error || 'Invalid about text');
      err.name = 'INVALID_ABOUT';
      throw err;
    }

    let cleanAvatar: AvatarDescriptor = DEFAULT_AVATAR;
    if (params.avatar) {
      if (!isValidAvatarDescriptor(params.avatar)) {
        const err = new Error('Invalid avatar descriptor');
        err.name = 'INVALID_AVATAR';
        throw err;
      }
      cleanAvatar = params.avatar;
    }

    const updated = await this.db.updateProfile(number, {
      displayName: nameCheck.value,
      about: aboutCheck.value,
      avatarKind: cleanAvatar.kind,
      avatarValue: cleanAvatar.value,
    });

    if (!updated) {
      const err = new Error('Account not found');
      err.name = 'ACCOUNT_NOT_FOUND';
      throw err;
    }

    return updated;
  }

  async getProfile(number: string): Promise<UserProfile | null> {
    return this.db.getProfile(number);
  }
}
