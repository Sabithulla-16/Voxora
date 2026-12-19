import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { FastifyInstance } from 'fastify';

describe('Phone number registration', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: false, startCleanupJob: false });
    await app.ready();
  });

  it('registers the phone number supplied by the user without a reservation token', async () => {
    const enteredNumber = '9876543210';
    const canonicalNumber = '+91 9876 543210';
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: enteredNumber,
        password: 'StrongPassword123!',
        displayName: 'Test User',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.payload).number).toBe(canonicalNumber);
    expect((await db.getNumber(canonicalNumber))?.status).toBe('taken');
  });

  it('rejects duplicate registration at account creation without a separate availability check', async () => {
    const payload = {
      number: '+91 9876 543210',
      password: 'StrongPassword123!',
      displayName: 'Test User',
    };

    const first = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload,
    });
    const duplicate = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload,
    });

    expect(first.statusCode).toBe(201);
    expect(duplicate.statusCode).toBe(409);
    expect(JSON.parse(duplicate.payload)).toMatchObject({
      code: 'NUMBER_TAKEN',
      message: 'This phone number is already registered.',
    });
  });

  it('rejects malformed phone numbers during registration', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: '9112345678',
        password: 'StrongPassword123!',
        displayName: 'Test User',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).code).toBe('INVALID_PHONE_NUMBER');
  });

  it('removes the public number suggestion and reservation endpoints', async () => {
    const reserve = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: '+91 9876 543210' },
    });
    const release = await app.inject({
      method: 'DELETE',
      url: '/v1/numbers/reservation',
      payload: {
        number: '+91 9876 543210',
        reservationToken: 'not-used',
      },
    });

    expect(reserve.statusCode).toBe(404);
    expect(release.statusCode).toBe(404);
  });
});
