import { Message, MessageStatus } from '../../types/message';
import { wsClient } from '../websocket/client';
import { encryptPayload, decryptPayload } from '../crypto/messageCrypto';
import { getDatabase } from '../../database/db';
import { messagesRepository, getConversationId } from '../../database/repositories/messagesRepository';
import { conversationsRepository } from '../../database/repositories/conversationsRepository';
import { contactsRepository } from '../../database/repositories/contactsRepository';
import { settingsRepository } from '../../database/repositories/settingsRepository';
import { notificationService } from '../notifications/notificationService';

export interface MessageStatusEvent {
  messageId: string;
  conversationId: string;
  status: MessageStatus;
  error?: string;
}

export type StatusUpdateListener = (event: MessageStatusEvent) => void;

export interface IMessageTransport {
  sendMessage(message: Message): Promise<Message>;
  onStatusUpdate(listener: StatusUpdateListener): () => void;
  setActiveConversation(conversationId: string | null, recipientNumber?: string): void;
  getActiveConversationId(): string | null;
  isConversationActive(conversationId: string, senderNumber?: string): boolean;
  markConversationAsRead(conversationId: string, recipientNumber: string): Promise<void>;
}

class WsTransport implements IMessageTransport {
  private statusListeners = new Set<StatusUpdateListener>();
  private activeConversationId: string | null = null;
  private activeRecipientNumber: string | null = null;
  private pendingAckTimers = new Map<string, NodeJS.Timeout>();

  constructor() {
    this.setupListeners();
    // Start WebSocket connection in background
    wsClient.connect();
  }

  private setupListeners() {
    // 1. Listen for WebSocket messages
    wsClient.onMessage((data) => {
      this.handleServerEvent(data);
    });

    // 2. Listen for WebSocket connection state changes
    wsClient.onStateChange((state) => {
      if (state === 'authenticated') {
        // Resend any pending or failed messages upon reconnecting
        this.resendPendingMessages();
      }
    });
  }

  public onStatusUpdate(listener: StatusUpdateListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private notifyStatus(event: MessageStatusEvent) {
    this.statusListeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        // Ignore listener error
      }
    });
  }

  public getActiveConversationId(): string | null {
    return this.activeConversationId;
  }

  public getActiveRecipientNumber(): string | null {
    return this.activeRecipientNumber;
  }

  public isConversationActive(conversationId: string, senderNumber?: string): boolean {
    if (!this.activeConversationId && !this.activeRecipientNumber) {
      return false;
    }
    if (this.activeConversationId && this.activeConversationId === conversationId) {
      return true;
    }
    if (senderNumber) {
      const cleanSender = senderNumber.replace(/\D/g, '');
      const sender10 = cleanSender.length >= 10 ? cleanSender.slice(-10) : cleanSender;

      if (this.activeRecipientNumber) {
        const cleanActive = this.activeRecipientNumber.replace(/\D/g, '');
        const active10 = cleanActive.length >= 10 ? cleanActive.slice(-10) : cleanActive;
        if (sender10 && active10 && sender10 === active10) {
          return true;
        }
      }

      if (this.activeConversationId) {
        const cleanActiveConv = this.activeConversationId.replace(/\D/g, '');
        const activeConv10 = cleanActiveConv.length >= 10 ? cleanActiveConv.slice(-10) : cleanActiveConv;
        if (sender10 && activeConv10 && sender10 === activeConv10) {
          return true;
        }
      }
    }
    return false;
  }

  public setActiveConversation(conversationId: string | null, recipientNumber?: string) {
    this.activeConversationId = conversationId;
    this.activeRecipientNumber = recipientNumber ?? null;
  }

  /**
   * Helper to derive recipient phone number from active state, conversation summary, or ID
   */
  private async getRecipientNumber(message: Message): Promise<string> {
    let raw = '';
    if (this.activeRecipientNumber && this.activeConversationId === message.conversationId) {
      raw = this.activeRecipientNumber;
    } else {
      try {
        const db = await getDatabase();
        const conv = await db.getFirstAsync<{ phoneNumber: string | null }>(
          'SELECT phoneNumber FROM conversations WHERE id = ?',
          message.conversationId
        );
        if (conv?.phoneNumber) {
          raw = conv.phoneNumber;
        }
      } catch {
        // Fallback
      }
      if (!raw) {
        raw = message.conversationId.replace(/^conv_/, '');
      }
    }

    const cleanDigits = raw.replace(/\D/g, '');
    if (cleanDigits.length === 10) {
      return `+91 ${cleanDigits.slice(0, 4)} ${cleanDigits.slice(4)}`;
    }
    if (cleanDigits.length === 12 && cleanDigits.startsWith('91')) {
      return `+91 ${cleanDigits.slice(2, 6)} ${cleanDigits.slice(6)}`;
    }
    return raw || message.senderNumber;
  }

  /**
   * Sends a message via WebSocket.
   * Optimistically saves to SQLite first as 'pending'.
   */
  public async sendMessage(message: Message): Promise<Message> {
    const db = await getDatabase();
    const recipient = await this.getRecipientNumber(message);

    // 1. Save to SQLite as 'pending'
    const pendingMsg: Message = { ...message, status: 'pending' };
    await messagesRepository.addMessage(pendingMsg);

    // 2. Add to pending_messages table for offline resilience
    await db.runAsync(
      `INSERT OR REPLACE INTO pending_messages (
        messageId, conversationId, recipientNumber, body, createdAt, retryCount
      ) VALUES (?, ?, ?, ?, ?, 0)`,
      message.id,
      message.conversationId,
      recipient,
      message.body,
      message.createdAt
    );

    // 3. Encrypt payload to opaque ciphertext
    const ciphertext = await encryptPayload({
      text: message.body,
      type: message.type,
      linkPreview: message.linkPreview,
    });

    // 4. Send over WebSocket if authenticated
    const sent = wsClient.send({
      type: 'message.send',
      messageId: message.id,
      to: recipient,
      ciphertext,
    });

    if (!sent) {
      // Offline: keep as 'pending' in SQLite. Will be sent on reconnect.
      return pendingMsg;
    }

    // 5. Setup a 10s timeout for message.accepted
    return new Promise((resolve) => {
      const timer = setTimeout(async () => {
        this.pendingAckTimers.delete(message.id);
        await messagesRepository.updateMessageStatus(message.id, 'failed');
        await conversationsRepository.updateDeliveryStatus(message.conversationId, 'failed');

        this.notifyStatus({
          messageId: message.id,
          conversationId: message.conversationId,
          status: 'failed',
          error: 'Message send timeout.',
        });
      }, 10000);

      this.pendingAckTimers.set(message.id, timer);
      resolve(pendingMsg);
    });
  }

  /**
   * Resends all pending or failed messages on reconnect.
   * Server deduplicates on (sender, messageId) returning message.accepted idempotently.
   */
  public async resendPendingMessages(): Promise<void> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      messageId: string;
      conversationId: string;
      recipientNumber: string;
      body: string;
      createdAt: string;
    }>('SELECT * FROM pending_messages ORDER BY createdAt ASC');

    for (const row of rows) {
      try {
        const fullMsg = await messagesRepository.getMessageById(row.messageId);
        const ciphertext = await encryptPayload({
          text: row.body,
          type: fullMsg?.type || 'text',
          linkPreview: fullMsg?.linkPreview,
        });
        wsClient.send({
          type: 'message.send',
          messageId: row.messageId,
          to: row.recipientNumber,
          ciphertext,
        });
      } catch {
        // Retry next time
      }
    }
  }

  /**
   * Dispatches incoming server WebSocket events.
   */
  private async handleServerEvent(data: any) {
    if (!data || typeof data !== 'object') return;

    switch (data.type) {
      case 'message.accepted':
        await this.handleMessageAccepted(data.messageId);
        break;

      case 'message.received':
        await this.handleMessageReceived(data);
        break;

      case 'message.delivered':
        await this.handleReceipt(data.messageId, 'delivered');
        break;

      case 'message.read':
        await this.handleReceipt(data.messageId, 'read');
        break;

      case 'queue.items':
        console.log(`[WsTransport] Received queue.items: ${(data.items || []).length} items`);
        await this.handleQueueItems(data.items || []);
        break;

      case 'message.failed':
        await this.handleMessageFailed(data.messageId, data.reason);
        break;
    }
  }

  private async handleMessageAccepted(messageId: string) {
    // Clear timeout
    const timer = this.pendingAckTimers.get(messageId);
    if (timer) {
      clearTimeout(timer);
      this.pendingAckTimers.delete(messageId);
    }

    const db = await getDatabase();
    // Remove from pending_messages table
    await db.runAsync('DELETE FROM pending_messages WHERE messageId = ?', messageId);

    // Update status in messages table with sent timestamp
    const updated = await messagesRepository.updateMessageStatus(
      messageId,
      'sent',
      new Date().toISOString()
    );
    if (updated) {
      await conversationsRepository.updateDeliveryStatus(updated.conversationId, 'sent');
      this.notifyStatus({
        messageId,
        conversationId: updated.conversationId,
        status: 'sent',
      });
    }
  }

  private async handleMessageFailed(messageId: string, reason?: string) {
    const timer = this.pendingAckTimers.get(messageId);
    if (timer) {
      clearTimeout(timer);
      this.pendingAckTimers.delete(messageId);
    }

    const updated = await messagesRepository.updateMessageStatus(messageId, 'failed');
    if (updated) {
      await conversationsRepository.updateDeliveryStatus(updated.conversationId, 'failed');
      this.notifyStatus({
        messageId,
        conversationId: updated.conversationId,
        status: 'failed',
        error: reason,
      });
    }
  }

  private async handleReceipt(messageId: string, status: 'delivered' | 'read') {
    const updated = await messagesRepository.updateMessageStatus(
      messageId,
      status,
      new Date().toISOString()
    );
    if (updated) {
      await conversationsRepository.updateDeliveryStatus(updated.conversationId, status);
      this.notifyStatus({
        messageId,
        conversationId: updated.conversationId,
        status,
      });
    }
  }

  /**
   * Handles incoming message.received event:
   * 1. Deduplicates by messageId.
   * 2. Decrypts payload.
   * 3. Saves to SQLite messages and updates conversation summary.
   * 4. THEN sends queue.acknowledge and message.delivered.
   * 5. If conversation is actively open, sends message.read.
   */
  private async handleMessageReceived(data: {
    messageId: string;
    from: string;
    ciphertext: string;
    createdAt?: number;
  }) {
    const db = await getDatabase();

    // 1. Deduplication: check if messageId already exists locally
    const existing = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM messages WHERE id = ?',
      data.messageId
    );

    if (existing) {
      // Already persisted: still ack and send delivery receipt
      wsClient.send({ type: 'queue.acknowledge', ids: [data.messageId] });
      wsClient.send({ type: 'message.delivered', messageId: data.messageId, from: data.from });
      return;
    }

    // 2. Decrypt payload
    const decrypted = await decryptPayload(data.ciphertext);
    const conversationId = getConversationId(data.from);
    const createdAt = new Date(data.createdAt || Date.now()).toISOString();

    // Determine clean content kind
    const isVoice = decrypted.type === 'voice' || decrypted.mediaPayload?.kind === 'voice';
    const isImage = !isVoice && (decrypted.type === 'image' || decrypted.mediaPayload?.mime?.startsWith('image/'));
    const isDoc = !isVoice && (decrypted.type === 'document' || (decrypted.type === 'media' && !isImage));

    // 3. If media message, create attachment row in SQLite BEFORE adding message
    // so subscribers will never observe a media message without its attachment
    if (decrypted.type === 'media' && decrypted.mediaPayload) {
      try {
        const { mediaTransport } = await import('../media/mediaTransport');
        const dummyMsg: Message = {
          id: data.messageId,
          conversationId,
          senderNumber: data.from,
          type: isVoice ? 'voice' : isImage ? 'image' : 'document',
          body: decrypted.text || '',
          createdAt,
          status: 'delivered',
        };
        await mediaTransport.saveIncomingAttachment(dummyMsg, decrypted.mediaPayload);
      } catch (mediaErr) {
        console.error('[WsTransport] Failed to pre-save incoming media attachment:', mediaErr);
      }
    }

    // 4. Save message to SQLite
    const newMsg: Message = {
      id: data.messageId,
      conversationId,
      senderNumber: data.from,
      type: isVoice ? 'voice' : isImage ? 'image' : isDoc ? 'document' : ((decrypted.type as any) || 'text'),
      body: decrypted.text || '',
      createdAt,
      status: 'delivered',
      linkPreview: decrypted.linkPreview ?? null,
    };

    await messagesRepository.addMessage(newMsg);
    console.log(`[WsTransport] Saved incoming message ${data.messageId} to SQLite from ${data.from}`);

    // 5. Update Conversation Summary
    const contact = await contactsRepository.getContactByNumber(data.from);
    const isChatActive = this.isConversationActive(conversationId, data.from);

    let summaryText = decrypted.text || '';

    if (isVoice) {
      const durSec = decrypted.mediaPayload?.durationMs ? Math.round(decrypted.mediaPayload.durationMs / 1000) : null;
      summaryText = durSec !== null ? `Voice message 0:${durSec.toString().padStart(2, '0')}` : 'Voice message';
    } else if (isImage) {
      summaryText = decrypted.text ? `Photo: ${decrypted.text}` : 'Photo';
    } else if (isDoc) {
      const docName = decrypted.mediaPayload?.fileName || decrypted.text || 'Document';
      summaryText = `Document: ${docName}`;
    }

    await conversationsRepository.updateLastMessage({
      conversationId,
      phoneNumber: data.from,
      name: contact?.name || data.from,
      message: summaryText,
      status: 'delivered',
      rawTimestamp: data.createdAt || Date.now(),
      isOutgoing: false,
      incrementUnread: !isChatActive,
    });

    // Background sync sender avatar & profile if not already cached
    if (!contact?.avatarKind) {
      import('../api/numbers')
        .then(({ NumbersApi }) => NumbersApi.lookupNumber(data.from))
        .then(async (res) => {
          if (res.exists && res.profile?.avatar) {
            await contactsRepository.updateProfileMetadata(data.from, {
              about: res.profile.about || undefined,
              avatarKind: res.profile.avatar.kind,
              avatarValue: res.profile.avatar.value,
            });
            await conversationsRepository.updateAvatar(
              conversationId,
              res.profile.avatar.kind,
              res.profile.avatar.value
            );
          }
        })
        .catch(() => {});
    }

    if (isChatActive) {
      await conversationsRepository.markAsRead(conversationId);
    } else {
      await notificationService.showIncomingMessageNotification({
        conversationId,
        senderNumber: data.from,
        body: summaryText,
        messageType: isVoice ? 'voice' : isImage ? 'image' : isDoc ? 'document' : 'text',
      });
    }

    // 5. Acknowledge and send delivered receipt AFTER local save succeeds
    wsClient.send({ type: 'queue.acknowledge', ids: [data.messageId] });
    wsClient.send({ type: 'message.delivered', messageId: data.messageId, from: data.from });

    // 6. If currently viewing this chat, also send message.read immediately if readReceipts is enabled
    if (isChatActive) {
      const privacy = await settingsRepository.getPrivacySettings();
      if (privacy.readReceipts) {
        wsClient.send({ type: 'message.read', messageId: data.messageId, from: data.from });
      }
    }
  }

  /**
   * Processes batched items from queue.items (offline queue sync).
   */
  public async handleQueueItems(items: any[]) {
    if (!Array.isArray(items) || items.length === 0) return;

    const ackIds: string[] = [];

    for (const item of items) {
      try {
        const sender = item.from || item.sender;
        if (item.kind === 'message' && sender) {
          await this.handleMessageReceived({
            messageId: item.messageId,
            from: sender,
            ciphertext: item.ciphertext,
            createdAt: item.createdAt,
          });
          ackIds.push(item.messageId);
        } else if (item.kind === 'receipt') {
          let receiptStatus: 'read' | 'delivered' = 'delivered';
          if (item.receiptType === 'read') {
            receiptStatus = 'read';
          } else if (item.ciphertext) {
            try {
              const parsed = JSON.parse(item.ciphertext);
              receiptStatus = parsed.type === 'message.read' ? 'read' : 'delivered';
            } catch {
              receiptStatus = 'delivered';
            }
          }
          await this.handleReceipt(item.messageId, receiptStatus);
          ackIds.push(item.messageId);
        } else if (item.kind === 'call_event') {
          await this.handleCallEventReceived(item);
          ackIds.push(item.messageId);
        }
      } catch (err) {
        console.error('[WsTransport] Failed to handle queue item:', err);
      }
    }

    if (ackIds.length > 0) {
      wsClient.send({ type: 'queue.acknowledge', ids: ackIds });
    }
  }

  private async handleCallEventReceived(item: any) {
    try {
      let payload: any = {};
      if (typeof item.ciphertext === 'string') {
        try {
          payload = JSON.parse(item.ciphertext);
        } catch {
          payload = {};
        }
      } else if (typeof item.ciphertext === 'object' && item.ciphertext) {
        payload = item.ciphertext;
      }

      const callId = payload.callId || item.messageId;
      const from = payload.from || item.from || item.sender;
      const outcome = payload.outcome || 'missed';
      const timestamp = payload.timestamp || item.createdAt || new Date().toISOString();

      if (!from) return;

      const { contactsRepository } = await import('../../database/repositories/contactsRepository');
      const { callsRepository } = await import('../../database/repositories/callsRepository');
      const contact = await contactsRepository.getContactByNumber(from);
      const contactName = contact?.name || payload.callerName || from;
      const callKind: 'voice' | 'video' = payload.kind === 'video' ? 'video' : 'voice';

      // 1. Record call in callsRepository if not already saved
      const existingCall = await callsRepository.getCallByCallId(callId);
      if (!existingCall) {
        await callsRepository.addCall({
          id: callId,
          callId,
          phoneNumber: from,
          direction: 'incoming',
          kind: callKind,
          startedAt: timestamp,
          endedAt: timestamp,
          outcome: outcome === 'cancelled' ? 'missed' : outcome,
          duration: 0,
        });
      }

      // 2. Insert inline message in messagesRepository (avoid duplicates via deterministic ID)
      const conversationId = getConversationId(from);
      const isMissed = outcome === 'missed' || outcome === 'cancelled';
      const body = isMissed ? `Missed ${callKind} call` : 'Call ended';
      const msgId = `call_msg_${callId}`;
      const existingMsg = await messagesRepository.getMessageById(msgId);
      if (!existingMsg) {
        await messagesRepository.addMessage({
          id: msgId,
          conversationId,
          senderNumber: from,
          type: 'call',
          body,
          createdAt: timestamp,
          status: 'delivered',
        });

        await conversationsRepository.updateLastMessage({
          conversationId,
          phoneNumber: from,
          name: contactName,
          message: body,
          status: 'delivered',
        });
      }

      // 3. Show local notification for missed call if outcome is missed
      if (isMissed) {
        const notifee = (await import('react-native-notify-kit')).default;
        await notifee.displayNotification({
          id: `missed_${callId}`,
          title: `Missed ${callKind === 'video' ? 'Video' : 'Voice'} Call`,
          body: `Missed ${callKind} call from ${contactName}`,
          android: {
            channelId: 'calls',
            smallIcon: 'ic_launcher',
            pressAction: { id: 'default' },
            actions: [
              {
                title: 'Call Back',
                pressAction: { id: 'call_back' },
              },
            ],
          },
          data: {
            phoneNumber: from,
            type: 'missed_call',
            kind: callKind,
          },
        });
      }
    } catch (err) {
      console.error('[WsTransport] Failed to handle call_event:', err);
    }
  }

  /**
   * Marks conversation read when opened by user.
   */
  public async markConversationAsRead(conversationId: string, recipientNumber: string): Promise<void> {
    await conversationsRepository.markAsRead(conversationId);
    await notificationService.clearConversationNotifications(conversationId);

    // Find any unread incoming messages and send message.read if user has readReceipts enabled
    const privacy = await settingsRepository.getPrivacySettings();
    if (!privacy.readReceipts) {
      return;
    }

    const db = await getDatabase();
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM messages
       WHERE conversationId = ? AND senderNumber != 'me'
       ORDER BY createdAt DESC LIMIT 20`,
      conversationId
    );

    for (const r of rows) {
      wsClient.send({
        type: 'message.read',
        messageId: r.id,
        from: recipientNumber,
      });
    }
  }
}

export const wsTransport = new WsTransport();
