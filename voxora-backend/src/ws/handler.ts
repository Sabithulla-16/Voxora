import { WebSocket } from 'ws';
import { FastifyRequest } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { QueueService } from '../services/queue.service.js';
import { BlockService } from '../services/block.service.js';
import { IFcmService } from '../services/fcm.service.js';
import { IDatabase, MessageQueueRow } from '../db/index.js';
import { config } from '../config.js';
import { ConnectionManager, WebSocketContext } from './connection-manager.js';
import { CallService } from '../services/call.service.js';
import {
  ConnectionAuthenticateSchema,
  MessageSendSchema,
  MessageDeliveredSchema,
  MessageReadSchema,
  QueueAcknowledgeSchema,
  TypingStartSchema,
  TypingStopSchema,
  PresenceSubscribeSchema,
  PresenceUnsubscribeSchema,
  CallInviteSchema,
  CallAcceptSchema,
  CallDeclineSchema,
  CallCancelSchema,
  CallEndSchema,
  CallSignalSchema,
  CallStateSchema,
  QueueItemPayload,
} from '../protocol/index.js';

export function roundToMinute(date: Date): string {
  const rounded = new Date(Math.floor(date.getTime() / 60000) * 60000);
  return rounded.toISOString();
}

export async function canViewPresence(
  subscriberNumber: string,
  targetNumber: string,
  db: IDatabase
): Promise<{ canViewOnline: boolean; canViewLastSeen: boolean }> {
  // 1. Block check: Blocked users never see presence, typing, or last seen in either direction
  const isBlocked = await db.isBlockedBidirectional(subscriberNumber, targetNumber);
  if (isBlocked) {
    return { canViewOnline: false, canViewLastSeen: false };
  }

  // 2. Self check: A user can always view their own presence
  if (subscriberNumber === targetNumber) {
    return { canViewOnline: true, canViewLastSeen: true };
  }

  // 3. Fetch privacy settings
  const subSettings = await db.getPrivacySettings(subscriberNumber);
  const targetSettings = await db.getPrivacySettings(targetNumber);

  if (!subSettings || !targetSettings) {
    return { canViewOnline: false, canViewLastSeen: false };
  }

  // 4. Last seen visibility (reciprocal)
  // If target hides last seen (nobody), nobody sees it.
  // Reciprocity: If subscriber hides their own last seen (nobody), subscriber cannot see others' last seen either.
  const canViewLastSeen =
    targetSettings.last_seen_visibility === 'everyone' &&
    subSettings.last_seen_visibility === 'everyone';

  // 5. Online visibility (reciprocal)
  // Target hides online if online_visibility is 'same_as_last_seen' and last_seen_visibility is 'nobody'.
  const targetPermitsOnline =
    targetSettings.online_visibility === 'everyone' ||
    targetSettings.last_seen_visibility === 'everyone';

  // Reciprocity: Subscriber hides online if their own online_visibility is 'same_as_last_seen' and last_seen is 'nobody'.
  const subCanSeeOnline =
    subSettings.online_visibility === 'everyone' ||
    subSettings.last_seen_visibility === 'everyone';

  const canViewOnline = targetPermitsOnline && subCanSeeOnline;

  return { canViewOnline, canViewLastSeen };
}

function formatQueueItems(rows: MessageQueueRow[]): QueueItemPayload[] {
  return rows.map((r) => {
    let receiptType: 'read' | 'delivered' | undefined;
    let callEvent: any = undefined;
    if (r.kind === 'receipt') {
      try {
        const parsed = JSON.parse(r.ciphertext);
        receiptType = parsed.type === 'message.read' ? 'read' : 'delivered';
      } catch {
        receiptType = 'delivered';
      }
    } else if (r.kind === 'call_event') {
      try {
        callEvent = JSON.parse(r.ciphertext);
      } catch {
        // Leave undefined
      }
    }
    return {
      id: r.id,
      messageId: r.message_id,
      kind: r.kind,
      sender: r.sender_number,
      from: r.sender_number,
      recipient: r.recipient_number,
      ciphertext: r.ciphertext,
      receiptType,
      callEvent,
      createdAt: r.created_at.toISOString(),
    };
  });
}

export class WebSocketHandler {
  constructor(
    private authService: AuthService,
    private queueService: QueueService,
    private blockService: BlockService,
    private fcmService: IFcmService,
    private db: IDatabase,
    private connectionManager: ConnectionManager,
    private callService?: CallService
  ) {
    this.setupPresenceHooks();
  }

  private setupPresenceHooks(): void {
    // When a user's first socket connects
    this.connectionManager.onUserOnline = async (userNumber: string) => {
      this.callService?.onUserConnected(userNumber);

      const subscribers = this.connectionManager.getSubscribers(userNumber);
      if (subscribers.length === 0) return;

      for (const subCtx of subscribers) {
        try {
          const { canViewOnline } = await canViewPresence(subCtx.userNumber, userNumber, this.db);
          if (canViewOnline && subCtx.socket.readyState === WebSocket.OPEN) {
            subCtx.socket.send(
              JSON.stringify({
                type: 'presence.online',
                number: userNumber,
              })
            );
          }
        } catch {
          // Socket write or DB lookup failure
        }
      }
    };

    // When a user's last socket disconnects
    this.connectionManager.onUserOffline = async (userNumber: string) => {
      const now = new Date();
      // Update stored last_seen in DB only when the last socket closes
      await this.db.updateLastSeen(userNumber, now);

      const subscribers = this.connectionManager.getSubscribers(userNumber);
      if (subscribers.length === 0) return;

      const roundedLastSeen = roundToMinute(now);

      for (const subCtx of subscribers) {
        try {
          const { canViewOnline, canViewLastSeen } = await canViewPresence(
            subCtx.userNumber,
            userNumber,
            this.db
          );

          if (subCtx.socket.readyState === WebSocket.OPEN) {
            if (canViewLastSeen) {
              subCtx.socket.send(
                JSON.stringify({
                  type: 'presence.offline',
                  number: userNumber,
                  lastSeen: roundedLastSeen,
                })
              );
            } else if (canViewOnline) {
              subCtx.socket.send(
                JSON.stringify({
                  type: 'presence.offline',
                  number: userNumber,
                })
              );
            }
          }
        } catch {
          // Socket write or DB lookup failure
        }
      }
    };
  }

  /**
   * Handles an incoming WebSocket client connection.
   */
  handleConnection(socket: WebSocket, _request: FastifyRequest): void {
    let isAuthenticated = false;
    let userNumber = '';
    let ctx: WebSocketContext | null = null;

    // 1. Enforce 5-second authentication timeout
    const authTimer = setTimeout(() => {
      if (!isAuthenticated) {
        try {
          socket.close(4001, 'Authentication timeout');
        } catch {
          // Ignore
        }
      }
    }, config.WS_AUTH_TIMEOUT_MS);

    // Heartbeat pong listener
    socket.on('pong', () => {
      if (ctx) {
        ctx.isAlive = true;
      }
    });

    // 2. Incoming message processing
    socket.on('message', async (raw) => {
      let data: any;
      try {
        data = JSON.parse(raw.toString('utf8'));
      } catch {
        // Invalid JSON: send failed or ignore
        return;
      }

      if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
        return;
      }

      // Phase A: Unauthenticated State (Only connection.authenticate is permitted)
      if (!isAuthenticated) {
        if (data.type !== 'connection.authenticate') {
          socket.close(4001, 'Authentication required');
          return;
        }

        const parseResult = ConnectionAuthenticateSchema.safeParse(data);
        if (!parseResult.success) {
          socket.close(4001, 'Invalid authentication payload');
          return;
        }

        try {
          const payload = this.authService.verifyAccessToken(parseResult.data.accessToken);
          clearTimeout(authTimer);

          isAuthenticated = true;
          userNumber = payload.sub;

          ctx = {
            socket,
            userNumber,
            isAlive: true,
            messageTimestamps: [],
            typingTimestamps: [],
            subscriptions: new Set(),
          };

          // Setup token expiration timer so socket closes when token expires
          if (payload.exp) {
            const timeUntilExpiryMs = payload.exp * 1000 - Date.now();
            if (timeUntilExpiryMs > 0) {
              ctx.tokenExpTimeout = setTimeout(() => {
                socket.close(4001, 'Token expired');
              }, timeUntilExpiryMs);
              ctx.tokenExpTimeout.unref();
            }
          }

          // Reply authenticated confirmation first before registering hooks
          socket.send(JSON.stringify({ type: 'connection.authenticated' }));

          this.connectionManager.register(userNumber, ctx);
          console.log('[WS Handler] WebSocket authenticated successfully');

          // Deliver any pending incoming calls for this user
          this.callService?.onUserConnected(userNumber);

          // Automatically sync pending offline queue on connection
          const pending = await this.queueService.fetchPending(userNumber);
          if (pending.length > 0) {
            socket.send(
              JSON.stringify({
                type: 'queue.items',
                items: formatQueueItems(pending),
              })
            );
          }
        } catch {
          clearTimeout(authTimer);
          socket.close(4001, 'Invalid or expired token');
        }
        return;
      }

      // Phase B: Authenticated State
      if (!ctx) return;

      // -------------------------------------------------------------
      // Typing Indicators (Ephemeral, never stored, never queued)
      // Rate limited separately; does NOT count against message limit
      // -------------------------------------------------------------
      if (data.type === 'typing.start' || data.type === 'typing.stop') {
        const schema = data.type === 'typing.start' ? TypingStartSchema : TypingStopSchema;
        const parseResult = schema.safeParse(data);
        if (!parseResult.success) {
          return;
        }

        // Typing rate limit per connection
        if (!this.connectionManager.checkTypingRateLimit(ctx)) {
          return; // Silently drop
        }

        const { to } = parseResult.data;

        // Recipient must be online
        if (!this.connectionManager.isOnline(to)) {
          return; // Ephemeral: do not queue or store
        }

        // Must not be blocked in either direction
        const isBlocked = await this.blockService.isBlocked(userNumber, to);
        if (isBlocked) {
          return; // Silently drop
        }

        // Both sender and recipient must have typing_enabled === true
        const [senderSettings, recipientSettings] = await Promise.all([
          this.db.getPrivacySettings(userNumber),
          this.db.getPrivacySettings(to),
        ]);

        if (
          !senderSettings ||
          !recipientSettings ||
          !senderSettings.typing_enabled ||
          !recipientSettings.typing_enabled
        ) {
          return; // Silently drop
        }

        // Relay to recipient
        this.connectionManager.sendToNumber(to, {
          type: data.type,
          from: userNumber,
        });
        return;
      }

      // -------------------------------------------------------------
      // Presence Subscriptions (Pull-based)
      // Does not count against message rate limit
      // -------------------------------------------------------------
      if (data.type === 'presence.subscribe') {
        const parseResult = PresenceSubscribeSchema.safeParse(data);
        if (!parseResult.success) {
          return;
        }

        const targetNumber = parseResult.data.number;
        const subResult = this.connectionManager.subscribe(ctx, targetNumber);

        if (!subResult.success) {
          socket.send(
            JSON.stringify({
              type: 'presence.error',
              reason: subResult.reason || 'SUBSCRIPTION_FAILED',
            })
          );
          return;
        }

        // Reply presence.state: fields omitted when target hides them or blocked
        const { canViewOnline, canViewLastSeen } = await canViewPresence(
          userNumber,
          targetNumber,
          this.db
        );
        const isOnline = this.connectionManager.isOnline(targetNumber);

        if (isOnline) {
          if (canViewOnline) {
            socket.send(
              JSON.stringify({
                type: 'presence.state',
                number: targetNumber,
                online: true,
              })
            );
          } else {
            // Hidden by setting, reciprocity, or block -> same shape as never seen
            socket.send(
              JSON.stringify({
                type: 'presence.state',
                number: targetNumber,
              })
            );
          }
        } else {
          // Target is offline
          if (canViewLastSeen) {
            const lastSeen = await this.db.getLastSeen(targetNumber);
            if (lastSeen) {
              socket.send(
                JSON.stringify({
                  type: 'presence.state',
                  number: targetNumber,
                  online: false,
                  lastSeen: roundToMinute(lastSeen),
                })
              );
            } else {
              socket.send(
                JSON.stringify({
                  type: 'presence.state',
                  number: targetNumber,
                })
              );
            }
          } else {
            socket.send(
              JSON.stringify({
                type: 'presence.state',
                number: targetNumber,
              })
            );
          }
        }
        return;
      }

      if (data.type === 'presence.unsubscribe') {
        const parseResult = PresenceUnsubscribeSchema.safeParse(data);
        if (!parseResult.success) {
          return;
        }
        this.connectionManager.unsubscribe(ctx, parseResult.data.number);
        return;
      }

      // -------------------------------------------------------------
      // Call Signaling Operations (Rate limited per call & caller)
      // Ephemeral, never stored, never logs SDP, tokens, or ICE candidates
      // -------------------------------------------------------------
      if (data.type.startsWith('call.')) {
        if (data.type === 'call.invite') {
          const parseResult = CallInviteSchema.safeParse(data);
          if (!parseResult.success) {
            socket.send(
              JSON.stringify({
                type: 'call.failed',
                callId: typeof data.callId === 'string' ? data.callId : 'unknown',
                reason: parseResult.error.errors[0]?.message || 'Validation failed',
              })
            );
            return;
          }
          await this.callService?.handleInvite(userNumber, parseResult.data, socket);
          return;
        }

        if (data.type === 'call.accept') {
          const parseResult = CallAcceptSchema.safeParse(data);
          if (!parseResult.success) {
            return;
          }
          await this.callService?.handleAccept(userNumber, parseResult.data, socket);
          return;
        }

        if (data.type === 'call.decline') {
          const parseResult = CallDeclineSchema.safeParse(data);
          if (!parseResult.success) {
            return;
          }
          await this.callService?.handleDecline(userNumber, parseResult.data, socket);
          return;
        }

        if (data.type === 'call.cancel') {
          const parseResult = CallCancelSchema.safeParse(data);
          if (!parseResult.success) {
            return;
          }
          await this.callService?.handleCancel(userNumber, parseResult.data, socket);
          return;
        }

        if (data.type === 'call.end') {
          const parseResult = CallEndSchema.safeParse(data);
          if (!parseResult.success) {
            return;
          }
          await this.callService?.handleEnd(userNumber, parseResult.data, socket);
          return;
        }

        if (data.type === 'call.signal') {
          const parseResult = CallSignalSchema.safeParse(data);
          if (!parseResult.success) {
            socket.send(
              JSON.stringify({
                type: 'call.failed',
                callId: typeof data.callId === 'string' ? data.callId : 'unknown',
                reason: parseResult.error.errors[0]?.message || 'Validation failed',
              })
            );
            return;
          }
          await this.callService?.handleSignal(userNumber, parseResult.data, socket);
          return;
        }

        if (data.type === 'call.state') {
          const parseResult = CallStateSchema.safeParse(data);
          if (!parseResult.success) {
            return;
          }
          await this.callService?.handleState(userNumber, parseResult.data, socket);
          return;
        }

        return;
      }

      // -------------------------------------------------------------
      // Message & Queue Operations (Rate limited: 30 messages / 10s)
      // -------------------------------------------------------------
      if (!this.connectionManager.checkRateLimit(ctx)) {
        socket.close(1008, 'Rate limit exceeded');
        return;
      }

      // Event: message.send
      if (data.type === 'message.send') {
        const parseResult = MessageSendSchema.safeParse(data);
        if (!parseResult.success) {
          socket.send(
            JSON.stringify({
              type: 'message.failed',
              messageId: typeof data.messageId === 'string' ? data.messageId : 'unknown',
              reason: parseResult.error.errors[0]?.message || 'Validation failed',
            })
          );
          return;
        }

        const { messageId, to, ciphertext } = parseResult.data;

        // Canonical recipient resolution
        const recipientRow = await this.db.getNumber(to);
        const canonicalTo = recipientRow?.number || to;

        // Block check: If sender is blocked by recipient OR recipient is blocked by sender,
        // reply message.accepted anyway, but silently drop it (do not reveal block).
        const isBlocked = await this.blockService.isBlocked(userNumber, canonicalTo);
        if (isBlocked) {
          socket.send(JSON.stringify({ type: 'message.accepted', messageId }));
          return;
        }

        // Enqueue into message_queue
        await this.queueService.enqueue({
          messageId,
          kind: 'message',
          senderNumber: userNumber,
          recipientNumber: canonicalTo,
          ciphertext,
        });

        // Acknowledge receipt to sender ('sent')
        socket.send(JSON.stringify({ type: 'message.accepted', messageId }));

        const nowIso = new Date().toISOString();

        // If recipient is online, push immediately
        if (this.connectionManager.isOnline(canonicalTo)) {
          this.connectionManager.sendToNumber(canonicalTo, {
            type: 'message.received',
            messageId,
            from: userNumber,
            ciphertext,
            createdAt: nowIso,
          });
        } else {
          // If offline and recipient has an FCM token, trigger data-only wake push (throttled)
          await this.fcmService.sendWakeForRecipient(canonicalTo, 'new_message');
        }
        return;
      }

      // Event: message.delivered & message.read (Receipts)
      if (data.type === 'message.delivered' || data.type === 'message.read') {
        const schema =
          data.type === 'message.delivered' ? MessageDeliveredSchema : MessageReadSchema;
        const parseResult = schema.safeParse(data);
        if (!parseResult.success) {
          return;
        }

        const { messageId, from: originalSender } = parseResult.data;

        // Validation: Receipts are only valid from the actual recipient of that message
        const isLegitRecipient = await this.queueService.isMessageForRecipient(
          messageId,
          userNumber
        );
        if (!isLegitRecipient) {
          socket.send(
            JSON.stringify({
              type: 'message.failed',
              messageId,
              reason: 'Unauthorized receipt: you are not the recipient of this message',
            })
          );
          return;
        }

        // Drop receipts if blocked
        const isBlocked = await this.blockService.isBlocked(userNumber, originalSender);
        if (isBlocked) {
          return;
        }

        // Route receipt to original sender
        if (this.connectionManager.isOnline(originalSender)) {
          this.connectionManager.sendToNumber(originalSender, {
            type: data.type,
            messageId,
            by: userNumber,
          });
        } else {
          // Enqueue receipt for offline sender
          await this.queueService.enqueue({
            messageId,
            kind: 'receipt',
            senderNumber: userNumber,
            recipientNumber: originalSender,
            ciphertext: JSON.stringify({ type: data.type, messageId, by: userNumber }),
          });
        }
        return;
      }

      // Event: queue.sync (Request pending queue items)
      if (data.type === 'queue.sync') {
        const pending = await this.queueService.fetchPending(userNumber);
        socket.send(
          JSON.stringify({
            type: 'queue.items',
            items: formatQueueItems(pending),
          })
        );
        return;
      }

      // Event: queue.acknowledge (Recipient acknowledges local storage)
      if (data.type === 'queue.acknowledge') {
        const parseResult = QueueAcknowledgeSchema.safeParse(data);
        if (!parseResult.success) {
          return;
        }

        await this.queueService.ack(userNumber, parseResult.data.ids);
        return;
      }
    });

    // Cleanup on socket close or error
    const cleanup = () => {
      clearTimeout(authTimer);
      if (ctx && userNumber) {
        this.callService?.onSocketClosed(userNumber, socket);
        this.connectionManager.unregister(userNumber, ctx);
      }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }
}
