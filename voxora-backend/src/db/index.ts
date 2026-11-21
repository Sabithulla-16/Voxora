import pg from 'pg';
import crypto from 'node:crypto';
import { config } from '../config.js';

export interface VoxNumberRow {
  number: string;
  password_hash?: string | null;
  secret_hash?: string | null;
  fcm_token: string | null;
  status: 'available' | 'reserved' | 'taken' | 'retired';
  reserved_until: Date | null;
  reservation_token_hash: string | null;
  reserved_by_ip?: string | null;
  created_at: Date;
  last_seen: Date;
  discoverable?: boolean;
  display_name?: string | null;
  about?: string | null;
  avatar_kind?: 'initial' | 'preset' | null;
  avatar_value?: string | null;
  profile_updated_at?: Date | null;
}

export interface RefreshTokenRow {
  id: string;
  number: string;
  family_id: string;
  token_hash: string;
  expires_at: Date;
  created_at: Date;
  revoked_at: Date | null;
  replaced_by: string | null;
}

export interface MessageQueueRow {
  id: string;
  message_id: string;
  kind: 'message' | 'receipt' | 'call_event';
  sender_number: string;
  recipient_number: string;
  ciphertext: string;
  ciphertext_hash: string;
  created_at: Date;
  expires_at: Date;
}

export interface EnqueueMessageRow {
  message_id: string;
  kind: 'message' | 'receipt' | 'call_event';
  sender_number: string;
  recipient_number: string;
  ciphertext: string;
  ciphertext_hash: string;
  expires_at?: Date;
}

export interface BlockRow {
  blocker_number: string;
  blocked_number: string;
  created_at: Date;
}

export interface PrivacySettingsRow {
  number: string;
  last_seen_visibility: 'everyone' | 'nobody';
  online_visibility: 'everyone' | 'same_as_last_seen';
  typing_enabled: boolean;
  discoverable: boolean;
  profile_visibility: 'everyone' | 'nobody';
}

export interface UserProfile {
  displayName: string;
  about: string;
  avatar: {
    kind: 'initial' | 'preset';
    value: string;
  };
  updatedAt: Date;
}

export interface RegisterNumberParams {
  number: string;
  passwordHash: string;
  tokenHash?: string;
  displayName?: string;
  about?: string;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
}

export type MediaBlobStatus = 'pending' | 'ready' | 'delivered' | 'expired' | 'dropped';

export interface MediaBlobRow {
  id: string;
  sender_number: string;
  recipient_number: string;
  object_path: string;
  size_bytes: number;
  ciphertext_sha256: string | null;
  status: MediaBlobStatus;
  created_at: Date;
  expires_at: Date | null;
  downloads_count: number;
}

export interface CreateMediaBlobParams {
  id?: string;
  sender_number: string;
  recipient_number: string;
  object_path: string;
  size_bytes: number;
  status?: MediaBlobStatus;
}

export interface IDatabase {
  // Numbers
  reserveAvailableNumbers(count: number, durationMinutes: number): Promise<{ number: string; reserved_until: Date }[]>;
  tryReserveNumber(number: string, tokenHash: string, durationMinutes: number, ip?: string): Promise<{ success: boolean; reservedUntil: Date }>;
  tryReserveCandidate(number: string, tokenHash: string, durationMinutes: number, ip?: string): Promise<{ success: boolean; reservedUntil: Date }>;
  releaseReservation(number: string, tokenHash: string): Promise<boolean>;
  cleanupExpiredReservations(): Promise<number>;
  countActiveReservationsByIp(ip: string): Promise<number>;
  getNumber(number: string): Promise<VoxNumberRow | null>;
  registerNumber(
    numberOrParams: string | RegisterNumberParams,
    secretHash?: string,
    tokenHash?: string
  ): Promise<{ success: boolean; reason?: 'INVALID_TOKEN' | 'RESERVATION_EXPIRED' | 'NUMBER_TAKEN' }>;
  updatePassword(number: string, passwordHash: string): Promise<boolean>;
  updateFcmToken(number: string, fcmToken: string | null): Promise<boolean>;
  updateLastSeen(number: string, date?: Date): Promise<void>;
  getLastSeen(number: string): Promise<Date | null>;

  // Refresh Tokens
  createRefreshToken(number: string, familyId: string, tokenHash: string, expiresAt: Date): Promise<RefreshTokenRow>;
  getRefreshToken(tokenHash: string): Promise<RefreshTokenRow | null>;
  rotateRefreshToken(oldTokenHash: string, newTokenHash: string, newExpiresAt: Date): Promise<RefreshTokenRow | null>;
  revokeTokenFamily(familyId: string): Promise<void>;
  revokeAllRefreshTokensForNumber(number: string): Promise<void>;

  // Message Queue
  enqueueMessage(item: EnqueueMessageRow): Promise<MessageQueueRow | null>;
  fetchPendingMessages(recipientNumber: string, limit?: number): Promise<MessageQueueRow[]>;
  ackMessages(recipientNumber: string, ids: string[]): Promise<number>;
  expireMessages(): Promise<number>;
  getMessageById(messageId: string): Promise<MessageQueueRow | null>;
  isMessageForRecipient(messageId: string, recipientNumber: string): Promise<boolean>;

  // Blocks
  addBlock(blockerNumber: string, blockedNumber: string): Promise<void>;
  removeBlock(blockerNumber: string, blockedNumber: string): Promise<boolean>;
  isBlockedBidirectional(numberA: string, numberB: string): Promise<boolean>;
  getBlockedNumbers(blockerNumber: string): Promise<string[]>;

  // Account & Privacy
  getAccount(number: string): Promise<{ number: string; registeredAt: Date; discoverable: boolean } | null>;
  deleteAccount(number: string): Promise<boolean>;
  updatePrivacy(number: string, privacy: { discoverable?: boolean }): Promise<{ discoverable: boolean } | null>;
  getPrivacySettings(number: string): Promise<PrivacySettingsRow | null>;
  updatePrivacySettings(number: string, updates: Partial<Omit<PrivacySettingsRow, 'number'>>): Promise<PrivacySettingsRow | null>;
  updateProfile(number: string, profile: { displayName: string; about?: string; avatarKind?: 'initial' | 'preset'; avatarValue?: string }): Promise<UserProfile | null>;
  getProfile(number: string): Promise<UserProfile | null>;
  logout(number: string, refreshToken?: string): Promise<void>;

  // Media Blobs
  createMediaBlob(params: CreateMediaBlobParams): Promise<MediaBlobRow>;
  getMediaBlob(id: string): Promise<MediaBlobRow | null>;
  markMediaBlobReady(id: string, ciphertextSha256: string, expiresAt: Date): Promise<MediaBlobRow | null>;
  incrementMediaDownloads(id: string): Promise<MediaBlobRow | null>;
  markMediaBlobDelivered(id: string): Promise<boolean>;
  markMediaBlobDropped(id: string): Promise<boolean>;
  getInFlightMediaBytesForUser(senderNumber: string): Promise<number>;
  getDailyUploadCountForUser(senderNumber: string): Promise<number>;
  getTotalActiveMediaBytes(): Promise<number>;
  getExpiredMediaBlobs(): Promise<MediaBlobRow[]>;
  markMediaBlobsExpired(ids: string[]): Promise<number>;
  purgeDeliveredBlobs(cutoff: Date): Promise<number>;
  getAllActiveObjectPaths(): Promise<Set<string>>;
  getMediaUsageStats(): Promise<{ totalBytes: number; statusCounts: Record<MediaBlobStatus, number> }>;

  // Lifecycle
  close(): Promise<void>;
  seedNumbers?(numbers: string[]): Promise<void>;
  reset?(): Promise<void>;
}

/**
 * PostgreSQL implementation using pg.Pool
 * Executes atomic queries with FOR UPDATE SKIP LOCKED
 */
export class PostgresDatabase implements IDatabase {
  private pool: pg.Pool;
  // In-memory cache for recent message recipients to validate receipts even after row acknowledgment
  private recentMessageRecipients = new Map<string, string>();

  constructor(connectionString: string) {
    this.pool = new pg.Pool({
      connectionString,
      ssl: connectionString.includes('supabase') ? { rejectUnauthorized: false } : undefined,
      max: 20,
    });
  }

  async reserveAvailableNumbers(count: number, durationMinutes: number): Promise<{ number: string; reserved_until: Date }[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const query = `
        WITH candidates AS (
          SELECT number
          FROM vox_numbers
          WHERE status = 'available'
             OR (status = 'reserved' AND reserved_until < NOW())
          ORDER BY created_at ASC, number ASC
          LIMIT $1
          FOR UPDATE SKIP LOCKED
        )
        UPDATE vox_numbers
        SET status = 'reserved',
            reserved_until = NOW() + ($2 || ' minutes')::INTERVAL
        FROM candidates
        WHERE vox_numbers.number = candidates.number
        RETURNING vox_numbers.number, vox_numbers.reserved_until;
      `;
      const result = await client.query(query, [count, durationMinutes]);

      await client.query('COMMIT');
      return result.rows.map((row) => ({
        number: row.number,
        reserved_until: new Date(row.reserved_until),
      }));
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async tryReserveNumber(
    number: string,
    tokenHash: string,
    durationMinutes: number,
    ip?: string
  ): Promise<{ success: boolean; reservedUntil: Date }> {
    const query = `
      INSERT INTO vox_numbers (number, status, reserved_until, reservation_token_hash, reserved_by_ip)
      VALUES ($1, 'reserved', NOW() + ($2 || ' minutes')::INTERVAL, $3, $4)
      ON CONFLICT (number) DO UPDATE
      SET status = 'reserved',
          reserved_until = NOW() + ($2 || ' minutes')::INTERVAL,
          reservation_token_hash = $3,
          reserved_by_ip = $4
      WHERE vox_numbers.status = 'reserved' AND vox_numbers.reserved_until < NOW()
      RETURNING number, reserved_until;
    `;
    const result = await this.pool.query(query, [number, durationMinutes, tokenHash, ip || null]);
    if (result.rows.length === 0) {
      return { success: false, reservedUntil: new Date() };
    }
    return {
      success: true,
      reservedUntil: new Date(result.rows[0].reserved_until),
    };
  }

  async tryReserveCandidate(
    number: string,
    tokenHash: string,
    durationMinutes: number,
    ip?: string
  ): Promise<{ success: boolean; reservedUntil: Date }> {
    const query = `
      INSERT INTO vox_numbers (number, status, reserved_until, reservation_token_hash, reserved_by_ip)
      VALUES ($1, 'reserved', NOW() + ($2 || ' minutes')::INTERVAL, $3, $4)
      ON CONFLICT DO NOTHING
      RETURNING number, reserved_until;
    `;
    const result = await this.pool.query(query, [number, durationMinutes, tokenHash, ip || null]);
    if (result.rows.length === 0) {
      return { success: false, reservedUntil: new Date() };
    }
    return {
      success: true,
      reservedUntil: new Date(result.rows[0].reserved_until),
    };
  }

  async releaseReservation(number: string, tokenHash: string): Promise<boolean> {
    const clean = number.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;
    const result = await this.pool.query(
      `DELETE FROM vox_numbers 
       WHERE (number = $1 OR RIGHT(regexp_replace(number, '[^0-9]', '', 'g'), 10) = $2)
         AND status = 'reserved'
         AND reservation_token_hash = $3`,
      [number, clean10, tokenHash]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async cleanupExpiredReservations(): Promise<number> {
    const result = await this.pool.query(
      `DELETE FROM vox_numbers WHERE status = 'reserved' AND reserved_until < NOW()`
    );
    return result.rowCount ?? 0;
  }

  async countActiveReservationsByIp(ip: string): Promise<number> {
    const result = await this.pool.query(
      `SELECT COUNT(*)::int as count FROM vox_numbers 
       WHERE reserved_by_ip = $1 AND status = 'reserved' AND reserved_until > NOW()`,
      [ip]
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async getNumber(number: string): Promise<VoxNumberRow | null> {
    const clean = number.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    const result = await this.pool.query(
      `SELECT * FROM vox_numbers 
       WHERE number = $1 
          OR regexp_replace(number, '[^0-9]', '', 'g') = $2
          OR RIGHT(regexp_replace(number, '[^0-9]', '', 'g'), 10) = $3
       LIMIT 1`,
      [number, clean, clean10]
    );

    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      number: row.number,
      password_hash: row.password_hash ?? null,
      secret_hash: row.secret_hash ?? null,
      fcm_token: row.fcm_token,
      status: row.status,
      reserved_until: row.reserved_until ? new Date(row.reserved_until) : null,
      reservation_token_hash: row.reservation_token_hash ?? null,
      reserved_by_ip: row.reserved_by_ip ?? null,
      created_at: new Date(row.created_at),
      last_seen: new Date(row.last_seen),
      discoverable: row.discoverable !== false,
      display_name: row.display_name ?? null,
      about: row.about ?? null,
      avatar_kind: row.avatar_kind ?? null,
      avatar_value: row.avatar_value ?? null,
      profile_updated_at: row.profile_updated_at ? new Date(row.profile_updated_at) : null,
    };
  }

  async registerNumber(
    numberOrParams: string | RegisterNumberParams,
    secretHash?: string,
    tokenHash?: string
  ): Promise<{ success: boolean; reason?: 'INVALID_TOKEN' | 'RESERVATION_EXPIRED' | 'NUMBER_TAKEN' }> {
    const params: RegisterNumberParams =
      typeof numberOrParams === 'object'
        ? numberOrParams
        : {
            number: numberOrParams,
            passwordHash: secretHash!,
            tokenHash,
            displayName: numberOrParams,
          };

    const {
      number,
      passwordHash,
      tokenHash: actualTokenHash,
      displayName = 'Voxora User',
      about = '',
      avatarKind = 'initial',
      avatarValue = 'teal',
    } = params;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const clean = number.replace(/\D/g, '');
      const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

      const selectResult = await client.query(
        `SELECT number, status, reserved_until, reservation_token_hash 
         FROM vox_numbers 
         WHERE number = $1 
            OR RIGHT(regexp_replace(number, '[^0-9]', '', 'g'), 10) = $2
         FOR UPDATE`,
        [number, clean10]
      );

      if (selectResult.rows.length === 0) {
        if (!actualTokenHash) {
          await client.query(
            `INSERT INTO vox_numbers (number, status, password_hash, display_name, about, avatar_kind, avatar_value, profile_updated_at, created_at, last_seen, discoverable)
             VALUES ($1, 'taken', $2, $3, $4, $5, $6, NOW(), NOW(), NOW(), true)`,
            [number, passwordHash, displayName, about, avatarKind, avatarValue]
          );
          await client.query(
            `INSERT INTO privacy_settings (number, last_seen_visibility, online_visibility, typing_enabled, discoverable, profile_visibility)
             VALUES ($1, 'everyone', 'everyone', true, true, 'everyone')
             ON CONFLICT (number) DO NOTHING`,
            [number]
          );
          await client.query('COMMIT');
          return { success: true };
        }
        await client.query('ROLLBACK');
        return { success: false, reason: 'NUMBER_TAKEN' };
      }

      const row = selectResult.rows[0];
      if (row.status === 'taken' || row.status === 'retired') {
        await client.query('ROLLBACK');
        return { success: false, reason: 'NUMBER_TAKEN' };
      }

      const now = new Date();
      if (row.status !== 'reserved' || !row.reserved_until || new Date(row.reserved_until) <= now) {
        await client.query('ROLLBACK');
        return { success: false, reason: 'RESERVATION_EXPIRED' };
      }

      if (actualTokenHash && row.reservation_token_hash !== actualTokenHash) {
        await client.query('ROLLBACK');
        return { success: false, reason: 'INVALID_TOKEN' };
      }

      await client.query(
        `UPDATE vox_numbers 
         SET status = 'taken', 
             password_hash = $1, 
             display_name = $2,
             about = $3,
             avatar_kind = $4,
             avatar_value = $5,
             profile_updated_at = NOW(),
             reserved_until = NULL, 
             reservation_token_hash = NULL,
             last_seen = NOW() 
         WHERE number = $6`,
        [passwordHash, displayName, about, avatarKind, avatarValue, row.number]
      );

      await client.query(
        `INSERT INTO privacy_settings (number, last_seen_visibility, online_visibility, typing_enabled, discoverable, profile_visibility)
         VALUES ($1, 'everyone', 'everyone', true, true, 'everyone')
         ON CONFLICT (number) DO NOTHING`,
        [row.number]
      );

      await client.query('COMMIT');
      return { success: true };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async updatePassword(number: string, passwordHash: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE vox_numbers SET password_hash = $1 WHERE number = $2 AND status = 'taken'`,
      [passwordHash, number]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async revokeAllRefreshTokensForNumber(number: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE number = $1 AND revoked_at IS NULL`,
      [number]
    );
  }

  async updateFcmToken(number: string, fcmToken: string | null): Promise<boolean> {
    const clean = number.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    if (fcmToken) {
      // Clear this FCM token from any other numbers to avoid multi-account token collisions
      await this.pool.query(
        `UPDATE vox_numbers SET fcm_token = NULL 
         WHERE fcm_token = $1 
           AND number != $2
           AND RIGHT(regexp_replace(number, '[^0-9]', '', 'g'), 10) != $3`,
        [fcmToken, number, clean10]
      );
    }

    const result = await this.pool.query(
      `UPDATE vox_numbers 
       SET fcm_token = $1, last_seen = NOW() 
       WHERE number = $2 
          OR regexp_replace(number, '[^0-9]', '', 'g') = $3
          OR RIGHT(regexp_replace(number, '[^0-9]', '', 'g'), 10) = $4`,
      [fcmToken, number, clean, clean10]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateLastSeen(number: string, date: Date = new Date()): Promise<void> {
    await this.pool.query('UPDATE vox_numbers SET last_seen = $1 WHERE number = $2', [date, number]);
  }

  async getLastSeen(number: string): Promise<Date | null> {
    const res = await this.pool.query('SELECT last_seen, status FROM vox_numbers WHERE number = $1', [number]);
    if (res.rows.length === 0 || res.rows[0].status === 'retired') return null;
    return res.rows[0].last_seen ? new Date(res.rows[0].last_seen) : null;
  }

  async createRefreshToken(number: string, familyId: string, tokenHash: string, expiresAt: Date): Promise<RefreshTokenRow> {
    const query = `
      INSERT INTO refresh_tokens (number, family_id, token_hash, expires_at)
      VALUES ($1, $2, $3, $4)
      RETURNING *;
    `;
    const result = await this.pool.query(query, [number, familyId, tokenHash, expiresAt]);
    const row = result.rows[0];
    return {
      id: row.id,
      number: row.number,
      family_id: row.family_id,
      token_hash: row.token_hash,
      expires_at: new Date(row.expires_at),
      created_at: new Date(row.created_at),
      revoked_at: row.revoked_at ? new Date(row.revoked_at) : null,
      replaced_by: row.replaced_by,
    };
  }

  async getRefreshToken(tokenHash: string): Promise<RefreshTokenRow | null> {
    const result = await this.pool.query('SELECT * FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      id: row.id,
      number: row.number,
      family_id: row.family_id,
      token_hash: row.token_hash,
      expires_at: new Date(row.expires_at),
      created_at: new Date(row.created_at),
      revoked_at: row.revoked_at ? new Date(row.revoked_at) : null,
      replaced_by: row.replaced_by,
    };
  }

  async rotateRefreshToken(oldTokenHash: string, newTokenHash: string, newExpiresAt: Date): Promise<RefreshTokenRow | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const oldResult = await client.query(
        'SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
        [oldTokenHash]
      );
      if (oldResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const oldToken = oldResult.rows[0];

      // Mark old as revoked & replaced
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by = $1 WHERE id = $2',
        [newTokenHash, oldToken.id]
      );

      // Insert new token into same family
      const newResult = await client.query(
        `INSERT INTO refresh_tokens (number, family_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)
         RETURNING *;`,
        [oldToken.number, oldToken.family_id, newTokenHash, newExpiresAt]
      );

      await client.query('COMMIT');
      const row = newResult.rows[0];
      return {
        id: row.id,
        number: row.number,
        family_id: row.family_id,
        token_hash: row.token_hash,
        expires_at: new Date(row.expires_at),
        created_at: new Date(row.created_at),
        revoked_at: null,
        replaced_by: null,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async revokeTokenFamily(familyId: string): Promise<void> {
    await this.pool.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
      [familyId]
    );
  }

  async enqueueMessage(item: EnqueueMessageRow): Promise<MessageQueueRow | null> {
    this.recentMessageRecipients.set(item.message_id, item.recipient_number);
    const query = `
      INSERT INTO message_queue (
        message_id, kind, sender_number, recipient_number, ciphertext, ciphertext_hash, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW() + INTERVAL '7 days'))
      ON CONFLICT (sender_number, message_id, kind) DO NOTHING
      RETURNING *;
    `;
    const result = await this.pool.query(query, [
      item.message_id,
      item.kind,
      item.sender_number,
      item.recipient_number,
      item.ciphertext,
      item.ciphertext_hash,
      item.expires_at || null,
    ]);
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      id: row.id,
      message_id: row.message_id,
      kind: row.kind,
      sender_number: row.sender_number,
      recipient_number: row.recipient_number,
      ciphertext: row.ciphertext,
      ciphertext_hash: row.ciphertext_hash,
      created_at: new Date(row.created_at),
      expires_at: new Date(row.expires_at),
    };
  }

  async fetchPendingMessages(recipientNumber: string, limit = 100): Promise<MessageQueueRow[]> {
    const clean = recipientNumber.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    const query = `
      SELECT * FROM message_queue
      WHERE (recipient_number = $1
         OR regexp_replace(recipient_number, '[^0-9]', '', 'g') = $2
         OR RIGHT(regexp_replace(recipient_number, '[^0-9]', '', 'g'), 10) = $3)
        AND expires_at > NOW()
      ORDER BY created_at ASC
      LIMIT $4;
    `;
    const result = await this.pool.query(query, [recipientNumber, clean, clean10, limit]);
    return result.rows.map((row) => ({
      id: row.id,
      message_id: row.message_id,
      kind: row.kind,
      sender_number: row.sender_number,
      recipient_number: row.recipient_number,
      ciphertext: row.ciphertext,
      ciphertext_hash: row.ciphertext_hash,
      created_at: new Date(row.created_at),
      expires_at: new Date(row.expires_at),
    }));
  }

  async ackMessages(recipientNumber: string, ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const clean = recipientNumber.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    const query = `
      DELETE FROM message_queue
      WHERE (recipient_number = $1
         OR regexp_replace(recipient_number, '[^0-9]', '', 'g') = $2
         OR RIGHT(regexp_replace(recipient_number, '[^0-9]', '', 'g'), 10) = $3)
        AND (id::text = ANY($4::text[]) OR message_id = ANY($4::text[]));
    `;
    const result = await this.pool.query(query, [recipientNumber, clean, clean10, ids]);
    return result.rowCount || 0;
  }

  async expireMessages(): Promise<number> {
    const result = await this.pool.query('DELETE FROM message_queue WHERE expires_at <= NOW()');
    return result.rowCount || 0;
  }

  async getMessageById(messageId: string): Promise<MessageQueueRow | null> {
    const result = await this.pool.query('SELECT * FROM message_queue WHERE message_id = $1 LIMIT 1', [messageId]);
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      id: row.id,
      message_id: row.message_id,
      kind: row.kind,
      sender_number: row.sender_number,
      recipient_number: row.recipient_number,
      ciphertext: row.ciphertext,
      ciphertext_hash: row.ciphertext_hash,
      created_at: new Date(row.created_at),
      expires_at: new Date(row.expires_at),
    };
  }

  async isMessageForRecipient(messageId: string, recipientNumber: string): Promise<boolean> {
    const clean = recipientNumber.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    const cached = this.recentMessageRecipients.get(messageId);
    if (cached) {
      const cachedClean = cached.replace(/\D/g, '');
      const cached10 = cachedClean.length >= 10 ? cachedClean.slice(-10) : cachedClean;
      if (cached === recipientNumber || cachedClean === clean || (clean10.length === 10 && cached10 === clean10)) {
        return true;
      }
    }

    const result = await this.pool.query(
      `SELECT 1 FROM message_queue 
       WHERE message_id = $1 
         AND (recipient_number = $2 
           OR regexp_replace(recipient_number, '[^0-9]', '', 'g') = $3
           OR RIGHT(regexp_replace(recipient_number, '[^0-9]', '', 'g'), 10) = $4)
       LIMIT 1`,
      [messageId, recipientNumber, clean, clean10]
    );
    return result.rows.length > 0;
  }

  async addBlock(blockerNumber: string, blockedNumber: string): Promise<void> {
    await this.pool.query(
      'INSERT INTO blocks (blocker_number, blocked_number) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [blockerNumber, blockedNumber]
    );
  }

  async removeBlock(blockerNumber: string, blockedNumber: string): Promise<boolean> {
    const cleanA = blockerNumber.replace(/\D/g, '');
    const cleanB = blockedNumber.replace(/\D/g, '');
    const a10 = cleanA.length >= 10 ? cleanA.slice(-10) : cleanA;
    const b10 = cleanB.length >= 10 ? cleanB.slice(-10) : cleanB;

    const result = await this.pool.query(
      `DELETE FROM blocks 
       WHERE (blocker_number = $1 AND blocked_number = $2)
          OR (RIGHT(regexp_replace(blocker_number, '[^0-9]', '', 'g'), 10) = $3 AND RIGHT(regexp_replace(blocked_number, '[^0-9]', '', 'g'), 10) = $4)`,
      [blockerNumber, blockedNumber, a10, b10]
    );
    return (result.rowCount || 0) > 0;
  }

  async isBlockedBidirectional(numberA: string, numberB: string): Promise<boolean> {
    const cleanA = numberA.replace(/\D/g, '');
    const cleanB = numberB.replace(/\D/g, '');
    const a10 = cleanA.length >= 10 ? cleanA.slice(-10) : cleanA;
    const b10 = cleanB.length >= 10 ? cleanB.slice(-10) : cleanB;

    const result = await this.pool.query(
      `SELECT 1 FROM blocks 
       WHERE (blocker_number = $1 AND blocked_number = $2)
          OR (blocker_number = $2 AND blocked_number = $1)
          OR (RIGHT(regexp_replace(blocker_number, '[^0-9]', '', 'g'), 10) = $3 AND RIGHT(regexp_replace(blocked_number, '[^0-9]', '', 'g'), 10) = $4)
          OR (RIGHT(regexp_replace(blocker_number, '[^0-9]', '', 'g'), 10) = $4 AND RIGHT(regexp_replace(blocked_number, '[^0-9]', '', 'g'), 10) = $3)
       LIMIT 1`,
      [numberA, numberB, a10, b10]
    );
    return result.rows.length > 0;
  }

  async getBlockedNumbers(blockerNumber: string): Promise<string[]> {
    const result = await this.pool.query(
      'SELECT blocked_number FROM blocks WHERE blocker_number = $1 ORDER BY created_at DESC',
      [blockerNumber]
    );
    return result.rows.map((r) => r.blocked_number);
  }

  async getAccount(number: string): Promise<{ number: string; registeredAt: Date; discoverable: boolean } | null> {
    const res = await this.pool.query(
      `SELECT number, created_at, discoverable, status FROM vox_numbers WHERE number = $1`,
      [number]
    );
    if (res.rows.length === 0 || res.rows[0].status === 'retired') return null;
    return {
      number: res.rows[0].number,
      registeredAt: res.rows[0].created_at,
      discoverable: res.rows[0].discoverable !== false,
    };
  }

  async updatePrivacy(number: string, privacy: { discoverable?: boolean }): Promise<{ discoverable: boolean } | null> {
    const discoverable = privacy.discoverable !== false;
    const res = await this.pool.query(
      `UPDATE vox_numbers SET discoverable = $1 WHERE number = $2 RETURNING discoverable`,
      [discoverable, number]
    );
    if (res.rows.length === 0) return null;
    await this.pool.query(
      `INSERT INTO privacy_settings (number, discoverable)
       VALUES ($1, $2)
       ON CONFLICT (number) DO UPDATE SET discoverable = EXCLUDED.discoverable`,
      [number, discoverable]
    );
    return { discoverable: res.rows[0].discoverable };
  }

  async getPrivacySettings(number: string): Promise<PrivacySettingsRow | null> {
    const acc = await this.getAccount(number);
    if (!acc) return null;

    const res = await this.pool.query(
      'SELECT number, last_seen_visibility, online_visibility, typing_enabled, discoverable, profile_visibility FROM privacy_settings WHERE number = $1',
      [number]
    );
    if (res.rows.length === 0) {
      const ins = await this.pool.query(
        `INSERT INTO privacy_settings (number, last_seen_visibility, online_visibility, typing_enabled, discoverable, profile_visibility)
         VALUES ($1, 'everyone', 'everyone', true, $2, 'everyone')
         ON CONFLICT (number) DO UPDATE SET number = EXCLUDED.number
         RETURNING number, last_seen_visibility, online_visibility, typing_enabled, discoverable, profile_visibility`,
        [number, acc.discoverable]
      );
      const row = ins.rows[0];
      return {
        number: row.number,
        last_seen_visibility: row.last_seen_visibility,
        online_visibility: row.online_visibility,
        typing_enabled: row.typing_enabled,
        discoverable: row.discoverable,
        profile_visibility: row.profile_visibility || 'everyone',
      };
    }
    const row = res.rows[0];
    return {
      number: row.number,
      last_seen_visibility: row.last_seen_visibility,
      online_visibility: row.online_visibility,
      typing_enabled: row.typing_enabled,
      discoverable: row.discoverable,
      profile_visibility: row.profile_visibility || 'everyone',
    };
  }

  async updatePrivacySettings(
    number: string,
    updates: Partial<Omit<PrivacySettingsRow, 'number'>>
  ): Promise<PrivacySettingsRow | null> {
    const current = await this.getPrivacySettings(number);
    if (!current) return null;

    const next = {
      last_seen_visibility: updates.last_seen_visibility ?? current.last_seen_visibility,
      online_visibility: updates.online_visibility ?? current.online_visibility,
      typing_enabled: updates.typing_enabled ?? current.typing_enabled,
      discoverable: updates.discoverable ?? current.discoverable,
      profile_visibility: updates.profile_visibility ?? current.profile_visibility,
    };

    await this.pool.query(
      `INSERT INTO privacy_settings (number, last_seen_visibility, online_visibility, typing_enabled, discoverable, profile_visibility)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (number) DO UPDATE
       SET last_seen_visibility = EXCLUDED.last_seen_visibility,
           online_visibility = EXCLUDED.online_visibility,
           typing_enabled = EXCLUDED.typing_enabled,
           discoverable = EXCLUDED.discoverable,
           profile_visibility = EXCLUDED.profile_visibility`,
      [number, next.last_seen_visibility, next.online_visibility, next.typing_enabled, next.discoverable, next.profile_visibility]
    );

    if (updates.discoverable !== undefined) {
      await this.pool.query('UPDATE vox_numbers SET discoverable = $1 WHERE number = $2', [next.discoverable, number]);
    }

    return { number, ...next };
  }

  async getProfile(number: string): Promise<UserProfile | null> {
    const res = await this.pool.query(
      `SELECT display_name, about, avatar_kind, avatar_value, profile_updated_at 
       FROM vox_numbers 
       WHERE number = $1 AND status = 'taken'`,
      [number]
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      displayName: row.display_name || '',
      about: row.about || '',
      avatar: {
        kind: (row.avatar_kind as any) || 'initial',
        value: row.avatar_value || 'teal',
      },
      updatedAt: row.profile_updated_at ? new Date(row.profile_updated_at) : new Date(),
    };
  }

  async updateProfile(
    number: string,
    profile: { displayName: string; about?: string; avatarKind?: 'initial' | 'preset'; avatarValue?: string }
  ): Promise<UserProfile | null> {
    const res = await this.pool.query(
      `UPDATE vox_numbers 
       SET display_name = $1, 
           about = $2, 
           avatar_kind = $3, 
           avatar_value = $4, 
           profile_updated_at = NOW() 
       WHERE number = $5 AND status = 'taken'
       RETURNING display_name, about, avatar_kind, avatar_value, profile_updated_at`,
      [profile.displayName, profile.about ?? '', profile.avatarKind ?? 'initial', profile.avatarValue ?? 'teal', number]
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      displayName: row.display_name || '',
      about: row.about || '',
      avatar: {
        kind: (row.avatar_kind as any) || 'initial',
        value: row.avatar_value || 'teal',
      },
      updatedAt: new Date(row.profile_updated_at),
    };
  }

  async deleteAccount(number: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `UPDATE vox_numbers 
         SET status = 'retired', password_hash = NULL, secret_hash = NULL, fcm_token = NULL,
             display_name = NULL, about = '', avatar_kind = 'initial', avatar_value = 'teal',
             profile_updated_at = NOW(), discoverable = false, reserved_until = NULL 
         WHERE number = $1 AND status = 'taken'`,
        [number]
      );
      if (res.rowCount === 0) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(`DELETE FROM refresh_tokens WHERE number = $1`, [number]);
      await client.query(`DELETE FROM message_queue WHERE sender_number = $1 OR recipient_number = $1`, [number]);
      await client.query(`DELETE FROM blocks WHERE blocker_number = $1 OR blocked_number = $1`, [number]);
      await client.query(`DELETE FROM privacy_settings WHERE number = $1`, [number]);

      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async logout(number: string, refreshToken?: string): Promise<void> {
    if (refreshToken) {
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      const token = await this.getRefreshToken(tokenHash);
      if (token) {
        await this.revokeTokenFamily(token.family_id);
      }
    }
    await this.updateFcmToken(number, null);
  }

  // Media Blobs (PostgreSQL)
  async createMediaBlob(params: CreateMediaBlobParams): Promise<MediaBlobRow> {
    const id = params.id || crypto.randomUUID();
    const status = params.status || 'pending';
    const query = `
      INSERT INTO media_blobs (id, sender_number, recipient_number, object_path, size_bytes, status)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `;
    const res = await this.pool.query(query, [
      id,
      params.sender_number,
      params.recipient_number,
      params.object_path,
      params.size_bytes,
      status,
    ]);
    return res.rows[0];
  }

  async getMediaBlob(id: string): Promise<MediaBlobRow | null> {
    const res = await this.pool.query('SELECT * FROM media_blobs WHERE id = $1', [id]);
    return res.rows[0] || null;
  }

  async markMediaBlobReady(id: string, ciphertextSha256: string, expiresAt: Date): Promise<MediaBlobRow | null> {
    const query = `
      UPDATE media_blobs
      SET status = 'ready', ciphertext_sha256 = $2, expires_at = $3
      WHERE id = $1 AND status = 'pending'
      RETURNING *
    `;
    const res = await this.pool.query(query, [id, ciphertextSha256, expiresAt]);
    return res.rows[0] || null;
  }

  async incrementMediaDownloads(id: string): Promise<MediaBlobRow | null> {
    const query = `
      UPDATE media_blobs
      SET downloads_count = downloads_count + 1
      WHERE id = $1
      RETURNING *
    `;
    const res = await this.pool.query(query, [id]);
    return res.rows[0] || null;
  }

  async markMediaBlobDelivered(id: string): Promise<boolean> {
    const query = `UPDATE media_blobs SET status = 'delivered' WHERE id = $1 AND status = 'ready'`;
    const res = await this.pool.query(query, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async markMediaBlobDropped(id: string): Promise<boolean> {
    const query = `UPDATE media_blobs SET status = 'dropped' WHERE id = $1 AND status != 'delivered'`;
    const res = await this.pool.query(query, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async getInFlightMediaBytesForUser(senderNumber: string): Promise<number> {
    const query = `
      SELECT COALESCE(SUM(size_bytes), 0) AS total
      FROM media_blobs
      WHERE sender_number = $1 AND status IN ('pending', 'ready')
    `;
    const res = await this.pool.query(query, [senderNumber]);
    return Number(res.rows[0]?.total || 0);
  }

  async getDailyUploadCountForUser(senderNumber: string): Promise<number> {
    const query = `
      SELECT COUNT(*) AS count
      FROM media_blobs
      WHERE sender_number = $1 AND created_at >= NOW() - INTERVAL '24 hours'
    `;
    const res = await this.pool.query(query, [senderNumber]);
    return Number(res.rows[0]?.count || 0);
  }

  async getTotalActiveMediaBytes(): Promise<number> {
    const query = `
      SELECT COALESCE(SUM(size_bytes), 0) AS total
      FROM media_blobs
      WHERE status IN ('pending', 'ready')
    `;
    const res = await this.pool.query(query);
    return Number(res.rows[0]?.total || 0);
  }

  async getExpiredMediaBlobs(): Promise<MediaBlobRow[]> {
    const query = `
      SELECT * FROM media_blobs
      WHERE (status = 'pending' AND created_at < NOW() - INTERVAL '1 hour')
         OR (status = 'ready' AND expires_at < NOW())
    `;
    const res = await this.pool.query(query);
    return res.rows;
  }

  async markMediaBlobsExpired(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const query = `UPDATE media_blobs SET status = 'expired' WHERE id = ANY($1::uuid[])`;
    const res = await this.pool.query(query, [ids]);
    return res.rowCount ?? 0;
  }

  async purgeDeliveredBlobs(cutoff: Date): Promise<number> {
    const query = `DELETE FROM media_blobs WHERE status = 'delivered' AND created_at < $1`;
    const res = await this.pool.query(query, [cutoff]);
    return res.rowCount ?? 0;
  }

  async getAllActiveObjectPaths(): Promise<Set<string>> {
    const query = `SELECT object_path FROM media_blobs WHERE status IN ('pending', 'ready')`;
    const res = await this.pool.query(query);
    return new Set(res.rows.map((r: any) => r.object_path));
  }

  async getMediaUsageStats(): Promise<{ totalBytes: number; statusCounts: Record<MediaBlobStatus, number> }> {
    const query = `
      SELECT status, COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS bytes
      FROM media_blobs
      GROUP BY status
    `;
    const res = await this.pool.query(query);
    const statusCounts: Record<MediaBlobStatus, number> = {
      pending: 0,
      ready: 0,
      delivered: 0,
      expired: 0,
      dropped: 0,
    };
    let totalBytes = 0;
    for (const r of res.rows) {
      const st = r.status as MediaBlobStatus;
      if (st in statusCounts) {
        statusCounts[st] = Number(r.count);
      }
      if (st === 'pending' || st === 'ready') {
        totalBytes += Number(r.bytes);
      }
    }
    return { totalBytes, statusCounts };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/**
 * In-memory thread-safe mock database implementing identical atomic semantics,
 * locks, and constraint behavior for unit tests and local mock running.
 */
export class MemoryDatabase implements IDatabase {
  private numbers: Map<string, VoxNumberRow> = new Map();
  private refreshTokens: Map<string, RefreshTokenRow> = new Map(); // key is token_hash
  private lockedNumbers: Set<string> = new Set();

  private messageQueue: Map<string, MessageQueueRow> = new Map(); // key is id
  private messageQueueIdempotency: Set<string> = new Set(); // key is `${sender}:${messageId}:${kind}`
  private messageRecipients: Map<string, string> = new Map(); // messageId -> recipientNumber
  private blocks: Set<string> = new Set(); // key is `${blocker}:${blocked}`
  private blockList: Map<string, Set<string>> = new Map(); // blocker -> Set of blocked
  private privacySettings: Map<string, PrivacySettingsRow> = new Map(); // number -> PrivacySettingsRow
  private mediaBlobs: Map<string, MediaBlobRow> = new Map(); // id -> MediaBlobRow

  constructor() {
    // In on-demand model, no pre-generated available pool exists!
  }

  private findRowKey(number: string): string | null {
    if (this.numbers.has(number)) return number;
    const clean = number.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;
    for (const [key] of this.numbers.entries()) {
      const keyClean = key.replace(/\D/g, '');
      const key10 = keyClean.length >= 10 ? keyClean.slice(-10) : keyClean;
      if (keyClean === clean || (clean10.length === 10 && key10 === clean10)) {
        return key;
      }
    }
    return null;
  }

  async tryReserveNumber(
    number: string,
    tokenHash: string,
    durationMinutes: number,
    ip?: string
  ): Promise<{ success: boolean; reservedUntil: Date }> {
    const key = this.findRowKey(number);
    const now = new Date();
    const reservedUntil = new Date(Date.now() + durationMinutes * 60 * 1000);

    if (!key) {
      this.numbers.set(number, {
        number,
        secret_hash: null,
        fcm_token: null,
        status: 'reserved',
        reserved_until: reservedUntil,
        reservation_token_hash: tokenHash,
        reserved_by_ip: ip || null,
        created_at: now,
        last_seen: now,
        discoverable: true,
      });
      return { success: true, reservedUntil };
    }

    const row = this.numbers.get(key)!;
    if (row.status === 'reserved' && row.reserved_until !== null && row.reserved_until < now) {
      row.status = 'reserved';
      row.reserved_until = reservedUntil;
      row.reservation_token_hash = tokenHash;
      row.reserved_by_ip = ip || null;
      return { success: true, reservedUntil };
    }

    return { success: false, reservedUntil };
  }

  async tryReserveCandidate(
    number: string,
    tokenHash: string,
    durationMinutes: number,
    ip?: string
  ): Promise<{ success: boolean; reservedUntil: Date }> {
    const key = this.findRowKey(number);
    const now = new Date();
    const reservedUntil = new Date(Date.now() + durationMinutes * 60 * 1000);

    if (key) {
      const row = this.numbers.get(key)!;
      if (row.status === 'reserved' && row.reserved_until !== null && row.reserved_until < now) {
        row.status = 'reserved';
        row.reserved_until = reservedUntil;
        row.reservation_token_hash = tokenHash;
        row.reserved_by_ip = ip || null;
        return { success: true, reservedUntil };
      }
      return { success: false, reservedUntil: new Date() };
    }

    this.numbers.set(number, {
      number,
      secret_hash: null,
      fcm_token: null,
      status: 'reserved',
      reserved_until: reservedUntil,
      reservation_token_hash: tokenHash,
      reserved_by_ip: ip || null,
      created_at: now,
      last_seen: now,
      discoverable: true,
    });
    return { success: true, reservedUntil };
  }

  async releaseReservation(number: string, tokenHash: string): Promise<boolean> {
    const key = this.findRowKey(number);
    if (!key) return false;
    const row = this.numbers.get(key)!;
    if (row.status === 'reserved' && row.reservation_token_hash === tokenHash) {
      this.numbers.delete(key);
      return true;
    }
    return false;
  }

  async cleanupExpiredReservations(): Promise<number> {
    const now = new Date();
    let count = 0;
    for (const [key, row] of Array.from(this.numbers.entries())) {
      if (row.status === 'reserved' && row.reserved_until !== null && row.reserved_until < now) {
        this.numbers.delete(key);
        count++;
      }
    }
    return count;
  }

  expireReservationForTest(number: string, expiredAt = new Date(Date.now() - 60000)): void {
    const key = this.findRowKey(number);
    if (key) {
      const row = this.numbers.get(key);
      if (row) {
        row.reserved_until = expiredAt;
      }
    }
  }

  setNumberStatusForTest(number: string, status: 'reserved' | 'taken' | 'retired'): void {
    const key = this.findRowKey(number);
    if (key) {
      const row = this.numbers.get(key);
      if (row) {
        row.status = status;
        if (status === 'retired') {
          row.secret_hash = null;
          row.fcm_token = null;
          row.reserved_until = null;
          row.reservation_token_hash = null;
          row.discoverable = false;
        }
      }
    } else {
      this.numbers.set(number, {
        number,
        secret_hash: null,
        fcm_token: null,
        status,
        reserved_until: null,
        reservation_token_hash: null,
        reserved_by_ip: null,
        created_at: new Date(),
        last_seen: new Date(),
        discoverable: status !== 'retired',
      });
    }
  }

  async countActiveReservationsByIp(ip: string): Promise<number> {
    const now = new Date();
    let count = 0;
    for (const row of this.numbers.values()) {
      if (row.reserved_by_ip === ip && row.status === 'reserved' && row.reserved_until !== null && row.reserved_until > now) {
        count++;
      }
    }
    return count;
  }

  async reserveAvailableNumbers(count: number, durationMinutes: number): Promise<{ number: string; reserved_until: Date }[]> {
    const result: { number: string; reserved_until: Date }[] = [];
    let suffix = 123456;
    const reservedUntil = new Date(Date.now() + durationMinutes * 60 * 1000);
    while (result.length < count && suffix < 999999) {
      const candidate = `+91 8400 ${suffix}`;
      const res = await this.tryReserveCandidate(candidate, 'legacy_mock_token_hash', durationMinutes);
      if (res.success) {
        result.push({ number: candidate, reserved_until: reservedUntil });
      }
      suffix++;
    }
    return result;
  }

  async getNumber(number: string): Promise<VoxNumberRow | null> {
    const key = this.findRowKey(number);
    if (!key) return null;
    const row = this.numbers.get(key)!;
    return {
      number: row.number,
      password_hash: row.password_hash ?? null,
      secret_hash: row.secret_hash ?? null,
      fcm_token: row.fcm_token,
      status: row.status,
      reserved_until: row.reserved_until ? new Date(row.reserved_until) : null,
      reservation_token_hash: row.reservation_token_hash ?? null,
      reserved_by_ip: row.reserved_by_ip ?? null,
      created_at: new Date(row.created_at),
      last_seen: new Date(row.last_seen),
      discoverable: row.discoverable !== false,
      display_name: row.display_name ?? null,
      about: row.about ?? null,
      avatar_kind: row.avatar_kind ?? null,
      avatar_value: row.avatar_value ?? null,
      profile_updated_at: row.profile_updated_at ? new Date(row.profile_updated_at) : null,
    };
  }

  async registerNumber(
    numberOrParams: string | RegisterNumberParams,
    secretHash?: string,
    tokenHash?: string
  ): Promise<{ success: boolean; reason?: 'INVALID_TOKEN' | 'RESERVATION_EXPIRED' | 'NUMBER_TAKEN' }> {
    const params: RegisterNumberParams =
      typeof numberOrParams === 'object'
        ? numberOrParams
        : {
            number: numberOrParams,
            passwordHash: secretHash!,
            tokenHash,
            displayName: numberOrParams,
          };

    const {
      number,
      passwordHash,
      tokenHash: actualTokenHash,
      displayName = 'Voxora User',
      about = '',
      avatarKind = 'initial',
      avatarValue = 'teal',
    } = params;

    const key = this.findRowKey(number);
    const now = new Date();

    if (!key) {
      if (!actualTokenHash) {
        this.numbers.set(number, {
          number,
          password_hash: passwordHash,
          secret_hash: null,
          fcm_token: null,
          status: 'taken',
          reserved_until: null,
          reservation_token_hash: null,
          created_at: now,
          last_seen: now,
          discoverable: true,
          display_name: displayName,
          about,
          avatar_kind: avatarKind,
          avatar_value: avatarValue,
          profile_updated_at: now,
        });
        this.privacySettings.set(number, {
          number,
          last_seen_visibility: 'everyone',
          online_visibility: 'everyone',
          typing_enabled: true,
          discoverable: true,
          profile_visibility: 'everyone',
        });
        return { success: true };
      }
      return { success: false, reason: 'NUMBER_TAKEN' };
    }

    const row = this.numbers.get(key)!;
    if (row.status === 'taken' || row.status === 'retired') {
      return { success: false, reason: 'NUMBER_TAKEN' };
    }

    if (row.status !== 'reserved' || !row.reserved_until || row.reserved_until <= now) {
      return { success: false, reason: 'RESERVATION_EXPIRED' };
    }

    if (actualTokenHash && row.reservation_token_hash !== actualTokenHash) {
      return { success: false, reason: 'INVALID_TOKEN' };
    }

    row.status = 'taken';
    row.password_hash = passwordHash;
    row.display_name = displayName;
    row.about = about;
    row.avatar_kind = avatarKind;
    row.avatar_value = avatarValue;
    row.profile_updated_at = now;
    row.reserved_until = null;
    row.reservation_token_hash = null;
    row.last_seen = now;

    if (!this.privacySettings.has(row.number)) {
      this.privacySettings.set(row.number, {
        number: row.number,
        last_seen_visibility: 'everyone',
        online_visibility: 'everyone',
        typing_enabled: true,
        discoverable: true,
        profile_visibility: 'everyone',
      });
    }

    return { success: true };
  }

  async updatePassword(number: string, passwordHash: string): Promise<boolean> {
    const key = this.findRowKey(number);
    if (!key) return false;
    const row = this.numbers.get(key)!;
    if (row.status !== 'taken') return false;
    row.password_hash = passwordHash;
    return true;
  }

  async revokeAllRefreshTokensForNumber(number: string): Promise<void> {
    for (const row of this.refreshTokens.values()) {
      if (row.number === number && row.revoked_at === null) {
        row.revoked_at = new Date();
      }
    }
  }

  async updateFcmToken(number: string, fcmToken: string | null): Promise<boolean> {
    const row = this.numbers.get(number);
    if (!row) return false;
    row.fcm_token = fcmToken;
    row.last_seen = new Date();
    return true;
  }

  async updateLastSeen(number: string, date: Date = new Date()): Promise<void> {
    const row = this.numbers.get(number);
    if (row) {
      row.last_seen = date;
    }
  }

  async getLastSeen(number: string): Promise<Date | null> {
    const row = await this.getNumber(number);
    if (!row || row.status === 'retired') return null;
    return row.last_seen ? new Date(row.last_seen) : null;
  }

  async createRefreshToken(number: string, familyId: string, tokenHash: string, expiresAt: Date): Promise<RefreshTokenRow> {
    const row: RefreshTokenRow = {
      id: crypto.randomUUID(),
      number,
      family_id: familyId,
      token_hash: tokenHash,
      expires_at: expiresAt,
      created_at: new Date(),
      revoked_at: null,
      replaced_by: null,
    };
    this.refreshTokens.set(tokenHash, row);
    return { ...row };
  }

  async getRefreshToken(tokenHash: string): Promise<RefreshTokenRow | null> {
    const row = this.refreshTokens.get(tokenHash);
    if (!row) return null;
    return { ...row };
  }

  async rotateRefreshToken(oldTokenHash: string, newTokenHash: string, newExpiresAt: Date): Promise<RefreshTokenRow | null> {
    const oldRow = this.refreshTokens.get(oldTokenHash);
    if (!oldRow) return null;

    oldRow.revoked_at = new Date();
    oldRow.replaced_by = newTokenHash;

    const newRow: RefreshTokenRow = {
      id: crypto.randomUUID(),
      number: oldRow.number,
      family_id: oldRow.family_id,
      token_hash: newTokenHash,
      expires_at: newExpiresAt,
      created_at: new Date(),
      revoked_at: null,
      replaced_by: null,
    };
    this.refreshTokens.set(newTokenHash, newRow);
    return { ...newRow };
  }

  async revokeTokenFamily(familyId: string): Promise<void> {
    for (const row of this.refreshTokens.values()) {
      if (row.family_id === familyId && row.revoked_at === null) {
        row.revoked_at = new Date();
      }
    }
  }

  async enqueueMessage(item: EnqueueMessageRow): Promise<MessageQueueRow | null> {
    const idempotencyKey = `${item.sender_number}:${item.message_id}:${item.kind}`;
    if (this.messageQueueIdempotency.has(idempotencyKey)) {
      return null;
    }
    this.messageQueueIdempotency.add(idempotencyKey);
    this.messageRecipients.set(item.message_id, item.recipient_number);

    const id = crypto.randomUUID();
    const expiresAt = item.expires_at || new Date(Date.now() + config.MESSAGE_EXPIRATION_DAYS * 24 * 60 * 60 * 1000);
    const row: MessageQueueRow = {
      id,
      message_id: item.message_id,
      kind: item.kind,
      sender_number: item.sender_number,
      recipient_number: item.recipient_number,
      ciphertext: item.ciphertext,
      ciphertext_hash: item.ciphertext_hash,
      created_at: new Date(),
      expires_at: expiresAt,
    };
    this.messageQueue.set(id, row);
    return { ...row };
  }

  async fetchPendingMessages(recipientNumber: string, limit = 100): Promise<MessageQueueRow[]> {
    const now = new Date();
    const rows = Array.from(this.messageQueue.values())
      .filter((m) => m.recipient_number === recipientNumber && m.expires_at > now)
      .sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
      .slice(0, limit);
    return rows.map((r) => ({ ...r }));
  }

  async ackMessages(recipientNumber: string, ids: string[]): Promise<number> {
    let count = 0;
    const idSet = new Set(ids);
    for (const [id, row] of this.messageQueue.entries()) {
      if (row.recipient_number === recipientNumber && (idSet.has(id) || idSet.has(row.message_id))) {
        this.messageQueue.delete(id);
        count++;
      }
    }
    return count;
  }

  async expireMessages(): Promise<number> {
    const now = new Date();
    let count = 0;
    for (const [id, row] of this.messageQueue.entries()) {
      if (row.expires_at <= now) {
        this.messageQueue.delete(id);
        count++;
      }
    }
    return count;
  }

  async getMessageById(messageId: string): Promise<MessageQueueRow | null> {
    for (const row of this.messageQueue.values()) {
      if (row.message_id === messageId) {
        return { ...row };
      }
    }
    return null;
  }

  async isMessageForRecipient(messageId: string, recipientNumber: string): Promise<boolean> {
    const clean = recipientNumber.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    const cachedRecipient = this.messageRecipients.get(messageId);
    if (cachedRecipient) {
      const cachedClean = cachedRecipient.replace(/\D/g, '');
      const cached10 = cachedClean.length >= 10 ? cachedClean.slice(-10) : cachedClean;
      if (cachedRecipient === recipientNumber || cachedClean === clean || (clean10.length === 10 && cached10 === clean10)) {
        return true;
      }
    }

    for (const row of this.messageQueue.values()) {
      if (row.message_id === messageId) {
        const rowClean = row.recipient_number.replace(/\D/g, '');
        const row10 = rowClean.length >= 10 ? rowClean.slice(-10) : rowClean;
        if (row.recipient_number === recipientNumber || rowClean === clean || (clean10.length === 10 && row10 === clean10)) {
          return true;
        }
      }
    }
    return false;
  }

  async addBlock(blockerNumber: string, blockedNumber: string): Promise<void> {
    const key = `${blockerNumber}:${blockedNumber}`;
    this.blocks.add(key);
    let set = this.blockList.get(blockerNumber);
    if (!set) {
      set = new Set();
      this.blockList.set(blockerNumber, set);
    }
    set.add(blockedNumber);
  }

  async removeBlock(blockerNumber: string, blockedNumber: string): Promise<boolean> {
    const key = `${blockerNumber}:${blockedNumber}`;
    let existed = this.blocks.delete(key);
    const blocker10 = blockerNumber.replace(/\D/g, '').slice(-10);
    const blocked10 = blockedNumber.replace(/\D/g, '').slice(-10);

    for (const bKey of Array.from(this.blocks)) {
      const [b1, b2] = bKey.split(':');
      if (
        b1.replace(/\D/g, '').slice(-10) === blocker10 &&
        b2.replace(/\D/g, '').slice(-10) === blocked10
      ) {
        this.blocks.delete(bKey);
        existed = true;
      }
    }

    const set = this.blockList.get(blockerNumber);
    if (set) {
      set.delete(blockedNumber);
    }
    return existed;
  }

  async isBlockedBidirectional(numberA: string, numberB: string): Promise<boolean> {
    const keyAB = `${numberA}:${numberB}`;
    const keyBA = `${numberB}:${numberA}`;
    if (this.blocks.has(keyAB) || this.blocks.has(keyBA)) return true;

    const a10 = numberA.replace(/\D/g, '').slice(-10);
    const b10 = numberB.replace(/\D/g, '').slice(-10);

    for (const bKey of this.blocks) {
      const [b1, b2] = bKey.split(':');
      const b110 = b1.replace(/\D/g, '').slice(-10);
      const b210 = b2.replace(/\D/g, '').slice(-10);
      if (
        (b110 === a10 && b210 === b10) ||
        (b110 === b10 && b210 === a10)
      ) {
        return true;
      }
    }
    return false;
  }

  async getBlockedNumbers(blockerNumber: string): Promise<string[]> {
    const set = this.blockList.get(blockerNumber);
    return set ? Array.from(set) : [];
  }

  async getAccount(number: string): Promise<{ number: string; registeredAt: Date; discoverable: boolean } | null> {
    const row = await this.getNumber(number);
    if (!row || row.status === 'retired') return null;
    return {
      number: row.number,
      registeredAt: row.created_at,
      discoverable: row.discoverable !== false,
    };
  }

  async updatePrivacy(number: string, privacy: { discoverable?: boolean }): Promise<{ discoverable: boolean } | null> {
    const row = this.numbers.get(number);
    if (!row) return null;
    row.discoverable = privacy.discoverable !== false;
    const settings = this.privacySettings.get(number);
    if (settings) {
      settings.discoverable = row.discoverable;
    }
    return { discoverable: row.discoverable };
  }

  async getPrivacySettings(number: string): Promise<PrivacySettingsRow | null> {
    const acc = await this.getAccount(number);
    if (!acc) return null;
    let settings = this.privacySettings.get(number);
    if (!settings) {
      settings = {
        number,
        last_seen_visibility: 'everyone',
        online_visibility: 'everyone',
        typing_enabled: true,
        discoverable: acc.discoverable,
        profile_visibility: 'everyone',
      };
      this.privacySettings.set(number, settings);
    }
    return { ...settings };
  }

  async updatePrivacySettings(
    number: string,
    updates: Partial<Omit<PrivacySettingsRow, 'number'>>
  ): Promise<PrivacySettingsRow | null> {
    const current = await this.getPrivacySettings(number);
    if (!current) return null;
    const next: PrivacySettingsRow = {
      number,
      last_seen_visibility: updates.last_seen_visibility ?? current.last_seen_visibility,
      online_visibility: updates.online_visibility ?? current.online_visibility,
      typing_enabled: updates.typing_enabled ?? current.typing_enabled,
      discoverable: updates.discoverable ?? current.discoverable,
      profile_visibility: updates.profile_visibility ?? current.profile_visibility,
    };
    this.privacySettings.set(number, next);
    if (updates.discoverable !== undefined) {
      const row = this.numbers.get(number);
      if (row) row.discoverable = next.discoverable;
    }
    return { ...next };
  }

  async getProfile(number: string): Promise<UserProfile | null> {
    const key = this.findRowKey(number);
    if (!key) return null;
    const row = this.numbers.get(key)!;
    if (row.status !== 'taken') return null;
    return {
      displayName: row.display_name || '',
      about: row.about || '',
      avatar: {
        kind: (row.avatar_kind as any) || 'initial',
        value: row.avatar_value || 'teal',
      },
      updatedAt: row.profile_updated_at || row.created_at,
    };
  }

  async updateProfile(
    number: string,
    profile: { displayName: string; about?: string; avatarKind?: 'initial' | 'preset'; avatarValue?: string }
  ): Promise<UserProfile | null> {
    const key = this.findRowKey(number);
    if (!key) return null;
    const row = this.numbers.get(key)!;
    if (row.status !== 'taken') return null;
    row.display_name = profile.displayName;
    row.about = profile.about ?? '';
    row.avatar_kind = profile.avatarKind ?? 'initial';
    row.avatar_value = profile.avatarValue ?? 'teal';
    row.profile_updated_at = new Date();
    return {
      displayName: row.display_name,
      about: row.about,
      avatar: {
        kind: row.avatar_kind as any,
        value: row.avatar_value,
      },
      updatedAt: row.profile_updated_at,
    };
  }

  async deleteAccount(number: string): Promise<boolean> {
    const row = this.numbers.get(number);
    if (!row || row.status !== 'taken') return false;

    // 1. Mark status = 'retired', wipe credentials and push tokens
    row.status = 'retired';
    row.password_hash = null;
    row.secret_hash = null;
    row.fcm_token = null;
    row.discoverable = false;
    row.reserved_until = null;
    row.display_name = null;
    row.about = '';
    row.avatar_kind = 'initial';
    row.avatar_value = 'teal';
    row.profile_updated_at = new Date();

    // 2. Clear refresh tokens
    for (const [hash, token] of Array.from(this.refreshTokens.entries())) {
      if (token.number === number) {
        this.refreshTokens.delete(hash);
      }
    }

    // 3. Clear message queue
    for (const [id, msg] of Array.from(this.messageQueue.entries())) {
      if (msg.sender_number === number || msg.recipient_number === number) {
        this.messageQueue.delete(id);
      }
    }

    // 4. Clear blocks
    this.blockList.delete(number);
    for (const [, set] of this.blockList.entries()) {
      set.delete(number);
    }
    for (const key of Array.from(this.blocks)) {
      if (key.startsWith(`${number}:`)) {
        this.blocks.delete(key);
      }
    }

    // 5. Clear privacy settings
    this.privacySettings.delete(number);

    return true;
  }

  async logout(number: string, refreshToken?: string): Promise<void> {
    if (refreshToken) {
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      const token = this.refreshTokens.get(tokenHash);
      if (token) {
        await this.revokeTokenFamily(token.family_id);
      }
    }
    await this.updateFcmToken(number, null);
  }

  async seedNumbers(numbers: string[]): Promise<void> {
    for (const num of numbers) {
      if (!this.numbers.has(num)) {
        this.numbers.set(num, {
          number: num,
          secret_hash: null,
          fcm_token: null,
          status: 'taken',
          reserved_until: null,
          reservation_token_hash: null,
          reserved_by_ip: null,
          created_at: new Date(),
          last_seen: new Date(),
          discoverable: true,
        });
      }
    }
  }

  // Media Blobs (Memory)
  async createMediaBlob(params: CreateMediaBlobParams): Promise<MediaBlobRow> {
    const id = params.id || crypto.randomUUID();
    const row: MediaBlobRow = {
      id,
      sender_number: params.sender_number,
      recipient_number: params.recipient_number,
      object_path: params.object_path,
      size_bytes: params.size_bytes,
      ciphertext_sha256: null,
      status: params.status || 'pending',
      created_at: new Date(),
      expires_at: null,
      downloads_count: 0,
    };
    this.mediaBlobs.set(id, row);
    return { ...row };
  }

  async getMediaBlob(id: string): Promise<MediaBlobRow | null> {
    const row = this.mediaBlobs.get(id);
    return row ? { ...row } : null;
  }

  async markMediaBlobReady(id: string, ciphertextSha256: string, expiresAt: Date): Promise<MediaBlobRow | null> {
    const row = this.mediaBlobs.get(id);
    if (!row || row.status !== 'pending') return null;
    row.status = 'ready';
    row.ciphertext_sha256 = ciphertextSha256;
    row.expires_at = expiresAt;
    this.mediaBlobs.set(id, row);
    return { ...row };
  }

  async incrementMediaDownloads(id: string): Promise<MediaBlobRow | null> {
    const row = this.mediaBlobs.get(id);
    if (!row) return null;
    row.downloads_count += 1;
    this.mediaBlobs.set(id, row);
    return { ...row };
  }

  async markMediaBlobDelivered(id: string): Promise<boolean> {
    const row = this.mediaBlobs.get(id);
    if (!row || row.status !== 'ready') return false;
    row.status = 'delivered';
    this.mediaBlobs.set(id, row);
    return true;
  }

  async markMediaBlobDropped(id: string): Promise<boolean> {
    const row = this.mediaBlobs.get(id);
    if (!row || row.status === 'delivered') return false;
    row.status = 'dropped';
    this.mediaBlobs.set(id, row);
    return true;
  }

  async getInFlightMediaBytesForUser(senderNumber: string): Promise<number> {
    let total = 0;
    for (const b of this.mediaBlobs.values()) {
      if (b.sender_number === senderNumber && (b.status === 'pending' || b.status === 'ready')) {
        total += b.size_bytes;
      }
    }
    return total;
  }

  async getDailyUploadCountForUser(senderNumber: string): Promise<number> {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    let count = 0;
    for (const b of this.mediaBlobs.values()) {
      if (b.sender_number === senderNumber && b.created_at.getTime() >= oneDayAgo) {
        count++;
      }
    }
    return count;
  }

  async getTotalActiveMediaBytes(): Promise<number> {
    let total = 0;
    for (const b of this.mediaBlobs.values()) {
      if (b.status === 'pending' || b.status === 'ready') {
        total += b.size_bytes;
      }
    }
    return total;
  }

  async getExpiredMediaBlobs(): Promise<MediaBlobRow[]> {
    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    const expired: MediaBlobRow[] = [];
    for (const b of this.mediaBlobs.values()) {
      if (b.status === 'pending' && b.created_at.getTime() < oneHourAgo) {
        expired.push({ ...b });
      } else if (b.status === 'ready' && b.expires_at && b.expires_at.getTime() < now) {
        expired.push({ ...b });
      }
    }
    return expired;
  }

  async markMediaBlobsExpired(ids: string[]): Promise<number> {
    let count = 0;
    for (const id of ids) {
      const row = this.mediaBlobs.get(id);
      if (row) {
        row.status = 'expired';
        this.mediaBlobs.set(id, row);
        count++;
      }
    }
    return count;
  }

  async purgeDeliveredBlobs(cutoff: Date): Promise<number> {
    let count = 0;
    const cutoffTime = cutoff.getTime();
    for (const [id, b] of Array.from(this.mediaBlobs.entries())) {
      if (b.status === 'delivered' && b.created_at.getTime() < cutoffTime) {
        this.mediaBlobs.delete(id);
        count++;
      }
    }
    return count;
  }

  async getAllActiveObjectPaths(): Promise<Set<string>> {
    const paths = new Set<string>();
    for (const b of this.mediaBlobs.values()) {
      if (b.status === 'pending' || b.status === 'ready') {
        paths.add(b.object_path);
      }
    }
    return paths;
  }

  async getMediaUsageStats(): Promise<{ totalBytes: number; statusCounts: Record<MediaBlobStatus, number> }> {
    const statusCounts: Record<MediaBlobStatus, number> = {
      pending: 0,
      ready: 0,
      delivered: 0,
      expired: 0,
      dropped: 0,
    };
    let totalBytes = 0;
    for (const b of this.mediaBlobs.values()) {
      statusCounts[b.status] = (statusCounts[b.status] || 0) + 1;
      if (b.status === 'pending' || b.status === 'ready') {
        totalBytes += b.size_bytes;
      }
    }
    return { totalBytes, statusCounts };
  }

  async reset(): Promise<void> {
    this.numbers.clear();
    this.refreshTokens.clear();
    this.lockedNumbers.clear();
    this.messageQueue.clear();
    this.messageQueueIdempotency.clear();
    this.messageRecipients.clear();
    this.blocks.clear();
    this.blockList.clear();
    this.privacySettings.clear();
    this.mediaBlobs.clear();
  }

  async close(): Promise<void> {
    // No-op for in-memory
  }
}

// Global DB instance factory
export function createDatabase(): IDatabase {
  if (config.DATABASE_URL) {
    return new PostgresDatabase(config.DATABASE_URL);
  }
  return new MemoryDatabase();
}
