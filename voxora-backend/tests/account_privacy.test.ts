import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { AuthService } from '../src/services/auth.service.js';
import { NumberService } from '../src/services/number.service.js';
import { FastifyInstance } from 'fastify';

describe('Account & Privacy Endpoints', () => {
  let app: FastifyInstance;
  let db: MemoryDatabase;
  let authService: AuthService;
  let numberService: NumberService;

  const testNumber = '+91 8400 123456';
  const testSecret = 'SuperSecretDeviceKey12345678901234567890';
  let accessToken: string;
  let refreshToken: string;

  beforeEach(async () => {
    db = new MemoryDatabase();
    authService = new AuthService(db);
    numberService = new NumberService(db, authService);

    app = buildApp({
      db,
      authService,
      numberService,
      enableRateLimit: false,
      startCleanupJob: false,
    });
    await app.ready();

    // 1. Reserve number
    const reserveResult = await numberService.reserve(testNumber);
    // 2. Register number
    const regResult = await numberService.register(testNumber, testSecret, reserveResult.reservationToken);
    accessToken = regResult.accessToken;
    refreshToken = regResult.refreshToken;
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /v1/accounts/me', () => {
    it('returns 401 when not authenticated', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/accounts/me',
      });
      expect(res.statusCode).toBe(401);
    });

    it('returns registration details for authenticated user', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/accounts/me',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });

      expect(res.statusCode).toBe(200);
      const data = JSON.parse(res.payload);
      expect(data.number).toBe(testNumber);
      expect(data.registeredAt).toBeDefined();
      expect(new Date(data.registeredAt).getTime()).not.toBeNaN();
      expect(data.discoverable).toBe(true);
    });
  });

  describe('Privacy & Discoverability (GET & PUT /v1/privacy)', () => {
    it('toggles number discoverability and enforces on GET /v1/numbers/:number', async () => {
      // 1. Initially discoverable
      const lookup1 = await app.inject({
        method: 'GET',
        url: `/v1/numbers/${encodeURIComponent(testNumber)}`,
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });
      expect(lookup1.statusCode).toBe(200);
      expect(JSON.parse(lookup1.payload)).toEqual({ exists: true });

      // 2. Set discoverability to false
      const putRes = await app.inject({
        method: 'PUT',
        url: '/v1/privacy',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
        payload: {
          discoverable: false,
        },
      });
      expect(putRes.statusCode).toBe(200);
      expect(JSON.parse(putRes.payload)).toMatchObject({ discoverable: false });

      // 3. Verify GET /v1/privacy returns false
      const getRes = await app.inject({
        method: 'GET',
        url: '/v1/privacy',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });
      expect(getRes.statusCode).toBe(200);
      expect(JSON.parse(getRes.payload)).toMatchObject({ discoverable: false });

      // 4. Verification: Lookup now returns exists: false (hidden from discovery)
      const lookup2 = await app.inject({
        method: 'GET',
        url: `/v1/numbers/${encodeURIComponent(testNumber)}`,
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });
      expect(lookup2.statusCode).toBe(200);
      expect(JSON.parse(lookup2.payload)).toEqual({ exists: false });

      // 5. Re-enable discoverability
      await app.inject({
        method: 'PUT',
        url: '/v1/privacy',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
        payload: {
          discoverable: true,
        },
      });

      const lookup3 = await app.inject({
        method: 'GET',
        url: `/v1/numbers/${encodeURIComponent(testNumber)}`,
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });
      expect(lookup3.statusCode).toBe(200);
      expect(JSON.parse(lookup3.payload)).toEqual({ exists: true });
    });
  });

  describe('POST /v1/auth/logout', () => {
    it('revokes refresh token and clears FCM push token', async () => {
      // Set FCM token first
      await db.updateFcmToken(testNumber, 'test-fcm-token');
      const numBefore = await db.getNumber(testNumber);
      expect(numBefore?.fcm_token).toBe('test-fcm-token');

      // Logout with token
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/logout',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
        payload: {
          refreshToken,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({ ok: true });

      // Check FCM token cleared
      const numAfter = await db.getNumber(testNumber);
      expect(numAfter?.fcm_token).toBeNull();

      // Check refresh token can no longer be rotated
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: {
          refreshToken,
        },
      });
      expect(refreshRes.statusCode).toBe(401);
    });
  });

  describe('DELETE /v1/accounts/me (Account Deletion & Number Retirement)', () => {
    it('retires number in one transaction, wipes tokens and queue, and prevents re-registration', async () => {
      // Queue a message first
      await db.enqueueMessage({
        message_id: 'msg-del-1',
        kind: 'message',
        sender_number: testNumber,
        recipient_number: '+91 8400 126789',
        ciphertext: 'cipher123',
        ciphertext_hash: 'hash123',
      });

      // Call DELETE /v1/accounts/me
      const delRes = await app.inject({
        method: 'DELETE',
        url: '/v1/accounts/me',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });

      expect(delRes.statusCode).toBe(200);
      expect(JSON.parse(delRes.payload).ok).toBe(true);

      // Verify number status is retired in DB
      const numRow = await db.getNumber(testNumber);
      expect(numRow?.status).toBe('retired');
      expect(numRow?.secret_hash).toBeNull();
      expect(numRow?.fcm_token).toBeNull();

      // Verify number is no longer discoverable
      const lookup = await app.inject({
        method: 'GET',
        url: `/v1/numbers/${encodeURIComponent(testNumber)}`,
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });
      expect(lookup.statusCode).toBe(200);
      expect(JSON.parse(lookup.payload)).toEqual({ exists: false });

      // Verify refresh tokens are gone
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: {
          refreshToken,
        },
      });
      expect(refreshRes.statusCode).toBe(401);

      // Verify message queue is wiped
      const pending = await db.fetchPendingMessages('+91 8400 126789');
      expect(pending.some((m) => m.sender_number === testNumber)).toBe(false);

      // Critical requirement: Verify old number CANNOT register again
      await expect(numberService.register(testNumber, testSecret)).rejects.toThrow();

      // Verify old number cannot be returned by available numbers pool
      const available = await db.reserveAvailableNumbers(10, 10);
      expect(available.some((n) => n.number === testNumber)).toBe(false);
    });
  });
});
