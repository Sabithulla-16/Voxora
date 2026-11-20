import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { FastifyInstance } from 'fastify';

describe('Authentication Endpoints', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  // 64-char hex secret (device-generated high-entropy secret)
  const validSecret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0';

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: false });
    await app.ready();
  });

  async function reserveTestNumber(): Promise<{ number: string; reservationToken: string }> {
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

  it('register: successfully registers a reserved number with Argon2id hash', async () => {
    const { number, reservationToken } = await reserveTestNumber();

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        secret: validSecret,
        reservationToken,
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.number).toBe(number);
    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.refreshToken).toBe('string');

    // Verify DB state
    const record = await db.getNumber(number);
    expect(record?.status).toBe('taken');
    expect(record?.secret_hash).not.toBeNull();
    // Secret must NOT be stored in plain text
    expect(record?.secret_hash).not.toBe(validSecret);
    expect(record?.secret_hash?.startsWith('$argon2id$')).toBe(true);
  });

  it('register fails without a valid token', async () => {
    const { number } = await reserveTestNumber();

    // 1. Missing reservationToken entirely
    const resNoToken = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        secret: validSecret,
      },
    });
    expect(resNoToken.statusCode).toBe(400);

    // 2. Invalid reservationToken (wrong token for this number)
    const resWrongToken = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        secret: validSecret,
        reservationToken: 'bad_token_0000000000000000000000000000000000000000000000000000000000000000',
      },
    });
    expect(resWrongToken.statusCode).toBe(400);
    const body = JSON.parse(resWrongToken.payload);
    expect(body.message).toContain('Invalid reservation token');
  });

  it('register fails with another users token', async () => {
    const userA = await reserveTestNumber();
    const userB = await reserveTestNumber();

    // Attempt to register User A's number using User B's token
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: userA.number,
        secret: validSecret,
        reservationToken: userB.reservationToken,
      },
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.payload);
    expect(body.message).toContain('Invalid reservation token');
  });

  it('duplicate number: rejects registration if the number is already taken', async () => {
    const { number, reservationToken } = await reserveTestNumber();

    // First registration
    const firstRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        secret: validSecret,
        reservationToken,
      },
    });
    expect(firstRes.statusCode).toBe(201);

    // Duplicate attempt with another secret and same or different token
    const duplicateRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number,
        secret: 'f0e9d8c7b6a594837261504938271605abcdefabcdefabcdefabcdefabcdef12',
        reservationToken,
      },
    });

    expect(duplicateRes.statusCode).toBe(409);
    const body = JSON.parse(duplicateRes.payload);
    expect(body.error).toBe('Conflict');
    expect(body.message).toBe("That number isn't available");
  });

  it('register: rejects registration if number reservation is expired or not reserved', async () => {
    // Unreserved number
    const unreservedNumber = '+91 8400 999999';

    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: unreservedNumber,
        secret: validSecret,
        reservationToken: 'some_dummy_token_hash_value_1234567890',
      },
    });

    expect(res.statusCode).toBe(409);
    const body = JSON.parse(res.payload);
    expect(body.message).toBe("That number isn't available");
  });

  it('login success: logs in with valid number and device secret', async () => {
    const { number, reservationToken } = await reserveTestNumber();
    await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { number, secret: validSecret, reservationToken },
    });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        number,
        secret: validSecret,
      },
    });

    expect(loginRes.statusCode).toBe(200);
    const body = JSON.parse(loginRes.payload);
    expect(body.number).toBe(number);
    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.refreshToken).toBe('string');
  });

  it('login failure: rejects invalid secret with generic 401 error', async () => {
    const { number, reservationToken } = await reserveTestNumber();
    await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { number, secret: validSecret, reservationToken },
    });

    const wrongSecret = '0000000000000000000000000000000000000000000000000000000000000000';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        number,
        secret: wrongSecret,
      },
    });

    expect(loginRes.statusCode).toBe(401);
    const body = JSON.parse(loginRes.payload);
    expect(body.message).toBe('Invalid number or secret');
  });

  it('login failure: rejects unknown number with same generic 401 error', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        number: '+19999999999',
        secret: validSecret,
      },
    });

    expect(loginRes.statusCode).toBe(401);
    const body = JSON.parse(loginRes.payload);
    expect(body.message).toBe('Invalid number or secret');
  });

  it('refresh rotation: rotates refresh token and grants new access token', async () => {
    const { number, reservationToken } = await reserveTestNumber();
    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { number, secret: validSecret, reservationToken },
    });
    const { refreshToken: firstRefreshToken } = JSON.parse(regRes.payload);

    // Call refresh
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: {
        refreshToken: firstRefreshToken,
      },
    });

    expect(refreshRes.statusCode).toBe(200);
    const refreshBody = JSON.parse(refreshRes.payload);
    expect(typeof refreshBody.accessToken).toBe('string');
    expect(typeof refreshBody.refreshToken).toBe('string');
    expect(refreshBody.refreshToken).not.toBe(firstRefreshToken);
  });

  it('refresh reuse detection: revokes entire token family when spent token is reused', async () => {
    const { number, reservationToken } = await reserveTestNumber();
    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { number, secret: validSecret, reservationToken },
    });
    const { refreshToken: token1 } = JSON.parse(regRes.payload);

    // 1. First rotation: token1 -> token2
    const rotateRes1 = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: token1 },
    });
    expect(rotateRes1.statusCode).toBe(200);
    const { refreshToken: token2 } = JSON.parse(rotateRes1.payload);

    // 2. REUSE: Malicious actor or network replay attempts to use token1 again
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: token1 },
    });

    // Must be rejected with 401
    expect(reuseRes.statusCode).toBe(401);
    const reuseBody = JSON.parse(reuseRes.payload);
    expect(reuseBody.message).toContain('revoked');

    // 3. Token family is revoked: token2 should now ALSO fail
    const subsequentRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: token2 },
    });
    expect(subsequentRes.statusCode).toBe(401);
  });
});
