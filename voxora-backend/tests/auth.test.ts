import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { lockoutService } from '../src/services/lockout.service.js';
import { connectionManager } from '../src/ws/connection-manager.js';
import { FastifyInstance } from 'fastify';

describe('Authentication & Password Endpoints', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  const validPassword = 'CorrectHorseBatteryStaple99!';
  const defaultDisplayName = 'Alice Smith';

  beforeEach(async () => {
    db = new MemoryDatabase();
    lockoutService.reset();
    app = buildApp({ db, enableRateLimit: false, startCleanupJob: false });
    await app.ready();
  });

  async function reserveTestNumber(input?: string): Promise<{ number: string; reservationToken: string }> {
    if (input) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/numbers/reserve',
        payload: { number: input },
      });
      const body = JSON.parse(res.payload);
      return {
        number: body.number,
        reservationToken: body.reservationToken,
      };
    }
    const res = await app.inject({
      method: 'GET',
      url: '/v1/numbers/suggest?count=1',
    });
    const body = JSON.parse(res.payload);
    return {
      number: body.numbers[0],
      reservationToken: body.items[0].reservationToken,
    };
  }

  // 1. REGISTER
  it('register: successfully registers a reserved number with Argon2id hash and profile', async () => {
    const { number, reservationToken } = await reserveTestNumber();

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        password: validPassword,
        reservationToken,
        displayName: 'Alice Wonderland',
        about: 'Available for messaging',
        avatar: { kind: 'initial', value: 'indigo' },
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.number).toBe(number);
    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.refreshToken).toBe('string');
    expect(body.profile).toBeDefined();
    expect(body.profile.displayName).toBe('Alice Wonderland');
    expect(body.profile.about).toBe('Available for messaging');
    expect(body.profile.avatar).toEqual({ kind: 'initial', value: 'indigo' });

    // Verify DB state
    const record = await db.getNumber(number);
    expect(record?.status).toBe('taken');
    expect(record?.password_hash).not.toBeNull();
    // Password must NOT be stored in plain text
    expect(record?.password_hash).not.toBe(validPassword);
    expect(record?.password_hash?.startsWith('$argon2id$')).toBe(true);
    expect(record?.display_name).toBe('Alice Wonderland');
  });

  // 2. WEAK PASSWORD REJECTED
  describe('Password policy validation', () => {
    it('rejects password shorter than 8 characters', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: 'short',
          reservationToken,
          displayName: defaultDisplayName,
        },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.message).toContain('at least 8 characters');
    });

    it('rejects common passwords from the bundled list', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: 'password123',
          reservationToken,
          displayName: defaultDisplayName,
        },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.message).toContain('too common');
    });

    it('rejects password equal to phone number or digits', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: number,
          reservationToken,
          displayName: defaultDisplayName,
        },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.message).toContain('cannot be equal to your phone number');
    });
  });

  // 3. PROFILE VALIDATION ON REGISTER
  describe('Profile validation on register', () => {
    it('rejects empty or whitespace-only display name', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken,
          displayName: '   ',
        },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects display name exceeding 40 characters', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken,
          displayName: 'A'.repeat(45),
        },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.message).toContain('cannot exceed 40 characters');
    });

    it('sanitizes control characters and bidi overrides in display name', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      // Embed bidi override \u202E and control char \u0007
      const rawName = 'Bidi\u202E\u0007Name';
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken,
          displayName: rawName,
        },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.profile.displayName).toBe('BidiName');
    });
  });

  // 4. LOGIN SUCCESS AND FAILURE
  describe('Login', () => {
    it('login success: returns tokens and profile', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken,
          displayName: 'Bob Dylan',
          about: 'Musician',
        },
      });

      const loginRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: {
          number,
          password: validPassword,
        },
      });

      expect(loginRes.statusCode).toBe(200);
      const body = JSON.parse(loginRes.payload);
      expect(body.number).toBe(number);
      expect(body.accessToken).toBeDefined();
      expect(body.refreshToken).toBeDefined();
      expect(body.profile).toBeDefined();
      expect(body.profile.displayName).toBe('Bob Dylan');
      expect(body.profile.about).toBe('Musician');
    });

    it('login failure: rejects invalid password with generic 401 error', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken,
          displayName: defaultDisplayName,
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: {
          number,
          password: 'IncorrectPassword999!',
        },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload);
      expect(body.message).toBe('Invalid number or password');
    });

    it('login failure: rejects unknown number with same generic 401 error', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: {
          number: '+91 8400 000001',
          password: validPassword,
        },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload);
      expect(body.message).toBe('Invalid number or password');
    });
  });

  // 5. LOCKOUT BEHAVIOR
  describe('Rate limits and Escalating Lockout', () => {
    it('escalating lockout: 5 failures locks out for 1 min, generic message without revealing existence', async () => {
      const targetNumber = '+91 8400 777111'; // Unregistered number!

      for (let i = 1; i <= 4; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/v1/auth/login',
          payload: { number: targetNumber, password: 'WrongPassword123!' },
        });
        expect(res.statusCode).toBe(401);
      }

      // 5th attempt fails -> triggers lockout
      const res5 = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number: targetNumber, password: 'WrongPassword123!' },
      });
      expect(res5.statusCode).toBe(401);

      // 6th attempt while locked -> 429 Too Many Requests
      const resLocked = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number: targetNumber, password: 'WrongPassword123!' },
      });
      expect(resLocked.statusCode).toBe(429);
      const body = JSON.parse(resLocked.payload);
      expect(body.code).toBe('ACCOUNT_LOCKED');
      expect(body.retryAfterSeconds).toBeGreaterThan(0);
      expect(body.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    it('successful login resets lockout', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: { number, password: validPassword, reservationToken, displayName: defaultDisplayName },
      });

      // 2 failed attempts
      await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: 'wrong' },
      });
      await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: 'wrong' },
      });

      // Successful login
      const okRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: validPassword },
      });
      expect(okRes.statusCode).toBe(200);

      // Check lockout status is completely reset
      expect(lockoutService.isLocked(number, '127.0.0.1').locked).toBe(false);
    });
  });

  // 6. OLD SESSION REVOKED AND SOCKET CLOSED ON NEW LOGIN
  describe('Session revocation on new login', () => {
    it('revokes previous refresh tokens on new login', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const regRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: { number, password: validPassword, reservationToken, displayName: defaultDisplayName },
      });
      const { refreshToken: device1RefreshToken } = JSON.parse(regRes.payload);

      // Device 2 logs in
      const loginRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: validPassword },
      });
      expect(loginRes.statusCode).toBe(200);

      // Device 1's refresh token must now be revoked and rejected
      const refreshAttempt = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refreshToken: device1RefreshToken },
      });
      expect(refreshAttempt.statusCode).toBe(401);
    });

    it('closes old device WebSocket with code 4003 on new login', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: { number, password: validPassword, reservationToken, displayName: defaultDisplayName },
      });

      // Simulate an active WebSocket for this user
      let closedCode: number | null = null;
      let closedReason: string | null = null;

      const mockSocket = {
        readyState: 1, // OPEN
        close: (code: number, reason: string) => {
          closedCode = code;
          closedReason = reason;
        },
      } as any;

      connectionManager.register(number, {
        socket: mockSocket,
        userNumber: number,
        isAlive: true,
        messageTimestamps: [],
        typingTimestamps: [],
        subscriptions: new Set(),
      });

      expect(connectionManager.isOnline(number)).toBe(true);

      // New login occurs
      await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: validPassword },
      });

      expect(closedCode).toBe(4003);
      expect(closedReason).toBe('Signed in on another device');
      expect(connectionManager.isOnline(number)).toBe(false);
    });
  });

  // 7. LOGOUT REMOVES PUSH TOKEN AND REVOKES SESSION
  describe('Logout', () => {
    it('POST /v1/auth/logout revokes session refresh token and removes FCM token in same call', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const regRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: { number, password: validPassword, reservationToken, displayName: defaultDisplayName },
      });
      const { accessToken, refreshToken } = JSON.parse(regRes.payload);

      // Set FCM token
      await app.inject({
        method: 'PUT',
        url: '/v1/devices/push-token',
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: { fcmToken: 'fcm_test_push_token_12345' },
      });

      let userRecord = await db.getNumber(number);
      expect(userRecord?.fcm_token).toBe('fcm_test_push_token_12345');

      // Logout
      const logoutRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/logout',
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: { refreshToken },
      });
      expect(logoutRes.statusCode).toBe(200);

      // Verify FCM token wiped
      userRecord = await db.getNumber(number);
      expect(userRecord?.fcm_token).toBeNull();

      // Verify refresh token revoked
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refreshToken },
      });
      expect(refreshRes.statusCode).toBe(401);
    });
  });

  // 8. PASSWORD CHANGE
  describe('Password Change (PUT /v1/auth/password)', () => {
    it('verifies current password, applies policy to new password, and revokes other sessions', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const regRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: { number, password: validPassword, reservationToken, displayName: defaultDisplayName },
      });
      const { accessToken, refreshToken: oldRefreshToken } = JSON.parse(regRes.payload);

      const newPassword = 'BrandNewStrongPassword2026!';

      // 1. Wrong current password fails
      const wrongCurrentRes = await app.inject({
        method: 'PUT',
        url: '/v1/auth/password',
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: {
          currentPassword: 'IncorrectPassword!',
          newPassword,
        },
      });
      expect(wrongCurrentRes.statusCode).toBe(401);

      // 2. Weak new password fails
      const weakNewRes = await app.inject({
        method: 'PUT',
        url: '/v1/auth/password',
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: {
          currentPassword: validPassword,
          newPassword: 'short',
        },
      });
      expect(weakNewRes.statusCode).toBe(400);

      // 3. Successful password change
      const successRes = await app.inject({
        method: 'PUT',
        url: '/v1/auth/password',
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: {
          currentPassword: validPassword,
          newPassword,
        },
      });
      expect(successRes.statusCode).toBe(200);

      // 4. Old refresh token is revoked
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refreshToken: oldRefreshToken },
      });
      expect(refreshRes.statusCode).toBe(401);

      // 5. Login with old password fails
      const oldLogin = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: validPassword },
      });
      expect(oldLogin.statusCode).toBe(401);

      // 6. Login with new password succeeds
      const newLogin = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: newPassword },
      });
      expect(newLogin.statusCode).toBe(200);
    });
  });

  // 9. DELETED NUMBER CANNOT LOG IN OR RE-REGISTER
  describe('Deleted Account', () => {
    it('deleted number cannot log in or re-register, and profile fields are wiped', async () => {
      const { number, reservationToken } = await reserveTestNumber();
      const regRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken,
          displayName: 'To Be Deleted',
          about: 'Goodbye world',
        },
      });
      const { accessToken } = JSON.parse(regRes.payload);

      // Delete account
      const delRes = await app.inject({
        method: 'DELETE',
        url: '/v1/accounts/me',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      expect(delRes.statusCode).toBe(200);

      // Status in DB is retired, profile wiped
      const record = await db.getNumber(number);
      expect(record?.status).toBe('retired');
      expect(record?.password_hash).toBeNull();
      expect(record?.display_name).toBeNull();

      // Cannot log in
      const loginRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { number, password: validPassword },
      });
      expect(loginRes.statusCode).toBe(401);

      // Cannot re-register
      const reRegRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: {
          number,
          password: validPassword,
          reservationToken: 'some_token',
          displayName: 'New Person',
        },
      });
      expect(reRegRes.statusCode).toBe(409);
      expect(JSON.parse(reRegRes.payload).code).toBe('NUMBER_UNAVAILABLE');
    });
  });
});
