import crypto from 'node:crypto';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { IDatabase } from '../db/index.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface JwtPayload {
  sub: string; // The voxora number
  type: 'access';
  iat?: number;
  exp?: number;
}

export class AuthService {
  // Pre-computed valid argon2id hash to mitigate timing attacks when user does not exist
  private static DUMMY_HASH =
    '$argon2id$v=19$m=65536,t=3,p=4$dGVzdHNhbHQxMjM0NTY3OA$9vA5M3mH8aR4L1qJ7uK2xP6sT0wV8zY3bC5dE7fG9hI';

  constructor(private db: IDatabase) {}

  /**
   * Hashes a password using Argon2id.
   * Never logs the password or the hash.
   */
  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536, // 64 MB
      timeCost: 3,
      parallelism: 4,
    });
  }

  /**
   * Verifies an Argon2id hash against a password in constant time.
   */
  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /**
   * Timing attack mitigation: runs a verification against a dummy Argon2id hash
   * when an unknown number is queried so response times remain indistinguishable.
   */
  async verifyDummyPassword(password: string): Promise<void> {
    try {
      await argon2.verify(AuthService.DUMMY_HASH, password);
    } catch {
      // Ignore
    }
  }

  async hashSecret(secret: string): Promise<string> {
    return this.hashPassword(secret);
  }

  async verifySecret(hash: string, secret: string): Promise<boolean> {
    return this.verifyPassword(hash, secret);
  }

  async verifyDummySecret(secret: string): Promise<void> {
    return this.verifyDummyPassword(secret);
  }

  /**
   * Signs a 15-minute access token.
   */
  generateAccessToken(number: string): string {
    const payload: JwtPayload = {
      sub: number,
      type: 'access',
    };
    return jwt.sign(payload, config.JWT_SECRET, {
      expiresIn: config.JWT_ACCESS_EXPIRATION as jwt.SignOptions['expiresIn'],
    });
  }

  /**
   * Verifies an access token.
   */
  verifyAccessToken(token: string): JwtPayload {
    const decoded = jwt.verify(token, config.JWT_SECRET) as JwtPayload;
    if (decoded.type !== 'access' || !decoded.sub) {
      throw new Error('Invalid token payload');
    }
    return decoded;
  }

  /**
   * Hashes a raw refresh token using SHA-256 for fast, safe DB storage.
   */
  hashRefreshToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  /**
   * Creates a new refresh token family for a newly registered or logged in number.
   * Returns a 30-day raw refresh token.
   */
  async createInitialRefreshToken(number: string): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashRefreshToken(rawToken);
    const familyId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_EXPIRATION_DAYS * 24 * 60 * 60 * 1000);

    await this.db.createRefreshToken(number, familyId, tokenHash, expiresAt);
    return rawToken;
  }

  /**
   * Issues both a 15-minute access token and a 30-day rotating refresh token.
   */
  async issueTokenPair(number: string): Promise<TokenPair> {
    const accessToken = this.generateAccessToken(number);
    const refreshToken = await this.createInitialRefreshToken(number);
    return {
      accessToken,
      refreshToken,
    };
  }

  /**
   * Rotates a refresh token.
   * If a revoked or already-replaced token is presented, REUSE IS DETECTED
   * and the entire token family is immediately revoked!
   */
  async rotateRefreshToken(rawToken: string): Promise<TokenPair> {
    const tokenHash = this.hashRefreshToken(rawToken);
    const existing = await this.db.getRefreshToken(tokenHash);

    if (!existing) {
      throw new Error('INVALID_TOKEN');
    }

    // 1. REUSE DETECTION:
    // If the token was already revoked or replaced, an attacker or compromised client
    // is attempting to replay a spent token!
    if (existing.revoked_at || existing.replaced_by) {
      // Revoke the entire token family immediately
      await this.db.revokeTokenFamily(existing.family_id);
      throw new Error('REUSE_DETECTED');
    }

    // 2. Check expiration
    if (existing.expires_at < new Date()) {
      throw new Error('TOKEN_EXPIRED');
    }

    // 3. Issue new refresh token within the same family
    const newRawToken = crypto.randomBytes(32).toString('hex');
    const newTokenHash = this.hashRefreshToken(newRawToken);
    const newExpiresAt = new Date(Date.now() + config.REFRESH_TOKEN_EXPIRATION_DAYS * 24 * 60 * 60 * 1000);

    const rotated = await this.db.rotateRefreshToken(tokenHash, newTokenHash, newExpiresAt);
    if (!rotated) {
      throw new Error('ROTATION_FAILED');
    }

    // 4. Generate new 15-minute access token
    const accessToken = this.generateAccessToken(existing.number);

    return {
      accessToken,
      refreshToken: newRawToken,
    };
  }

  async logout(number: string, refreshToken?: string): Promise<void> {
    await this.db.logout(number, refreshToken);
  }
}
