import crypto from 'node:crypto';
import {
  validateVoxoraNumber,
  validatePassword,
  validateDisplayName,
  validateAbout,
  isValidAvatarDescriptor,
  AvatarDescriptor,
  DEFAULT_AVATAR,
} from '@voxora/shared';
import { config } from '../config.js';
import { IDatabase, UserProfile } from '../db/index.js';
import { AuthService, TokenPair } from './auth.service.js';
import { lockoutService } from './lockout.service.js';
import { connectionManager } from '../ws/connection-manager.js';

export interface RegistrationResult extends TokenPair {
  number: string;
  profile?: UserProfile | null;
}

export interface SuggestedNumberItem {
  number: string;
  reservationToken: string;
  reservedUntil: string;
}

export interface SuggestNumbersResult {
  numbers: string[];
  items: SuggestedNumberItem[];
  reservedUntil: string | null;
}

export interface ReservationResult {
  number: string;
  reservationToken: string;
  expiresAt: string;
}

export interface RegisterParams {
  number: string;
  password: string;
  reservationToken?: string;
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
   * Generates random numbers with crypto.randomInt (not Math.random).
   * For each candidate, tries one atomic INSERT ... ON CONFLICT DO NOTHING
   * that creates a 'reserved' row (10 minutes).
   * Generates until `count` successes or attempt cap (50).
   * Returns numbers and a reservationToken per number (stores only token hash).
   */
  async suggestNumbers(count: number, ip?: string): Promise<SuggestNumbersResult> {
    const items: SuggestedNumberItem[] = [];
    const maxAttempts = Math.max(50, count * 10);
    let attempts = 0;

    // Set of candidate numbers tried in this batch to avoid duplicates
    const seenCandidates = new Set<string>();

    while (items.length < count && attempts < maxAttempts) {
      attempts++;
      // Generate random 6-digit subscriber suffix for Voxora standard 8400 series
      const suffix = crypto.randomInt(100000, 999999).toString();
      const candidateRaw = `8400${suffix}`;

      if (seenCandidates.has(candidateRaw)) continue;
      seenCandidates.add(candidateRaw);

      const validation = validateVoxoraNumber(candidateRaw);
      if (!validation.valid || !validation.canonical) continue;

      const reservationToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(reservationToken).digest('hex');

      const result = await this.db.tryReserveCandidate(
        validation.canonical,
        tokenHash,
        config.RESERVATION_DURATION_MINUTES,
        ip
      );

      if (result.success) {
        items.push({
          number: validation.canonical,
          reservationToken,
          reservedUntil: result.reservedUntil.toISOString(),
        });
      }
    }

    return {
      numbers: items.map((i) => i.number),
      items,
      reservedUntil: items[0]?.reservedUntil ?? null,
    };
  }

  /**
   * Backward-compatibility alias for GET /v1/numbers/available
   */
  async getAvailableNumbers(count: number, ip?: string): Promise<SuggestNumbersResult> {
    return this.suggestNumbers(count, ip);
  }

  /**
   * For a user-typed number: validate format, then atomically claim it:
   * insert a new reserved row, OR take over a row that is 'reserved' with an
   * expired reserved_until. If taken, retired or actively reserved by someone else,
   * throws NUMBER_UNAVAILABLE with "That number isn't available".
   */
  async reserve(inputNumber: string, ip?: string): Promise<ReservationResult> {
    // 1. Format validation using shared validator
    const validation = validateVoxoraNumber(inputNumber);
    if (!validation.valid || !validation.canonical) {
      const err = new Error(validation.error || 'Invalid Voxora number format');
      err.name = 'INVALID_FORMAT';
      throw err;
    }

    // 2. Cap active reservations per IP
    if (ip) {
      const activeCount = await this.db.countActiveReservationsByIp(ip);
      if (activeCount >= config.MAX_ACTIVE_RESERVATIONS_PER_IP) {
        const err = new Error('Maximum active reservations exceeded for this IP. Please complete or release an existing reservation.');
        err.name = 'ACTIVE_RESERVATION_CAP_EXCEEDED';
        throw err;
      }
    }

    // 3. Generate high-entropy reservation token and hash
    const reservationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(reservationToken).digest('hex');

    // 4. Atomically claim or take over expired reservation
    const result = await this.db.tryReserveNumber(
      validation.canonical,
      tokenHash,
      config.RESERVATION_DURATION_MINUTES,
      ip
    );

    if (!result.success) {
      // Privacy rule: Never reveal whether an unavailable number is taken, retired or reserved.
      const err = new Error("That number isn't available");
      err.name = 'NUMBER_UNAVAILABLE';
      throw err;
    }

    return {
      number: validation.canonical,
      reservationToken,
      expiresAt: result.reservedUntil.toISOString(),
    };
  }

  /**
   * Selecting a different number releases the previous reservation.
   * Atomically verifies the token hash and deletes the reservation row.
   */
  async releaseReservation(number: string, reservationToken: string): Promise<boolean> {
    const tokenHash = crypto.createHash('sha256').update(reservationToken).digest('hex');
    return this.db.releaseReservation(number, tokenHash);
  }

  /**
   * Registers a number with password, reservation token, and public profile.
   * Validates password policy and sanitizes profile fields.
   */
  async register(
    paramsOrNumber: RegisterParams | string,
    legacyPasswordOrSecret?: string,
    legacyToken?: string,
    legacyDisplayName?: string
  ): Promise<RegistrationResult> {
    const params: RegisterParams =
      typeof paramsOrNumber === 'object'
        ? paramsOrNumber
        : {
            number: paramsOrNumber,
            password: legacyPasswordOrSecret || 'DefaultPassword123!',
            reservationToken: legacyToken,
            displayName: legacyDisplayName || 'Voxora User',
          };

    const { number, password, reservationToken, displayName, about, avatar } = params;

    if (!reservationToken) {
      const err = new Error('Reservation token is required for registration');
      err.name = 'MISSING_RESERVATION_TOKEN';
      throw err;
    }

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

    const tokenHash = crypto.createHash('sha256').update(reservationToken).digest('hex');

    // 5. Hash password with Argon2id
    const passwordHash = await this.authService.hashPassword(password);

    // 6. Persist registration atomically in DB
    const result = await this.db.registerNumber({
      number,
      passwordHash,
      tokenHash,
      displayName: nameCheck.value,
      about: aboutCheck.value,
      avatarKind: cleanAvatar.kind,
      avatarValue: cleanAvatar.value,
    });

    if (!result.success) {
      if (result.reason === 'INVALID_TOKEN') {
        const err = new Error('Invalid reservation token for this number');
        err.name = 'INVALID_TOKEN';
        throw err;
      }
      if (result.reason === 'RESERVATION_EXPIRED') {
        const err = new Error('Number reservation has expired or is invalid. Please select a number again.');
        err.name = 'RESERVATION_EXPIRED';
        throw err;
      }
      // Taken / retired / not found:
      const err = new Error("That number isn't available");
      err.name = 'NUMBER_UNAVAILABLE';
      throw err;
    }

    // 7. Issue initial JWT access token & rotating refresh token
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
