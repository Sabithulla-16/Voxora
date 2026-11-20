import crypto from 'node:crypto';
import { validateVoxoraNumber } from '@voxora/shared';
import { config } from '../config.js';
import { IDatabase } from '../db/index.js';
import { AuthService, TokenPair } from './auth.service.js';

export interface RegistrationResult extends TokenPair {
  number: string;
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
   * Registers a number with the device's high-entropy random secret and reservation token.
   * Verifies the token against stored hash and that the reservation hasn't expired.
   */
  async register(number: string, secret: string, reservationToken?: string): Promise<RegistrationResult> {
    if (!reservationToken) {
      const err = new Error('Reservation token is required for registration');
      err.name = 'MISSING_RESERVATION_TOKEN';
      throw err;
    }

    const tokenHash = crypto.createHash('sha256').update(reservationToken).digest('hex');

    // 1. Hash the secret with Argon2id
    const secretHash = await this.authService.hashSecret(secret);

    // 2. Persist registration atomically in DB
    const result = await this.db.registerNumber(number, secretHash, tokenHash);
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

    // 3. Issue initial JWT access token & rotating refresh token
    const tokens = await this.authService.issueTokenPair(number);

    return {
      number,
      ...tokens,
    };
  }

  /**
   * Logs in a user by verifying their high-entropy secret against secret_hash.
   * Uses timing-safe dummy hash comparison to prevent timing attacks when number not found.
   */
  async login(number: string, secret: string): Promise<RegistrationResult> {
    const user = await this.db.getNumber(number);

    if (!user || !user.secret_hash) {
      // Timing attack countermeasure: verify against dummy hash to match computation time
      await this.authService.verifyDummySecret(secret);
      const err = new Error('INVALID_CREDENTIALS');
      err.name = 'INVALID_CREDENTIALS';
      throw err;
    }

    const isValid = await this.authService.verifySecret(user.secret_hash, secret);
    if (!isValid) {
      const err = new Error('INVALID_CREDENTIALS');
      err.name = 'INVALID_CREDENTIALS';
      throw err;
    }

    // Update last_seen
    await this.db.updateLastSeen(number);

    // Issue new token pair
    const tokens = await this.authService.issueTokenPair(number);

    return {
      number,
      ...tokens,
    };
  }
}
