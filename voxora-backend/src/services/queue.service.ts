import crypto from 'node:crypto';
import { IDatabase, MessageQueueRow } from '../db/index.js';
import { config } from '../config.js';

export interface EnqueueParams {
  messageId: string;
  kind: 'message' | 'receipt' | 'call_event';
  senderNumber: string;
  recipientNumber: string;
  ciphertext: string;
  expiresAt?: Date;
}

export interface MessageQueue {
  enqueue(params: EnqueueParams): Promise<MessageQueueRow | null>;
  fetchPending(recipientNumber: string, limit?: number): Promise<MessageQueueRow[]>;
  ack(recipientNumber: string, ids: string[]): Promise<number>;
  expire(): Promise<number>;
  isMessageForRecipient(messageId: string, recipientNumber: string): Promise<boolean>;
}

export class QueueService implements MessageQueue {
  constructor(private db: IDatabase) {}

  /**
   * Enqueues a message or receipt into the offline message queue.
   * Computes SHA-256 hash of the ciphertext.
   * Returns the created queue item or null if duplicate (idempotent).
   * Never logs ciphertext or message contents.
   */
  async enqueue(params: EnqueueParams): Promise<MessageQueueRow | null> {
    const ciphertextHash = crypto
      .createHash('sha256')
      .update(params.ciphertext, 'utf8')
      .digest('hex');

    const expiresAt =
      params.expiresAt ||
      new Date(Date.now() + config.MESSAGE_EXPIRATION_DAYS * 24 * 60 * 60 * 1000);

    return this.db.enqueueMessage({
      message_id: params.messageId,
      kind: params.kind,
      sender_number: params.senderNumber,
      recipient_number: params.recipientNumber,
      ciphertext: params.ciphertext,
      ciphertext_hash: ciphertextHash,
      expires_at: expiresAt,
    });
  }

  /**
   * Retrieves all unexpired pending queue items for a recipient ordered oldest first.
   */
  async fetchPending(recipientNumber: string, limit = 100): Promise<MessageQueueRow[]> {
    return this.db.fetchPendingMessages(recipientNumber, limit);
  }

  /**
   * Deletes acknowledged items from the queue once the recipient confirms storage.
   */
  async ack(recipientNumber: string, ids: string[]): Promise<number> {
    if (!ids || ids.length === 0) return 0;
    return this.db.ackMessages(recipientNumber, ids);
  }

  /**
   * Hard-expires and deletes all queue rows older than 7 days.
   */
  async expire(): Promise<number> {
    return this.db.expireMessages();
  }

  /**
   * Verifies that the given message was intended for recipientNumber.
   */
  async isMessageForRecipient(messageId: string, recipientNumber: string): Promise<boolean> {
    return this.db.isMessageForRecipient(messageId, recipientNumber);
  }
}
