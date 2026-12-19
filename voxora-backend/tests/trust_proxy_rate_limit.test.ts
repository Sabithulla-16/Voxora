import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { FastifyInstance } from 'fastify';

describe('Trust Proxy & Forwarded Client IP Rate Limiting', () => {
  let db: MemoryDatabase;
  let app: FastifyInstance;

  beforeEach(async () => {
    db = new MemoryDatabase();
    app = buildApp({ db, enableRateLimit: true, startCleanupJob: false });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('correctly keys the global rate limiter on the forwarded client IP', async () => {
    const clientA_IP = '203.0.113.195';
    const clientB_IP = '198.51.100.42';

    // Send requests from Client A until the global rate limit is exceeded.
    let clientAResponseCode = 200;
    for (let i = 0; i < 105; i++) {
      const res = await app.inject({
        method: 'GET',
        url: '/health',
        headers: {
          'x-forwarded-for': clientA_IP,
        },
      });
      clientAResponseCode = res.statusCode;
      if (clientAResponseCode === 429) {
        break;
      }
    }

    // Client A should be rate-limited (429)
    expect(clientAResponseCode).toBe(429);

    // 2. Client A continues to be blocked
    const blockedResA = await app.inject({
      method: 'GET',
      url: '/health',
      headers: {
        'x-forwarded-for': clientA_IP,
      },
    });
    expect(blockedResA.statusCode).toBe(429);

    // 3. Client B with a different X-Forwarded-For must NOT be blocked and should succeed (200)
    const resB = await app.inject({
      method: 'GET',
      url: '/health',
      headers: {
        'x-forwarded-for': clientB_IP,
      },
    });
    expect(resB.statusCode).toBe(200);
    expect(JSON.parse(resB.payload)).toEqual({ status: 'ok' });
  });

  it('GET /health returns cheap { status: "ok" } without database query', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body).toEqual({ status: 'ok' });
  });

  it('GET /health/deep validates database connectivity', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health/deep',
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.status).toBe('ok');
    expect(body.database).toBe('connected');
    expect(body.timestamp).toBeDefined();
  });
});
