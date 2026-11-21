import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import WebSocket from 'ws';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { AuthService } from '../src/services/auth.service.js';
import { QueueService } from '../src/services/queue.service.js';
import { BlockService } from '../src/services/block.service.js';
import { FcmService } from '../src/services/fcm.service.js';
import { IFCMSender, SendWakeResult } from '../src/modules/notifications/fcmSender.js';
import { ConnectionManager } from '../src/ws/connection-manager.js';
import { CallService } from '../src/services/call.service.js';
import { TurnService } from '../src/services/turn.service.js';
import { config } from '../src/config.js';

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
      // ignore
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
    nextMessage(timeoutMs = 5000): Promise<any> {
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

function waitForMessage(ws: WebSocket, timeoutMs = 5000): Promise<any> {
  return getOrCreateQueue(ws).nextMessage(timeoutMs);
}

async function connectClient(
  serverUrl: string,
  accessToken?: string
): Promise<{ ws: WebSocket; authenticatedPayload?: any }> {
  const ws = new WebSocket(serverUrl);
  getOrCreateQueue(ws);

  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });

  if (accessToken) {
    ws.send(JSON.stringify({ type: 'connection.authenticate', accessToken }));
    const authReply = await waitForMessage(ws);
    return { ws, authenticatedPayload: authReply };
  }

  return { ws };
}

describe('Call Signaling & TURN Credentials Backend', () => {
  let app: FastifyInstance;
  let db: MemoryDatabase;
  let authService: AuthService;
  let queueService: QueueService;
  let blockService: BlockService;
  let fcmSenderMock: IFCMSender;
  let fcmService: FcmService;
  let connManager: ConnectionManager;
  let callService: CallService;
  let turnService: TurnService;
  let serverUrl: string;
  let mockFetch: any;
  const activeSockets: WebSocket[] = [];

  const USER_A = '+91 8400 111111';
  const USER_B = '+91 8400 222222';
  const USER_C = '+91 8400 333333';

  let tokenA: string;
  let tokenB: string;
  let tokenC: string;

  beforeEach(async () => {
    db = new MemoryDatabase();
    authService = new AuthService(db);
    queueService = new QueueService(db);
    blockService = new BlockService(db);

    // Mock FCM sender
    fcmSenderMock = {
      sendWake: vi.fn().mockResolvedValue({ success: true } as SendWakeResult),
    };
    fcmService = new FcmService(db, fcmSenderMock);

    connManager = new ConnectionManager();
    callService = new CallService(db, queueService, blockService, fcmService, connManager);

    // Mock Fetch for Cloudflare TURN
    mockFetch = vi.fn().mockImplementation(async (url: string, init?: any) => {
      if (url.includes('generate-ice-servers')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            iceServers: [
              { urls: ['stun:stun.cloudflare.com:3478'] },
              {
                urls: [
                  'turn:turn.cloudflare.com:3478?transport=udp',
                  'turn:turn.cloudflare.com:3478?transport=tcp',
                  'turns:turn.cloudflare.com:5349?transport=tcp',
                ],
                username: 'mock_turn_user_123',
                credential: 'mock_turn_credential_secret_456',
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    turnService = new TurnService(mockFetch);

    // Register test accounts
    await db.registerNumber(USER_A, 'hash_a');
    await db.registerNumber(USER_B, 'hash_b');
    await db.registerNumber(USER_C, 'hash_c');

    tokenA = authService.generateAccessToken(USER_A);
    tokenB = authService.generateAccessToken(USER_B);
    tokenC = authService.generateAccessToken(USER_C);

    app = buildApp({
      db,
      authService,
      queueService,
      blockService,
      connectionManager: connManager,
      fcmService,
      callService,
      turnService,
      enableRateLimit: false,
      startCleanupJob: false,
    });

    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as any).port;
    serverUrl = `ws://127.0.0.1:${port}/v1/ws`;
  });

  afterEach(async () => {
    for (const ws of activeSockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    }
    activeSockets.length = 0;
    connManager.closeAll();
    callService.closeAll('failed');
    await app.close();
  });

  it('1. invite online: caller receives call.ringing, callee receives call.incoming', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-1';
    clientA.ws.send(
      JSON.stringify({
        type: 'call.invite',
        callId,
        to: USER_B,
        kind: 'voice',
      })
    );

    // Callee receives call.incoming
    const incoming = await waitForMessage(clientB.ws);
    expect(incoming).toMatchObject({
      type: 'call.incoming',
      callId,
      from: USER_A,
      kind: 'voice',
    });
    expect(incoming.createdAt).toBeDefined();

    // Caller receives call.ringing
    const ringing = await waitForMessage(clientA.ws);
    expect(ringing).toEqual({
      type: 'call.ringing',
      callId,
    });
  });

  it('2. invite offline with a push sent: caller gets call.ringing, callee gets call.incoming on connect', async () => {
    // Callee is offline, has FCM token
    await db.updateFcmToken(USER_B, 'fcm_token_b');

    const clientA = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA.ws);

    const callId = 'call-uuid-2';
    clientA.ws.send(
      JSON.stringify({
        type: 'call.invite',
        callId,
        to: USER_B,
        kind: 'video',
      })
    );

    // Caller gets ringing because push was sent successfully
    const ringing = await waitForMessage(clientA.ws);
    expect(ringing).toEqual({
      type: 'call.ringing',
      callId,
    });

    // FCM sender verified
    expect(fcmSenderMock.sendWake).toHaveBeenCalledWith('fcm_token_b', 'incoming_call', {
      callId,
    });

    // When callee connects within ring window, they receive call.incoming
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientB.ws);

    const incoming = await waitForMessage(clientB.ws);
    expect(incoming).toMatchObject({
      type: 'call.incoming',
      callId,
      from: USER_A,
      kind: 'video',
    });
  });

  it('3. accept: both participants receive call.accepted', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-3';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws); // incoming
    await waitForMessage(clientA.ws); // ringing

    // Callee accepts
    clientB.ws.send(JSON.stringify({ type: 'call.accept', callId }));

    const acceptedA = await waitForMessage(clientA.ws);
    const acceptedB = await waitForMessage(clientB.ws);

    expect(acceptedA).toEqual({ type: 'call.accepted', callId });
    expect(acceptedB).toEqual({ type: 'call.accepted', callId });
  });

  it('4. decline: both participants receive call.declined', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-4';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws); // incoming
    await waitForMessage(clientA.ws); // ringing

    // Callee declines
    clientB.ws.send(JSON.stringify({ type: 'call.decline', callId }));

    const declinedA = await waitForMessage(clientA.ws);
    const declinedB = await waitForMessage(clientB.ws);

    expect(declinedA).toEqual({ type: 'call.declined', callId, reason: 'declined' });
    expect(declinedB).toEqual({ type: 'call.declined', callId, reason: 'declined' });
  });

  it('5. cancel: caller cancels while ringing, both receive call.cancelled', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-5';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws); // incoming
    await waitForMessage(clientA.ws); // ringing

    // Caller cancels
    clientA.ws.send(JSON.stringify({ type: 'call.cancel', callId }));

    const cancelledA = await waitForMessage(clientA.ws);
    const cancelledB = await waitForMessage(clientB.ws);

    expect(cancelledA).toEqual({ type: 'call.cancelled', callId, reason: 'cancelled' });
    expect(cancelledB).toEqual({ type: 'call.cancelled', callId, reason: 'cancelled' });
  });

  it('6. timeout -> missed: after ring timeout, ends with reason missed', async () => {
    // Temporarily set ring timeout to 50ms for testing
    const origTimeout = config.CALL_RING_TIMEOUT_MS;
    (config as any).CALL_RING_TIMEOUT_MS = 50;

    try {
      const clientA = await connectClient(serverUrl, tokenA);
      const clientB = await connectClient(serverUrl, tokenB);
      activeSockets.push(clientA.ws, clientB.ws);

      const callId = 'call-uuid-6';
      clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
      await waitForMessage(clientB.ws); // incoming
      await waitForMessage(clientA.ws); // ringing

      // Wait for timeout
      const endedA = await waitForMessage(clientA.ws, 1000);
      const endedB = await waitForMessage(clientB.ws, 1000);

      expect(endedA).toEqual({ type: 'call.ended', callId, reason: 'missed' });
      expect(endedB).toEqual({ type: 'call.ended', callId, reason: 'missed' });
    } finally {
      (config as any).CALL_RING_TIMEOUT_MS = origTimeout;
    }
  });

  it('7. busy: callee in call, second caller gets busy and callee is not disturbed', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    const clientC = await connectClient(serverUrl, tokenC);
    activeSockets.push(clientA.ws, clientB.ws, clientC.ws);

    // Call 1: A calls B and B accepts
    const call1 = 'call-uuid-7a';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId: call1, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws); // incoming
    await waitForMessage(clientA.ws); // ringing
    clientB.ws.send(JSON.stringify({ type: 'call.accept', callId: call1 }));
    await waitForMessage(clientA.ws); // accepted
    await waitForMessage(clientB.ws); // accepted

    // Call 2: C calls B while B is busy
    const call2 = 'call-uuid-7b';
    clientC.ws.send(JSON.stringify({ type: 'call.invite', callId: call2, to: USER_B, kind: 'voice' }));

    // C gets busy
    const replyC = await waitForMessage(clientC.ws);
    expect(replyC).toEqual({ type: 'call.ended', callId: call2, reason: 'busy' });

    // Callee B gets a missed call event queued in message_queue
    const pendingForB = await queueService.fetchPending(USER_B);
    const busyEvent = pendingForB.find((item) => item.message_id === call2);
    expect(busyEvent).toBeDefined();
    expect(busyEvent?.kind).toBe('call_event');
    const parsed = JSON.parse(busyEvent!.ciphertext);
    expect(parsed).toMatchObject({
      callId: call2,
      from: USER_C,
      outcome: 'busy',
    });
  });

  it('8. presence privacy on busy: hides busy if caller cannot see presence, returning missed', async () => {
    // User B hides online presence
    await db.updatePrivacySettings(USER_B, {
      last_seen_visibility: 'nobody',
      online_visibility: 'same_as_last_seen',
    });

    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    const clientC = await connectClient(serverUrl, tokenC);
    activeSockets.push(clientA.ws, clientB.ws, clientC.ws);

    // A and B in call
    const call1 = 'call-uuid-8a';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId: call1, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws);
    await waitForMessage(clientA.ws);
    clientB.ws.send(JSON.stringify({ type: 'call.accept', callId: call1 }));
    await waitForMessage(clientA.ws);
    await waitForMessage(clientB.ws);

    // C calls B
    const call2 = 'call-uuid-8b';
    clientC.ws.send(JSON.stringify({ type: 'call.invite', callId: call2, to: USER_B, kind: 'voice' }));

    // C receives reason: 'missed' instead of leaking 'busy'
    const replyC = await waitForMessage(clientC.ws);
    expect(replyC).toEqual({ type: 'call.ended', callId: call2, reason: 'missed' });
  });

  it('9. blocked silent: blocked caller gets ringing then missed, callee never notified', async () => {
    const origTimeout = config.CALL_RING_TIMEOUT_MS;
    (config as any).CALL_RING_TIMEOUT_MS = 50;

    try {
      // B blocks A
      await blockService.block(USER_B, USER_A);

      const clientA = await connectClient(serverUrl, tokenA);
      const clientB = await connectClient(serverUrl, tokenB);
      activeSockets.push(clientA.ws, clientB.ws);

      const callId = 'call-uuid-9';
      clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));

      // Caller A receives ringing
      const ringing = await waitForMessage(clientA.ws);
      expect(ringing).toEqual({ type: 'call.ringing', callId });

      // After timeout, caller A receives missed
      const ended = await waitForMessage(clientA.ws, 1000);
      expect(ended).toEqual({ type: 'call.ended', callId, reason: 'missed' });

      // Callee B received no messages
      // Verify no queue items or pushes for B
      const pendingForB = await queueService.fetchPending(USER_B);
      expect(pendingForB.length).toBe(0);
      expect(fcmSenderMock.sendWake).not.toHaveBeenCalled();
    } finally {
      (config as any).CALL_RING_TIMEOUT_MS = origTimeout;
    }
  });

  it('10. duplicate invite rejected on callId', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-10';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws); // incoming
    await waitForMessage(clientA.ws); // ringing

    // Second invite with same callId
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    const failed = await waitForMessage(clientA.ws);
    expect(failed).toEqual({
      type: 'call.failed',
      callId,
      reason: 'duplicate_call_id',
    });
  });

  it('11. only participants can signal', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    const clientC = await connectClient(serverUrl, tokenC);
    activeSockets.push(clientA.ws, clientB.ws, clientC.ws);

    const callId = 'call-uuid-11';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws);
    await waitForMessage(clientA.ws);
    clientB.ws.send(JSON.stringify({ type: 'call.accept', callId }));
    await waitForMessage(clientA.ws);
    await waitForMessage(clientB.ws);

    // Non-participant C tries to signal
    clientC.ws.send(
      JSON.stringify({
        type: 'call.signal',
        callId,
        signalType: 'offer',
        payload: { sdp: 'fake_sdp' },
      })
    );

    const failedC = await waitForMessage(clientC.ws);
    expect(failedC).toEqual({
      type: 'call.failed',
      callId,
      reason: 'forbidden',
    });

    // Participant A signals -> B receives it
    clientA.ws.send(
      JSON.stringify({
        type: 'call.signal',
        callId,
        signalType: 'offer',
        payload: { sdp: 'valid_sdp' },
      })
    );

    const signalB = await waitForMessage(clientB.ws);
    expect(signalB).toMatchObject({
      type: 'call.signal',
      callId,
      from: USER_A,
      signalType: 'offer',
      payload: { sdp: 'valid_sdp' },
    });
  });

  it('12. oversized signal rejected (> 16 KB)', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-12';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws);
    await waitForMessage(clientA.ws);
    clientB.ws.send(JSON.stringify({ type: 'call.accept', callId }));
    await waitForMessage(clientA.ws);
    await waitForMessage(clientB.ws);

    // Create 17 KB payload
    const oversizedStr = 'X'.repeat(17 * 1024);
    clientA.ws.send(
      JSON.stringify({
        type: 'call.signal',
        callId,
        signalType: 'offer',
        payload: { data: oversizedStr },
      })
    );

    const failedA = await waitForMessage(clientA.ws);
    expect(failedA).toEqual({
      type: 'call.failed',
      callId,
      reason: 'signal_payload_too_large',
    });
  });

  it('13. rate limits: caller invite rate limit enforced (6/min)', async () => {
    await db.updateFcmToken(USER_B, 'token_b');
    await db.updateFcmToken(USER_C, 'token_c');

    const clientA = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA.ws);

    for (let i = 1; i <= 6; i++) {
      // Split invites between USER_B and USER_C so we don't trip the 3/min per-callee limit
      const target = i <= 3 ? USER_B : USER_C;
      clientA.ws.send(
        JSON.stringify({
          type: 'call.invite',
          callId: `rate-call-${i}`,
          to: target,
          kind: 'voice',
        })
      );
      await waitForMessage(clientA.ws); // ringing
      // Cancel so caller isn't blocked by caller_already_in_call
      clientA.ws.send(JSON.stringify({ type: 'call.cancel', callId: `rate-call-${i}` }));
      await waitForMessage(clientA.ws); // cancelled
    }

    // 7th invite exceeds caller rate limit
    clientA.ws.send(
      JSON.stringify({
        type: 'call.invite',
        callId: 'rate-call-7',
        to: USER_C,
        kind: 'voice',
      })
    );

    const failed = await waitForMessage(clientA.ws);
    expect(failed).toEqual({
      type: 'call.failed',
      callId: 'rate-call-7',
      reason: 'rate_limit_exceeded',
    });
  });

  it('14. answered elsewhere: callee with two sockets, answering one cancels other', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB1 = await connectClient(serverUrl, tokenB);
    const clientB2 = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB1.ws, clientB2.ws);

    const callId = 'call-uuid-14';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));

    // Both B1 and B2 receive incoming
    const inB1 = await waitForMessage(clientB1.ws);
    const inB2 = await waitForMessage(clientB2.ws);
    expect(inB1.type).toBe('call.incoming');
    expect(inB2.type).toBe('call.incoming');
    await waitForMessage(clientA.ws); // ringing

    // Socket B1 accepts
    clientB1.ws.send(JSON.stringify({ type: 'call.accept', callId }));

    const acceptedA = await waitForMessage(clientA.ws);
    const acceptedB1 = await waitForMessage(clientB1.ws);
    const cancelledB2 = await waitForMessage(clientB2.ws);

    expect(acceptedA).toEqual({ type: 'call.accepted', callId });
    expect(acceptedB1).toEqual({ type: 'call.accepted', callId });
    expect(cancelledB2).toEqual({
      type: 'call.cancelled',
      callId,
      reason: 'answered_elsewhere',
    });
  });

  it('15. stale-call cleanup: terminates call exceeding 4 hours', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-15';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws);
    await waitForMessage(clientA.ws);
    clientB.ws.send(JSON.stringify({ type: 'call.accept', callId }));
    await waitForMessage(clientA.ws);
    await waitForMessage(clientB.ws);

    // Manually age the call past 4 hours
    const call = callService.getCall(callId);
    expect(call).toBeDefined();
    call!.acceptedAt = new Date(Date.now() - 5 * 60 * 60 * 1000); // 5 hours ago

    // Trigger cleanup
    callService.cleanupStaleCalls();

    const endedA = await waitForMessage(clientA.ws);
    const endedB = await waitForMessage(clientB.ws);

    expect(endedA).toEqual({ type: 'call.ended', callId, reason: 'ended' });
    expect(endedB).toEqual({ type: 'call.ended', callId, reason: 'ended' });
  });

  it('16. restart cleanup: fail-safe closes all active calls with reason failed', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const callId = 'call-uuid-16';
    clientA.ws.send(JSON.stringify({ type: 'call.invite', callId, to: USER_B, kind: 'voice' }));
    await waitForMessage(clientB.ws);
    await waitForMessage(clientA.ws);

    // Server restart / closeAll
    callService.closeAll('failed');

    const endedA = await waitForMessage(clientA.ws);
    const endedB = await waitForMessage(clientB.ws);

    expect(endedA).toEqual({ type: 'call.ended', callId, reason: 'failed' });
    expect(endedB).toEqual({ type: 'call.ended', callId, reason: 'failed' });
    expect(callService.isUserInCall(USER_A)).toBe(false);
    expect(callService.isUserInCall(USER_B)).toBe(false);
  });

  it('17. ice-servers: auth required, rate limited, daily cap, cache and fallback', async () => {
    process.env.CF_TURN_KEY_ID = 'test_cf_key';
    process.env.CF_TURN_API_TOKEN = 'test_cf_token';

    // 1. Unauthenticated -> 401
    const unauthRes = await app.inject({
      method: 'GET',
      url: '/v1/calls/ice-servers',
    });
    expect(unauthRes.statusCode).toBe(401);

    // 2. Authenticated -> 200 with credentials from Cloudflare
    const authRes = await app.inject({
      method: 'GET',
      url: '/v1/calls/ice-servers',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(authRes.statusCode).toBe(200);
    const body = JSON.parse(authRes.body);
    expect(body.limitedConnectivity).toBe(false);
    expect(body.iceServers.length).toBeGreaterThan(0);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 3. Cached briefly (10 mins) -> second call does NOT call Cloudflare API again
    const authRes2 = await app.inject({
      method: 'GET',
      url: '/v1/calls/ice-servers',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(authRes2.statusCode).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1); // Cached!

    // 4. Fallback: when Cloudflare is unreachable
    turnService.resetCache();
    mockFetch.mockRejectedValueOnce(new Error('Network failure'));
    const fallbackRes = await app.inject({
      method: 'GET',
      url: '/v1/calls/ice-servers',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(fallbackRes.statusCode).toBe(200);
    const fallbackBody = JSON.parse(fallbackRes.body);
    expect(fallbackBody.limitedConnectivity).toBe(true);
    expect(fallbackBody.iceServers[0].urls).toContain('stun:stun.cloudflare.com:3478');

    // 5. Daily cap: exceeding cap returns 429
    const origCap = config.CALL_ICE_SERVERS_DAILY_CAP;
    (config as any).CALL_ICE_SERVERS_DAILY_CAP = 3;
    try {
      turnService.resetDailyCap(USER_C);
      for (let i = 0; i < 3; i++) {
        const res = await app.inject({
          method: 'GET',
          url: '/v1/calls/ice-servers',
          headers: { authorization: `Bearer ${tokenC}` },
        });
        expect(res.statusCode).toBe(200);
      }
      // 4th request exceeds daily cap
      const capRes = await app.inject({
        method: 'GET',
        url: '/v1/calls/ice-servers',
        headers: { authorization: `Bearer ${tokenC}` },
      });
      expect(capRes.statusCode).toBe(429);
      expect(JSON.parse(capRes.body).message).toMatch(/Daily ICE server credential request cap exceeded/i);
    } finally {
      (config as any).CALL_ICE_SERVERS_DAILY_CAP = origCap;
    }
  });

  it('18. missed-call call_event queued ONLY when callee was offline', async () => {
    const origTimeout = config.CALL_RING_TIMEOUT_MS;
    (config as any).CALL_RING_TIMEOUT_MS = 50;

    try {
      // Scenario A: Callee was ONLINE
      const clientA = await connectClient(serverUrl, tokenA);
      const clientB = await connectClient(serverUrl, tokenB);
      activeSockets.push(clientA.ws, clientB.ws);

      const callOnlineId = 'call-online-timeout';
      clientA.ws.send(JSON.stringify({ type: 'call.invite', callId: callOnlineId, to: USER_B, kind: 'voice' }));
      await waitForMessage(clientB.ws);
      await waitForMessage(clientA.ws);

      // Wait for timeout
      await waitForMessage(clientA.ws, 1000);
      await waitForMessage(clientB.ws, 1000);

      // Check DB queue for B: NO call_event should be queued because B was online!
      let queueB = await queueService.fetchPending(USER_B);
      expect(queueB.filter((item) => item.message_id === callOnlineId).length).toBe(0);

      // Scenario B: Callee was OFFLINE
      // Disconnect B
      clientB.ws.close();
      await db.updateFcmToken(USER_B, 'fcm_b');

      const callOfflineId = 'call-offline-timeout';
      clientA.ws.send(JSON.stringify({ type: 'call.invite', callId: callOfflineId, to: USER_B, kind: 'voice' }));
      await waitForMessage(clientA.ws); // ringing

      // Wait for timeout
      await waitForMessage(clientA.ws, 1000); // missed

      // Check DB queue for B: call_event MUST be queued with 24h expiry
      queueB = await queueService.fetchPending(USER_B);
      const offlineCallEvent = queueB.find((item) => item.message_id === callOfflineId);
      expect(offlineCallEvent).toBeDefined();
      expect(offlineCallEvent?.kind).toBe('call_event');

      const data = JSON.parse(offlineCallEvent!.ciphertext);
      expect(data).toMatchObject({
        callId: callOfflineId,
        from: USER_A,
        kind: 'voice',
        outcome: 'missed',
      });

      // Callee also received FCM missed_call wake
      expect(fcmSenderMock.sendWake).toHaveBeenCalledWith('fcm_b', 'missed_call', {
        callId: callOfflineId,
      });

      // Verify delivery via queue.sync when B reconnects
      const clientB2 = await connectClient(serverUrl, tokenB);
      activeSockets.push(clientB2.ws);
      clientB2.ws.send(JSON.stringify({ type: 'queue.sync' }));
      const syncMsg = await waitForMessage(clientB2.ws);
      expect(syncMsg.type).toBe('queue.items');
      const syncedEvent = syncMsg.items.find((it: any) => it.messageId === callOfflineId);
      expect(syncedEvent).toBeDefined();
      expect(syncedEvent.kind).toBe('call_event');
      expect(syncedEvent.callEvent).toMatchObject({
        callId: callOfflineId,
        from: USER_A,
        outcome: 'missed',
      });
    } finally {
      (config as any).CALL_RING_TIMEOUT_MS = origTimeout;
    }
  });
});
