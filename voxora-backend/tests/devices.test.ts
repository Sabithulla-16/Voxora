import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { FastifyInstance } from 'fastify';

describe('Device Endpoints', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  const validSecret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0';
  const testFcmToken = 'fcm_mock_token_abcdef1234567890_test_device_key';

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: false });
    await app.ready();
  });

  async function registerAndGetToken(): Promise<{ number: string; accessToken: string }> {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/numbers/available?count=1',
    });
    const data = JSON.parse(res.payload);
    const number = data.numbers[0];
    const reservationToken = data.items[0].reservationToken;

    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        secret: validSecret,
        reservationToken,
      },
    });

    const { accessToken } = JSON.parse(regRes.payload);
    return { number, accessToken };
  }

  it('unauthenticated rejection: rejects request when Authorization header is missing', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/v1/devices/push-token',
      payload: {
        fcmToken: testFcmToken,
      },
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.payload);
    expect(body.error).toBe('Unauthorized');
  });

  it('unauthenticated rejection: rejects request with invalid Bearer token', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/v1/devices/push-token',
      headers: {
        authorization: 'Bearer invalid.token.payload',
      },
      payload: {
        fcmToken: testFcmToken,
      },
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.payload);
    expect(body.error).toBe('Unauthorized');
  });

  it('push-token update: authenticated user successfully updates FCM push token', async () => {
    const { number, accessToken } = await registerAndGetToken();

    const updateRes = await app.inject({
      method: 'PUT',
      url: '/v1/devices/push-token',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
      payload: {
        fcmToken: testFcmToken,
      },
    });

    expect(updateRes.statusCode).toBe(200);
    const body = JSON.parse(updateRes.payload);
    expect(body.success).toBe(true);

    // Verify token was updated in database
    const userRecord = await db.getNumber(number);
    expect(userRecord?.fcm_token).toBe(testFcmToken);
  });

  it('rejects invalid or empty fcmToken payload', async () => {
    const { accessToken } = await registerAndGetToken();

    const res = await app.inject({
      method: 'PUT',
      url: '/v1/devices/push-token',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
      payload: {
        fcmToken: '',
      },
    });

    expect(res.statusCode).toBe(400);
  });
});
