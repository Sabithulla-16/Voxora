import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import WebSocket from 'ws';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { AuthService } from '../src/services/auth.service.js';
import { QueueService } from '../src/services/queue.service.js';
import { BlockService } from '../src/services/block.service.js';
import { ConnectionManager } from '../src/ws/connection-manager.js';
import { roundToMinute } from '../src/ws/handler.js';

function createMessageQueue(ws: WebSocket) {
  const queue: any[] = [];
  const waiters: { resolve: (val: any) => void; reject: (err: any) => void; timer: NodeJS.Timeout }[] = [];

  const onMessage = (data: WebSocket.RawData) => {
    try {
      const parsed = JSON.parse(data.toString('utf8'));
      if (waiters.length > 0) {
        const waiter = waiters.shift()!;
        clearTimeout(waiter.timer);
        waiter.resolve(parsed);
      } else {
        queue.push(parsed);
      }
    } catch {
      // ignore non-json
    }
  };

  const onClose = (code: number, reason: Buffer) => {
    while (waiters.length > 0) {
      const waiter = waiters.shift()!;
      clearTimeout(waiter.timer);
      waiter.reject(new Error(`WebSocket closed before message: ${code} ${reason.toString('utf8')}`));
    }
  };

  ws.on('message', onMessage);
  ws.on('close', onClose);

  return {
    nextMessage(timeoutMs = 4000): Promise<any> {
      if (queue.length > 0) {
        return Promise.resolve(queue.shift());
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.findIndex((w) => w.resolve === resolve);
          if (idx !== -1) waiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for message after ${timeoutMs}ms`));
        }, timeoutMs);
        waiters.push({ resolve, reject, timer });
      });
    },
    hasMessages(): boolean {
      return queue.length > 0;
    },
  };
}

const socketQueues = new WeakMap<WebSocket, ReturnType<typeof createMessageQueue>>();

function getOrCreateQueue(ws: WebSocket) {
  let q = socketQueues.get(ws);
  if (!q) {
    q = createMessageQueue(ws);
    socketQueues.set(ws, q);
  }
  return q;
}

function waitForMessage(ws: WebSocket, timeoutMs = 4000): Promise<any> {
  return getOrCreateQueue(ws).nextMessage(timeoutMs);
}

async function connectClient(serverUrl: string, accessToken?: string): Promise<{ ws: WebSocket }> {
  const ws = new WebSocket(serverUrl);
  getOrCreateQueue(ws);

  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });

  if (accessToken) {
    ws.send(JSON.stringify({ type: 'connection.authenticate', accessToken }));
    const authReply = await waitForMessage(ws);
    expect(authReply.type).toBe('connection.authenticated');
  }

  return { ws };
}

describe('Privacy, Typing Indicators & Online Presence', () => {
  let app: FastifyInstance;
  let db: MemoryDatabase;
  let authService: AuthService;
  let queueService: QueueService;
  let blockService: BlockService;
  let connManager: ConnectionManager;
  let serverUrl: string;
  const activeSockets: WebSocket[] = [];

  const USER_A = '+91 8400 123456';
  const USER_B = '+91 8400 126789';
  const USER_C = '+91 8400 134567';

  let tokenA: string;
  let tokenB: string;
  let tokenC: string;

  beforeEach(async () => {
    db = new MemoryDatabase();
    authService = new AuthService(db);
    queueService = new QueueService(db);
    blockService = new BlockService(db);
    connManager = new ConnectionManager();

    // Register test accounts
    await db.seedNumbers([USER_A, USER_B, USER_C]);

    tokenA = authService.generateAccessToken(USER_A);
    tokenB = authService.generateAccessToken(USER_B);
    tokenC = authService.generateAccessToken(USER_C);

    app = buildApp({
      authService,
      queueService,
      blockService,
      db,
      connectionManager: connManager,
    });

    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    const port = typeof address === 'object' && address ? address.port : 3000;
    serverUrl = `ws://127.0.0.1:${port}/v1/ws`;
  });

  afterEach(async () => {
    for (const ws of activeSockets) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    activeSockets.length = 0;
    connManager.closeAll();
    await app.close();
  });

  // --------------------------------------------------------------------------
  // REST Privacy Settings
  // --------------------------------------------------------------------------
  it('GET and PUT /v1/privacy manages all privacy columns', async () => {
    const getRes = await app.inject({
      method: 'GET',
      url: '/v1/privacy',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(getRes.statusCode).toBe(200);
    const initial = JSON.parse(getRes.payload);
    expect(initial).toEqual({
      discoverable: true,
      last_seen_visibility: 'everyone',
      online_visibility: 'everyone',
      typing_enabled: true,
      profile_visibility: 'everyone',
    });

    const putRes = await app.inject({
      method: 'PUT',
      url: '/v1/privacy',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        last_seen_visibility: 'nobody',
        online_visibility: 'same_as_last_seen',
        typing_enabled: false,
        discoverable: false,
        profile_visibility: 'nobody',
      },
    });
    expect(putRes.statusCode).toBe(200);
    const updated = JSON.parse(putRes.payload);
    expect(updated).toEqual({
      discoverable: false,
      last_seen_visibility: 'nobody',
      online_visibility: 'same_as_last_seen',
      typing_enabled: false,
      profile_visibility: 'nobody',
    });
  });

  // --------------------------------------------------------------------------
  // Typing Indicators
  // --------------------------------------------------------------------------
  it('relays typing.start and typing.stop when both parties have typing enabled', async () => {
    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsA, wsB);

    wsA.send(JSON.stringify({ type: 'typing.start', to: USER_B }));
    const msg1 = await waitForMessage(wsB);
    expect(msg1).toEqual({ type: 'typing.start', from: USER_A });

    wsA.send(JSON.stringify({ type: 'typing.stop', to: USER_B }));
    const msg2 = await waitForMessage(wsB);
    expect(msg2).toEqual({ type: 'typing.stop', from: USER_A });
  });

  it('silently drops typing when sender has typing_enabled = false', async () => {
    await db.updatePrivacySettings(USER_A, { typing_enabled: false });

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsA, wsB);

    wsA.send(JSON.stringify({ type: 'typing.start', to: USER_B }));

    // Send a message right after to confirm channel is active and typing was skipped
    wsA.send(JSON.stringify({
      type: 'message.send',
      messageId: 'test-m-1',
      to: USER_B,
      ciphertext: 'hello',
    }));

    const received = await waitForMessage(wsB);
    expect(received.type).toBe('message.received'); // Received message, typing was dropped!
  });

  it('silently drops typing when recipient has typing_enabled = false', async () => {
    await db.updatePrivacySettings(USER_B, { typing_enabled: false });

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsA, wsB);

    wsA.send(JSON.stringify({ type: 'typing.start', to: USER_B }));

    wsA.send(JSON.stringify({
      type: 'message.send',
      messageId: 'test-m-2',
      to: USER_B,
      ciphertext: 'hello2',
    }));

    const received = await waitForMessage(wsB);
    expect(received.type).toBe('message.received');
  });

  it('silently drops typing when blocked in either direction', async () => {
    await blockService.block(USER_B, USER_A); // B blocked A

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsA, wsB);

    wsA.send(JSON.stringify({ type: 'typing.start', to: USER_B }));

    // A should not crash and B should receive nothing
    await new Promise((r) => setTimeout(r, 100));
    expect(getOrCreateQueue(wsB).hasMessages()).toBe(false);
  });

  it('does not queue typing events when recipient is offline', async () => {
    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    wsA.send(JSON.stringify({ type: 'typing.start', to: USER_B }));
    await new Promise((r) => setTimeout(r, 100));

    // Now B connects
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsB);

    wsB.send(JSON.stringify({ type: 'queue.sync' }));
    const queueReply = await waitForMessage(wsB);
    expect(queueReply.type).toBe('queue.items');
    expect(queueReply.items.length).toBe(0);
  });

  it('rate limits typing events per connection without counting against message rate limit', async () => {
    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsA, wsB);

    // Send 18 typing events (cap is 15 in config)
    for (let i = 0; i < 18; i++) {
      wsA.send(JSON.stringify({ type: 'typing.start', to: USER_B }));
    }

    // Now send a standard message.send; it should still be accepted because typing events
    // did NOT consume the message rate limit!
    wsA.send(JSON.stringify({
      type: 'message.send',
      messageId: 'typing-rate-test',
      to: USER_B,
      ciphertext: 'valid payload',
    }));

    const ack = await waitForMessage(wsA);
    expect(ack.type).toBe('message.accepted');
    expect(ack.messageId).toBe('typing-rate-test');
  });

  // --------------------------------------------------------------------------
  // Presence & Last Seen
  // --------------------------------------------------------------------------
  it('returns presence.state with online: true when target is online and visible', async () => {
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsB);

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: USER_B }));
    const state = await waitForMessage(wsA);
    expect(state).toEqual({
      type: 'presence.state',
      number: USER_B,
      online: true,
    });
  });

  it('returns presence.state with online: false and lastSeen when target is offline and visible', async () => {
    const testDate = new Date('2026-11-19T10:30:15.000Z');
    await db.updateLastSeen(USER_B, testDate);

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: USER_B }));
    const state = await waitForMessage(wsA);
    expect(state).toEqual({
      type: 'presence.state',
      number: USER_B,
      online: false,
      lastSeen: roundToMinute(testDate),
    });
  });

  it('omits online and lastSeen when target hides presence via settings', async () => {
    await db.updatePrivacySettings(USER_B, {
      last_seen_visibility: 'nobody',
      online_visibility: 'same_as_last_seen',
    });

    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsB);

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: USER_B }));
    const state = await waitForMessage(wsA);
    // Shape is identical to "never seen" - no online, no lastSeen
    expect(state).toEqual({
      type: 'presence.state',
      number: USER_B,
    });
  });

  it('omits online and lastSeen when pairs are blocked in either direction', async () => {
    await blockService.block(USER_A, USER_B);

    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsB);

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: USER_B }));
    const state = await waitForMessage(wsA);
    expect(state).toEqual({
      type: 'presence.state',
      number: USER_B,
    });
  });

  it('enforces reciprocity: if subscriber hides last seen, subscriber cannot see target last seen', async () => {
    // Target has last seen visible to everyone
    await db.updatePrivacySettings(USER_B, { last_seen_visibility: 'everyone' });
    // Subscriber hides last seen
    await db.updatePrivacySettings(USER_A, { last_seen_visibility: 'nobody' });

    const testDate = new Date('2026-11-19T10:30:15.000Z');
    await db.updateLastSeen(USER_B, testDate);

    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: USER_B }));
    const state = await waitForMessage(wsA);
    // Subscriber cannot see target's last seen!
    expect(state.lastSeen).toBeUndefined();
    expect(state).toEqual({
      type: 'presence.state',
      number: USER_B,
    });
  });

  it('pushes presence.online and presence.offline to subscribers on connect/disconnect', async () => {
    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    // A subscribes to B while B is offline
    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: USER_B }));
    const initial = await waitForMessage(wsA);
    expect(initial.type).toBe('presence.state');

    // B connects
    const { ws: wsB } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsB);

    // A should receive presence.online
    const onlinePush = await waitForMessage(wsA);
    expect(onlinePush).toEqual({
      type: 'presence.online',
      number: USER_B,
    });

    // B disconnects
    wsB.close();
    const offlinePush = await waitForMessage(wsA);
    expect(offlinePush.type).toBe('presence.offline');
    expect(offlinePush.number).toBe(USER_B);
    expect(offlinePush.lastSeen).toBeDefined();
  });

  it('updates last_seen only when the LAST socket closes', async () => {
    // User B connects two sockets (e.g. phone and second session)
    const { ws: wsB1 } = await connectClient(serverUrl, tokenB);
    const { ws: wsB2 } = await connectClient(serverUrl, tokenB);
    activeSockets.push(wsB1, wsB2);

    const initialDate = new Date('2020-01-01T00:00:00.000Z');
    await db.updateLastSeen(USER_B, initialDate);

    // Close socket 1: User B is still online on socket 2!
    wsB1.close();
    await new Promise((r) => setTimeout(r, 100));

    expect(connManager.isOnline(USER_B)).toBe(true);
    const lastSeenAfterFirstClose = await db.getLastSeen(USER_B);
    // Should NOT have been updated to now
    expect(lastSeenAfterFirstClose?.toISOString()).toBe(initialDate.toISOString());

    // Close socket 2: now the LAST socket closes
    wsB2.close();
    await new Promise((r) => setTimeout(r, 100));

    expect(connManager.isOnline(USER_B)).toBe(false);
    const finalLastSeen = await db.getLastSeen(USER_B);
    expect(finalLastSeen?.getTime()).toBeGreaterThan(initialDate.getTime());
  });

  it('enforces presence subscription cap (20 max)', async () => {
    const { ws: wsA } = await connectClient(serverUrl, tokenA);
    activeSockets.push(wsA);

    // Subscribe to 20 numbers
    for (let i = 1; i <= 20; i++) {
      const num = `+91 8400 9000${i.toString().padStart(2, '0')}`;
      wsA.send(JSON.stringify({ type: 'presence.subscribe', number: num }));
      const res = await waitForMessage(wsA);
      expect(res.type).toBe('presence.state');
    }

    // 21st subscription should fail with MAX_SUBSCRIPTIONS_EXCEEDED
    wsA.send(JSON.stringify({ type: 'presence.subscribe', number: '+91 8400 900099' }));
    const err = await waitForMessage(wsA);
    expect(err).toEqual({
      type: 'presence.error',
      reason: 'MAX_SUBSCRIPTIONS_EXCEEDED',
    });
  });
});
