import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import WebSocket from 'ws';
import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { AuthService } from '../src/services/auth.service.js';
import { QueueService } from '../src/services/queue.service.js';
import { BlockService } from '../src/services/block.service.js';
import { CleanupService } from '../src/services/cleanup.service.js';
import { ConnectionManager } from '../src/ws/connection-manager.js';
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

// Helper to wait for the next message from a WebSocket client
function waitForMessage(ws: WebSocket, timeoutMs = 5000): Promise<any> {
  return getOrCreateQueue(ws).nextMessage(timeoutMs);
}

// Helper to wait for socket close event
function waitForClose(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => {
    ws.once('close', (code, reason) => {
      resolve({ code, reason: reason.toString('utf8') });
    });
  });
}

// Helper to connect and optionally authenticate a WebSocket client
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

describe('Voxora Messaging Backend', () => {
  let app: FastifyInstance;
  let db: MemoryDatabase;
  let authService: AuthService;
  let queueService: QueueService;
  let blockService: BlockService;
  let cleanupService: CleanupService;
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
    cleanupService = new CleanupService(queueService);
    connManager = new ConnectionManager();

    // Register test users in DB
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
      enableRateLimit: false,
      startCleanupJob: false,
    });

    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    serverUrl = address.replace('http://', 'ws://') + '/v1/ws';
  });

  afterEach(async () => {
    for (const ws of activeSockets) {
      try {
        ws.close();
      } catch {
        // Ignore
      }
    }
    activeSockets.length = 0;
    connManager.closeAll();
    await app.close();
  });

  // -----------------------------------------------------------
  // 1. Authentication Timeout
  // -----------------------------------------------------------
  it('closes connection if not authenticated within 5 seconds', async () => {
    // Temporarily reduce auth timeout for fast test execution
    const originalTimeout = config.WS_AUTH_TIMEOUT_MS;
    (config as any).WS_AUTH_TIMEOUT_MS = 250;

    try {
      const { ws } = await connectClient(serverUrl);
      activeSockets.push(ws);

      const closePromise = waitForClose(ws);
      const { code, reason } = await closePromise;

      expect(code).toBe(4001);
      expect(reason).toBe('Authentication timeout');
    } finally {
      (config as any).WS_AUTH_TIMEOUT_MS = originalTimeout;
    }
  });

  // -----------------------------------------------------------
  // 2. Bad Token Rejection
  // -----------------------------------------------------------
  it('rejects invalid or forged access tokens', async () => {
    const { ws } = await connectClient(serverUrl);
    activeSockets.push(ws);

    ws.send(JSON.stringify({ type: 'connection.authenticate', accessToken: 'forged.invalid.token' }));

    const { code, reason } = await waitForClose(ws);
    expect(code).toBe(4001);
    expect(reason).toBe('Invalid or expired token');
  });

  // -----------------------------------------------------------
  // 3. Send Online: Instant delivery to online recipient
  // -----------------------------------------------------------
  it('routes messages in real time between online users and acknowledges to sender', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    expect(clientA.authenticatedPayload).toEqual({ type: 'connection.authenticated' });
    expect(clientB.authenticatedPayload).toEqual({ type: 'connection.authenticated' });

    const messageId = crypto.randomUUID();
    const ciphertext = 'opaque_e2ee_ciphertext_payload_123';

    // Prepare promise for B receiving the message
    const bReceivePromise = waitForMessage(clientB.ws);

    // A sends message to B
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext,
      })
    );

    // A receives message.accepted immediately
    const aAccepted = await waitForMessage(clientA.ws);
    expect(aAccepted).toEqual({
      type: 'message.accepted',
      messageId,
    });

    // B receives message.received immediately
    const bReceived = await bReceivePromise;
    expect(bReceived).toMatchObject({
      type: 'message.received',
      messageId,
      from: USER_A,
      ciphertext,
    });
    expect(bReceived.createdAt).toBeDefined();

    // Verify it was enqueued in offline queue pending ack
    const pending = await queueService.fetchPending(USER_B);
    expect(pending.length).toBe(1);
    expect(pending[0].message_id).toBe(messageId);
  });

  // -----------------------------------------------------------
  // 4. Send Offline then Reconnect and Sync
  // -----------------------------------------------------------
  it('enqueues messages sent to offline recipients and delivers upon connect/sync', async () => {
    // Only A is connected; B is offline
    const clientA = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA.ws);

    const messageId1 = crypto.randomUUID();
    const messageId2 = crypto.randomUUID();

    // A sends 2 messages to offline user B
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId: messageId1,
        to: USER_B,
        ciphertext: 'offline_msg_1',
      })
    );
    await waitForMessage(clientA.ws);

    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId: messageId2,
        to: USER_B,
        ciphertext: 'offline_msg_2',
      })
    );
    await waitForMessage(clientA.ws);

    // Now B comes online and connects
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientB.ws);

    expect(clientB.authenticatedPayload).toEqual({ type: 'connection.authenticated' });

    // B immediately receives pending queue items batch
    const queueMsg = await waitForMessage(clientB.ws);
    expect(queueMsg.type).toBe('queue.items');
    expect(queueMsg.items.length).toBe(2);
    expect(queueMsg.items[0].messageId).toBe(messageId1);
    expect(queueMsg.items[0].ciphertext).toBe('offline_msg_1');
    expect(queueMsg.items[1].messageId).toBe(messageId2);
    expect(queueMsg.items[1].ciphertext).toBe('offline_msg_2');
  });

  // -----------------------------------------------------------
  // 5. Acknowledge Deletes Rows
  // -----------------------------------------------------------
  it('deletes acknowledged rows from the queue', async () => {
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientB.ws);

    // Enqueue 2 items directly
    const msgId1 = crypto.randomUUID();
    const msgId2 = crypto.randomUUID();
    await queueService.enqueue({
      messageId: msgId1,
      kind: 'message',
      senderNumber: USER_A,
      recipientNumber: USER_B,
      ciphertext: 'msg_1',
    });
    await queueService.enqueue({
      messageId: msgId2,
      kind: 'message',
      senderNumber: USER_A,
      recipientNumber: USER_B,
      ciphertext: 'msg_2',
    });

    const beforeAck = await queueService.fetchPending(USER_B);
    expect(beforeAck.length).toBe(2);

    // B acknowledges msgId1
    clientB.ws.send(
      JSON.stringify({
        type: 'queue.acknowledge',
        ids: [msgId1],
      })
    );

    // Give server tick to delete
    await new Promise((res) => setTimeout(res, 50));

    // Request queue sync
    clientB.ws.send(JSON.stringify({ type: 'queue.sync' }));
    const syncResult = await waitForMessage(clientB.ws);

    expect(syncResult.type).toBe('queue.items');
    expect(syncResult.items.length).toBe(1);
    expect(syncResult.items[0].messageId).toBe(msgId2);
  });

  // -----------------------------------------------------------
  // 6. Duplicate messageId Ignored (Idempotency)
  // -----------------------------------------------------------
  it('deduplicates messages with the same messageId and sender idempotently', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA.ws);

    const messageId = crypto.randomUUID();

    // First send
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: 'idempotent_test',
      })
    );
    const reply1 = await waitForMessage(clientA.ws);
    expect(reply1).toEqual({ type: 'message.accepted', messageId });

    // Second send with same messageId
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: 'idempotent_test',
      })
    );
    const reply2 = await waitForMessage(clientA.ws);
    expect(reply2).toEqual({ type: 'message.accepted', messageId });

    // Queue must only contain 1 copy
    const pending = await queueService.fetchPending(USER_B);
    expect(pending.length).toBe(1);
  });

  // -----------------------------------------------------------
  // 7. Oversized Payload Rejected (> 64 KB)
  // -----------------------------------------------------------
  it('rejects ciphertext exceeding max size (64 KB)', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA.ws);

    const messageId = crypto.randomUUID();
    // 70 KB payload
    const oversizedCiphertext = 'A'.repeat(70 * 1024);

    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: oversizedCiphertext,
      })
    );

    const reply = await waitForMessage(clientA.ws);
    expect(reply.type).toBe('message.failed');
    expect(reply.messageId).toBe(messageId);
    expect(reply.reason).toContain('exceeds max allowed size');
  });

  // -----------------------------------------------------------
  // 8. Block Silently Drops (No Leak of Block Status)
  // -----------------------------------------------------------
  it('silently drops messages between blocked users while still returning message.accepted', async () => {
    // User B blocks User A
    await blockService.block(USER_B, USER_A);

    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const messageId = crypto.randomUUID();

    // A sends message to B
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: 'blocked_message',
      })
    );

    // A receives message.accepted (does NOT leak that A is blocked)
    const replyA = await waitForMessage(clientA.ws);
    expect(replyA).toEqual({ type: 'message.accepted', messageId });

    // Give time to ensure B never receives anything
    await new Promise((res) => setTimeout(res, 100));

    // B should have received NO message
    const pending = await queueService.fetchPending(USER_B);
    expect(pending.length).toBe(0);
  });

  // -----------------------------------------------------------
  // 9. Receipts Route Correctly (delivered and read)
  // -----------------------------------------------------------
  it('routes delivered and read receipts back to the original sender', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const messageId = crypto.randomUUID();

    // A sends to B
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: 'test_receipts',
      })
    );
    await waitForMessage(clientA.ws); // accepted
    await waitForMessage(clientB.ws); // received

    // B sends delivered receipt
    const aDeliveredPromise = waitForMessage(clientA.ws);
    clientB.ws.send(
      JSON.stringify({
        type: 'message.delivered',
        messageId,
        from: USER_A,
      })
    );
    const aDelivered = await aDeliveredPromise;
    expect(aDelivered).toEqual({
      type: 'message.delivered',
      messageId,
      by: USER_B,
    });

    // B sends read receipt
    const aReadPromise = waitForMessage(clientA.ws);
    clientB.ws.send(
      JSON.stringify({
        type: 'message.read',
        messageId,
        from: USER_A,
      })
    );
    const aRead = await aReadPromise;
    expect(aRead).toEqual({
      type: 'message.read',
      messageId,
      by: USER_B,
    });
  });

  // -----------------------------------------------------------
  // 10. Receipts for Offline Sender
  // -----------------------------------------------------------
  it('enqueues receipts when original sender is offline and delivers on reconnect', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientB = await connectClient(serverUrl, tokenB);
    activeSockets.push(clientA.ws, clientB.ws);

    const messageId = crypto.randomUUID();

    // A sends to B
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: 'hello',
      })
    );
    await waitForMessage(clientA.ws);
    await waitForMessage(clientB.ws);

    // A disconnects
    clientA.ws.close();
    await new Promise((res) => setTimeout(res, 50));

    // B sends delivered receipt while A is offline
    clientB.ws.send(
      JSON.stringify({
        type: 'message.delivered',
        messageId,
        from: USER_A,
      })
    );
    await new Promise((res) => setTimeout(res, 50));

    // Verify receipt was enqueued for A
    const pendingForA = await queueService.fetchPending(USER_A);
    expect(pendingForA.length).toBe(1);
    expect(pendingForA[0].kind).toBe('receipt');

    // A reconnects and syncs
    const clientA2 = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA2.ws);

    clientA2.ws.send(JSON.stringify({ type: 'queue.sync' }));
    const syncMsg = await waitForMessage(clientA2.ws);

    expect(syncMsg.type).toBe('queue.items');
    expect(syncMsg.items.length).toBe(1);
    expect(syncMsg.items[0].kind).toBe('receipt');
    expect(syncMsg.items[0].messageId).toBe(messageId);
  });

  // -----------------------------------------------------------
  // 11. Fake Receipt from Non-Recipient Rejected
  // -----------------------------------------------------------
  it('rejects fake receipts sent by a non-recipient', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    const clientC = await connectClient(serverUrl, tokenC); // User C (third party)
    activeSockets.push(clientA.ws, clientC.ws);

    const messageId = crypto.randomUUID();

    // A sends message to B (not C)
    clientA.ws.send(
      JSON.stringify({
        type: 'message.send',
        messageId,
        to: USER_B,
        ciphertext: 'secret_message',
      })
    );
    await waitForMessage(clientA.ws);

    // C tries to forge a delivered receipt for messageId
    clientC.ws.send(
      JSON.stringify({
        type: 'message.delivered',
        messageId,
        from: USER_A,
      })
    );

    const cReply = await waitForMessage(clientC.ws);
    expect(cReply.type).toBe('message.failed');
    expect(cReply.messageId).toBe(messageId);
    expect(cReply.reason).toContain('Unauthorized receipt');
  });

  // -----------------------------------------------------------
  // 12. Expiry Cleanup (Hard-expire after 7 days)
  // -----------------------------------------------------------
  it('purges messages that exceed the 7-day expiration interval', async () => {
    const freshId = crypto.randomUUID();
    const expiredId = crypto.randomUUID();

    // Fresh message (expires in 7 days)
    await queueService.enqueue({
      messageId: freshId,
      kind: 'message',
      senderNumber: USER_A,
      recipientNumber: USER_B,
      ciphertext: 'fresh',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    // Expired message (expired 1 second ago)
    await queueService.enqueue({
      messageId: expiredId,
      kind: 'message',
      senderNumber: USER_A,
      recipientNumber: USER_B,
      ciphertext: 'expired',
      expiresAt: new Date(Date.now() - 1000),
    });

    // Run expiration cleanup pass
    const purged = await cleanupService.runOnce();
    expect(purged).toBe(1);

    const pending = await queueService.fetchPending(USER_B);
    expect(pending.length).toBe(1);
    expect(pending[0].message_id).toBe(freshId);
  });

  // -----------------------------------------------------------
  // 13. Rate Limiting per Connection
  // -----------------------------------------------------------
  it('closes connections that exceed the message rate limit (30 msgs / 10s)', async () => {
    const clientA = await connectClient(serverUrl, tokenA);
    activeSockets.push(clientA.ws);

    const closePromise = waitForClose(clientA.ws);

    // Send 35 messages rapidly
    for (let i = 0; i < 35; i++) {
      clientA.ws.send(
        JSON.stringify({
          type: 'message.send',
          messageId: crypto.randomUUID(),
          to: USER_B,
          ciphertext: `flood_${i}`,
        })
      );
    }

    const { code, reason } = await closePromise;
    expect(code).toBe(1008);
    expect(reason).toBe('Rate limit exceeded');
  });

  // -----------------------------------------------------------
  // 14. Block REST Endpoints (PUT, GET, DELETE)
  // -----------------------------------------------------------
  it('manages blocks via REST endpoints (/v1/blocks)', async () => {
    // 1. User A blocks User B
    const blockRes = await app.inject({
      method: 'PUT',
      url: `/v1/blocks/${encodeURIComponent(USER_B)}`,
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(blockRes.statusCode).toBe(200);
    expect(blockRes.json()).toEqual({ success: true, blocked: USER_B });

    // 2. User A gets their block list
    const getRes = await app.inject({
      method: 'GET',
      url: '/v1/blocks',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().blocks).toContain(USER_B);

    // 3. User A unblocks User B
    const unblockRes = await app.inject({
      method: 'DELETE',
      url: `/v1/blocks/${encodeURIComponent(USER_B)}`,
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(unblockRes.statusCode).toBe(200);
    expect(unblockRes.json()).toEqual({ success: true, unblocked: USER_B });

    // 4. Verify unblocked
    const getRes2 = await app.inject({
      method: 'GET',
      url: '/v1/blocks',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(getRes2.json().blocks).not.toContain(USER_B);
  });
});
