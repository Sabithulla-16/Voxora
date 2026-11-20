import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { CleanupService } from '../src/services/cleanup.service.js';
import { QueueService } from '../src/services/queue.service.js';
import { FastifyInstance } from 'fastify';

describe('Voxora On-Demand Number Reservation & Suggestion Endpoints', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: false });
    await app.ready();
  });

  it('suggest returns unique unreserved numbers', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/numbers/suggest?count=6',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.numbers).toHaveLength(6);
    expect(body.items).toHaveLength(6);

    // All 6 numbers must be unique
    const uniqueSet = new Set(body.numbers);
    expect(uniqueSet.size).toBe(6);

    // Verify in db that all 6 rows hold status 'reserved' with valid token hashes
    for (const item of body.items) {
      expect(typeof item.reservationToken).toBe('string');
      expect(item.reservationToken.length).toBeGreaterThan(16);

      const record = await db.getNumber(item.number);
      expect(record).not.toBeNull();
      expect(record?.status).toBe('reserved');
      expect(record?.reservation_token_hash).not.toBeNull();
      expect(new Date(record!.reserved_until!).getTime()).toBeGreaterThan(Date.now());
    }
  });

  it('concurrent reserves of the same number (exactly one wins)', async () => {
    const targetNumber = '+91 8400 555777';

    // 2 clients race to reserve the identical number
    const [res1, res2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/v1/numbers/reserve',
        payload: { number: targetNumber },
      }),
      app.inject({
        method: 'POST',
        url: '/v1/numbers/reserve',
        payload: { number: targetNumber },
      }),
    ]);

    const statuses = [res1.statusCode, res2.statusCode];
    // Exactly one must succeed (200), and exactly one must fail with conflict (409)
    expect(statuses).toContain(200);
    expect(statuses).toContain(409);

    const winningRes = res1.statusCode === 200 ? res1 : res2;
    const losingRes = res1.statusCode === 409 ? res1 : res2;

    const winBody = JSON.parse(winningRes.payload);
    expect(winBody.number).toBe(targetNumber);
    expect(typeof winBody.reservationToken).toBe('string');

    const loseBody = JSON.parse(losingRes.payload);
    expect(loseBody.code).toBe('NUMBER_UNAVAILABLE');
    expect(loseBody.message).toBe("That number isn't available");
  });

  it('taking over an expired reservation', async () => {
    const targetNumber = '+91 8400 333444';

    // 1. Initial reservation by user 1
    const res1 = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: targetNumber },
    });
    expect(res1.statusCode).toBe(200);

    // 2. Manually simulate expiration (timestamp in the past)
    db.expireReservationForTest(targetNumber, new Date(Date.now() - 5 * 60 * 1000));

    // 3. User 2 reserves the expired number - takeover must succeed!
    const res2 = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: targetNumber },
    });

    expect(res2.statusCode).toBe(200);
    const body2 = JSON.parse(res2.payload);
    expect(body2.number).toBe(targetNumber);
    expect(body2.reservationToken).not.toBeNull();

    // Verify DB has future expiration now
    const updated = await db.getNumber(targetNumber);
    expect(new Date(updated!.reserved_until!).getTime()).toBeGreaterThan(Date.now());
  });

  it('retired numbers stay blocked forever', async () => {
    const retiredNumber = '+91 8400 999111';

    // Seed retired number directly (representing deleted account)
    db.setNumberStatusForTest(retiredNumber, 'retired');

    // 1. Attempt to reserve retired number must fail with generic 409
    const reserveRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: retiredNumber },
    });

    expect(reserveRes.statusCode).toBe(409);
    const reserveBody = JSON.parse(reserveRes.payload);
    expect(reserveBody.code).toBe('NUMBER_UNAVAILABLE');
    expect(reserveBody.message).toBe("That number isn't available");

    // 2. Attempt to register retired number must also fail
    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: retiredNumber,
        secret: 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0',
        reservationToken: 'arbitrary_fake_token',
      },
    });

    expect(regRes.statusCode).toBe(409);
    const regBody = JSON.parse(regRes.payload);
    expect(regBody.code).toBe('NUMBER_UNAVAILABLE');
    expect(regBody.message).toBe("That number isn't available");
  });

  it('expired token fails registration', async () => {
    const targetNumber = '+91 8400 444888';

    // 1. Reserve number
    const reserveRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: targetNumber },
    });
    expect(reserveRes.statusCode).toBe(200);
    const { reservationToken } = JSON.parse(reserveRes.payload);

    // 2. Expire reservation in DB
    db.expireReservationForTest(targetNumber, new Date(Date.now() - 1000)); // Expired 1 second ago

    // 3. Attempt registration with expired reservation
    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        number: targetNumber,
        secret: 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0',
        reservationToken,
      },
    });

    expect(regRes.statusCode).toBe(400);
    const regBody = JSON.parse(regRes.payload);
    expect(regBody.code).toBe('RESERVATION_EXPIRED');
    expect(regBody.message).toContain('reservation has expired or is invalid');
  });

  it('invalid format rejected (too short, all identical digits, reserved prefix)', async () => {
    // 1. Too short (< 10 digits)
    const shortRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: '8400123' },
    });
    expect(shortRes.statusCode).toBe(400);
    expect(JSON.parse(shortRes.payload).code).toBe('INVALID_FORMAT');

    // 2. All identical digits (e.g. 7777777777)
    const identicalRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: '7777777777' },
    });
    expect(identicalRes.statusCode).toBe(400);
    expect(JSON.parse(identicalRes.payload).message).toContain('all identical digits');

    // 3. Reserved prefix (e.g. emergency 911 / 112 / 000)
    const emergencyRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: '9112345678' },
    });
    expect(emergencyRes.statusCode).toBe(400);
    expect(JSON.parse(emergencyRes.payload).message).toContain('reserved prefix');
  });

  it('active reservation cap per IP enforced', async () => {
    // The cap is 10 active reservations per IP
    const clientIp = '192.168.1.100';

    for (let i = 0; i < 10; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/numbers/reserve',
        remoteAddress: clientIp,
        payload: { number: `8400${100000 + i}` },
      });
      expect(res.statusCode).toBe(200);
    }

    // 11th active reservation from same IP must hit ACTIVE_RESERVATION_CAP_EXCEEDED
    const cappedRes = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      remoteAddress: clientIp,
      payload: { number: '8400999888' },
    });

    expect(cappedRes.statusCode).toBe(429);
    const body = JSON.parse(cappedRes.payload);
    expect(body.code).toBe('ACTIVE_RESERVATION_CAP_EXCEEDED');
  });

  it('cleanup job deletes expired reserved rows and leaves active reservations', async () => {
    const expiredNumber = '+91 8400 111112';
    const activeNumber = '+91 8400 222223';

    // 1. Reserve both numbers
    const res1 = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: expiredNumber },
    });
    const res2 = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: activeNumber },
    });
    expect(res1.statusCode).toBe(200);
    expect(res2.statusCode).toBe(200);

    // 2. Set expiredNumber to past timestamp
    db.expireReservationForTest(expiredNumber, new Date(Date.now() - 60000)); // 1 minute ago

    // 3. Run cleanup
    const queueService = new QueueService(db);
    const cleanup = new CleanupService(queueService, db);
    const deletedCount = await cleanup.cleanupReservations();

    expect(deletedCount).toBe(1);

    // 4. Verify expired number is purged from DB (returned to available namespace)
    const checkExpired = await db.getNumber(expiredNumber);
    expect(checkExpired).toBeNull();

    // Active reservation remains intact
    const checkActive = await db.getNumber(activeNumber);
    expect(checkActive).not.toBeNull();
    expect(checkActive?.status).toBe('reserved');
  });

  it('DELETE /v1/numbers/reservation releases reservation', async () => {
    const targetNumber = '+91 8400 666777';

    // 1. Reserve
    const res = await app.inject({
      method: 'POST',
      url: '/v1/numbers/reserve',
      payload: { number: targetNumber },
    });
    expect(res.statusCode).toBe(200);
    const { reservationToken } = JSON.parse(res.payload);

    // 2. Release
    const delRes = await app.inject({
      method: 'DELETE',
      url: '/v1/numbers/reservation',
      payload: {
        number: targetNumber,
        reservationToken,
      },
    });

    expect(delRes.statusCode).toBe(200);
    expect(JSON.parse(delRes.payload).ok).toBe(true);

    // 3. Row should no longer exist in DB (fully released to available namespace)
    const record = await db.getNumber(targetNumber);
    expect(record).toBeNull();
  });
});
