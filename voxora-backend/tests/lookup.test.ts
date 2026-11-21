import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { FastifyInstance } from 'fastify';

describe('Number Lookup Endpoint (GET /v1/numbers/:number)', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;
  let rateLimitedApp: FastifyInstance;
  let accessToken: string;
  const registeredNumber = '+91 8400 123456';
  const unregisteredNumber = '+91 8400 999999';
  const validSecret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0';

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: false });
    await app.ready();

    // Reserve and register a test number to have an authenticated user and an existing registered number
    const reserveRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: registeredNumber },
    });
    const reserveBody = JSON.parse(reserveRes.payload);

    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: registeredNumber,
        password: 'ValidPassword123!',
        displayName: 'Registered User',
        reservationToken: reserveBody.reservationToken,
      },
    });

    const regBody = JSON.parse(regRes.payload);
    accessToken = regBody.accessToken;
  });

  it('unauthenticated rejected: returns 401 when Authorization header is missing', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(registeredNumber)}`,
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.payload);
    expect(body.error).toBe('Unauthorized');
  });

  it('invalid format: returns 400 when number parameter is too short or malformed', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/numbers/12', // length < 5
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.payload);
    expect(body.error).toBe('Bad Request');
  });

  it('exists: returns { exists: true } for an existing registered number without leaking fields', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(registeredNumber)}`,
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.exists).toBe(true);
    expect(body.profile).toBeDefined();
    expect(body.profile.displayName).toBe('Registered User');
    // Must NOT leak secret_hash, password_hash, fcm_token, or last_seen
    expect(body.secret_hash).toBeUndefined();
    expect(body.password_hash).toBeUndefined();
    expect(body.fcm_token).toBeUndefined();
    expect(body.last_seen).toBeUndefined();
  });

  it('not found: returns { exists: false } for an unregistered number', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v1/numbers/${encodeURIComponent(unregisteredNumber)}`,
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body).toEqual({ exists: false });
  });

  it('rate limit hit: returns 429 when max requests per window is exceeded', async () => {
    // Build an app with rate limiting enabled and lower threshold for fast testing
    rateLimitedApp = buildApp({ db, enableRateLimit: true });
    await rateLimitedApp.ready();

    let lastStatusCode = 200;
    // Route limit is max 30 per minute
    for (let i = 0; i < 35; i++) {
      const res = await rateLimitedApp.inject({
        method: 'GET',
        url: `/v1/numbers/${encodeURIComponent(registeredNumber)}`,
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });
      lastStatusCode = res.statusCode;
      if (lastStatusCode === 429) break;
    }

    expect(lastStatusCode).toBe(429);
  });
});
