import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryDatabase } from '../src/db/index.js';
import { FcmService } from '../src/services/fcm.service.js';
import { IFCMSender, SendWakeResult, PushWakeKind } from '../src/modules/notifications/fcmSender.js';
import { AuthService } from '../src/services/auth.service.js';
import { QueueService } from '../src/services/queue.service.js';
import { BlockService } from '../src/services/block.service.js';
import { ConnectionManager } from '../src/ws/connection-manager.js';
import { WebSocketHandler } from '../src/ws/handler.js';
import { WebSocket } from 'ws';

class MockFCMSender implements IFCMSender {
  public calls: { token: string; kind?: PushWakeKind }[] = [];
  public nextResult: SendWakeResult = { success: true };

  async sendWake(token: string, kind?: PushWakeKind): Promise<SendWakeResult> {
    this.calls.push({ token, kind });
    return this.nextResult;
  }

  reset() {
    this.calls = [];
    this.nextResult = { success: true };
  }
}

import { EventEmitter } from 'events';

// Mock WebSocket
class MockWebSocket extends EventEmitter {
  public sentMessages: any[] = [];
  public readyState = WebSocket.OPEN;

  send(data: string) {
    this.sentMessages.push(JSON.parse(data));
  }

  close() {}
}

describe('Push Notifications Backend (FCM Wake-Up)', () => {
  let db: MemoryDatabase;
  let mockSender: MockFCMSender;
  let fcmService: FcmService;
  let authService: AuthService;
  let queueService: QueueService;
  let blockService: BlockService;
  let connManager: ConnectionManager;
  let wsHandler: WebSocketHandler;

  const ALICE = '+919999900001';
  const BOB = '+919999900002';
  const BOB_TOKEN = 'mock_fcm_token_bob_123';

  beforeEach(async () => {
    db = new MemoryDatabase();
    await db.seedNumbers([ALICE, BOB]);
    await db.registerNumber(ALICE, 'hash_alice');
    await db.registerNumber(BOB, 'hash_bob');
    await db.updateFcmToken(BOB, BOB_TOKEN);

    mockSender = new MockFCMSender();
    fcmService = new FcmService(db, mockSender);
    authService = new AuthService(db);
    queueService = new QueueService(db);
    blockService = new BlockService(db);
    connManager = new ConnectionManager();

    wsHandler = new WebSocketHandler(
      authService,
      queueService,
      blockService,
      fcmService,
      db,
      connManager
    );
  });

  it('1. push on offline enqueue: sends high-priority wake push without sender or message content', async () => {
    // Bob is offline (no active WS connection)
    expect(connManager.isOnline(BOB)).toBe(false);

    // Alice connects and sends a message to Bob
    const aliceSocket = new MockWebSocket();
    wsHandler.handleConnection(aliceSocket as any, {} as any);
    const token = authService.generateAccessToken(ALICE);

    // Authenticate Alice
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'connection.authenticate',
      accessToken: token,
    })));

    // Small tick for async handler
    await new Promise((r) => setTimeout(r, 20));

    // Alice sends message to Bob
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_offline_1',
      to: BOB,
      ciphertext: 'opaque_ciphertext_base64',
    })));

    await new Promise((r) => setTimeout(r, 20));

    // Check FCM calls
    expect(mockSender.calls.length).toBe(1);
    expect(mockSender.calls[0].token).toBe(BOB_TOKEN);
    expect(mockSender.calls[0].kind).toBe('new_message');

    // Message accepted for Alice
    const accepted = aliceSocket.sentMessages.find((m) => m.type === 'message.accepted');
    expect(accepted).toBeDefined();
    expect(accepted.messageId).toBe('msg_offline_1');
  });

  it('2. none when online: does not trigger push if recipient has active WebSocket', async () => {
    // Bob connects online
    const bobSocket = new MockWebSocket();
    wsHandler.handleConnection(bobSocket as any, {} as any);
    const bobToken = authService.generateAccessToken(BOB);
    bobSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'connection.authenticate',
      accessToken: bobToken,
    })));
    await new Promise((r) => setTimeout(r, 20));
    expect(connManager.isOnline(BOB)).toBe(true);

    // Alice connects and sends message to Bob
    const aliceSocket = new MockWebSocket();
    wsHandler.handleConnection(aliceSocket as any, {} as any);
    const aliceToken = authService.generateAccessToken(ALICE);
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'connection.authenticate',
      accessToken: aliceToken,
    })));
    await new Promise((r) => setTimeout(r, 20));

    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_online_1',
      to: BOB,
      ciphertext: 'ciphertext_online',
    })));
    await new Promise((r) => setTimeout(r, 20));

    // Bob receives directly over WebSocket
    const received = bobSocket.sentMessages.find((m) => m.type === 'message.received');
    expect(received).toBeDefined();
    expect(received.messageId).toBe('msg_online_1');

    // FCM sender must NOT be called
    expect(mockSender.calls.length).toBe(0);
  });

  it('3. throttling: at most one push per recipient per 30 seconds', async () => {
    // Alice sends 3 messages in rapid succession to offline Bob
    const aliceSocket = new MockWebSocket();
    wsHandler.handleConnection(aliceSocket as any, {} as any);
    const aliceToken = authService.generateAccessToken(ALICE);
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'connection.authenticate',
      accessToken: aliceToken,
    })));
    await new Promise((r) => setTimeout(r, 20));

    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_throttle_1',
      to: BOB,
      ciphertext: 'c1',
    })));

    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_throttle_2',
      to: BOB,
      ciphertext: 'c2',
    })));

    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_throttle_3',
      to: BOB,
      ciphertext: 'c3',
    })));

    await new Promise((r) => setTimeout(r, 50));

    // Only 1 push sent because messages 2 and 3 arrived within 30 seconds
    expect(mockSender.calls.length).toBe(1);

    // Fast-forward or reset throttle
    fcmService.resetThrottle(BOB);

    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_throttle_4',
      to: BOB,
      ciphertext: 'c4',
    })));

    await new Promise((r) => setTimeout(r, 50));

    // Now 2nd push goes through
    expect(mockSender.calls.length).toBe(2);
  });

  it('4. invalid token cleanup: cleans up token in database on unregistration error', async () => {
    // Configure mock sender to simulate unregistered token error
    mockSender.nextResult = {
      success: false,
      shouldDeleteToken: true,
      error: 'messaging/registration-token-not-registered',
    };

    const aliceSocket = new MockWebSocket();
    wsHandler.handleConnection(aliceSocket as any, {} as any);
    const aliceToken = authService.generateAccessToken(ALICE);
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'connection.authenticate',
      accessToken: aliceToken,
    })));
    await new Promise((r) => setTimeout(r, 20));

    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_invalid_token',
      to: BOB,
      ciphertext: 'c_test',
    })));

    await new Promise((r) => setTimeout(r, 50));

    // Check that Bob's FCM token was cleared in DB
    const bobRow = await db.getNumber(BOB);
    expect(bobRow?.fcm_token).toBeNull();
  });

  it('5. no push for blocked senders: dropped messages never trigger a push', async () => {
    // Bob blocks Alice
    await blockService.block(BOB, ALICE);
    expect(await blockService.isBlocked(ALICE, BOB)).toBe(true);

    const aliceSocket = new MockWebSocket();
    wsHandler.handleConnection(aliceSocket as any, {} as any);
    const aliceToken = authService.generateAccessToken(ALICE);
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'connection.authenticate',
      accessToken: aliceToken,
    })));
    await new Promise((r) => setTimeout(r, 20));

    // Alice sends message to Bob
    aliceSocket.emit('message', Buffer.from(JSON.stringify({
      type: 'message.send',
      messageId: 'msg_blocked',
      to: BOB,
      ciphertext: 'blocked_content',
    })));

    await new Promise((r) => setTimeout(r, 50));

    // Alice receives fake acceptance (so she doesn't know she is blocked)
    const accepted = aliceSocket.sentMessages.find((m) => m.type === 'message.accepted');
    expect(accepted).toBeDefined();

    // But NO FCM push is triggered
    expect(mockSender.calls.length).toBe(0);

    // And message is NOT in Bob's queue
    const pending = await queueService.fetchPending(BOB);
    expect(pending.length).toBe(0);
  });
});
