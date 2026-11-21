import { Message, MessageStatus, MessageType, GetMessagesOptions, LinkPreviewData } from '../../types/message';
import { getDatabase } from '../db';
import { conversationsRepository } from './conversationsRepository';

export interface IMessagesRepository {
  getMessages(conversationId: string, options?: GetMessagesOptions): Promise<Message[]>;
  getMessageById(messageId: string): Promise<Message | null>;
  addMessage(message: Message): Promise<Message>;
  updateMessageStatus(messageId: string, status: MessageStatus, timestamp?: string): Promise<Message | null>;
  deleteMessage(messageId: string): Promise<boolean>;
  searchMessages(
    conversationId: string,
    query: string,
    options?: { limit?: number; before?: string }
  ): Promise<Message[]>;
  getMessagesAround(conversationId: string, messageId: string, count?: number): Promise<Message[]>;
  subscribe(listener: () => void): () => void;
}

interface MessageRow {
  id: string;
  conversationId: string;
  senderNumber: string;
  type: string;
  body: string;
  createdAt: string;
  status: string;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  isForwarded?: number | null;
  linkPreview?: string | null;
}

function mapRowToMessage(row: MessageRow): Message {
  let linkPreview: LinkPreviewData | null = null;
  if (row.linkPreview) {
    try {
      linkPreview = JSON.parse(row.linkPreview);
    } catch {
      linkPreview = null;
    }
  }

  return {
    id: row.id,
    conversationId: row.conversationId,
    senderNumber: row.senderNumber,
    type: (row.type as MessageType) || 'text',
    body: row.body,
    createdAt: row.createdAt,
    status: (row.status as MessageStatus) || 'pending',
    sentAt: row.sentAt ?? null,
    deliveredAt: row.deliveredAt ?? null,
    readAt: row.readAt ?? null,
    isForwarded: Boolean(row.isForwarded),
    linkPreview,
  };
}

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener error
    }
  });
}

/**
 * Derives a deterministic conversation ID from any phone number.
 * e.g., "+91 8400 128 901" -> "conv_8400128901"
 */
export function getConversationId(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  if (!digits) return 'conv_empty';
  const clean = digits.length >= 10 ? digits.slice(-10) : digits;
  return `conv_${clean}`;
}

/**
 * SQLite-backed Messages Repository
 * Persists messages in SQLite with pagination, reactive updates, and restart survival.
 */
class MessagesRepository implements IMessagesRepository {
  /**
   * Retrieves messages for a conversation, paginated and sorted newest first.
   * For inverted FlatList rendering, the newest message is at index 0.
   */
  async getMessages(conversationId: string, options?: GetMessagesOptions): Promise<Message[]> {
    const limit = options?.limit ?? 30;
    const before = options?.before;
    const db = await getDatabase();

    let beforeIso: string | null = null;
    if (before) {
      // Check if 'before' is a message ID
      const row = await db.getFirstAsync<{ createdAt: string }>(
        'SELECT createdAt FROM messages WHERE id = ?',
        before
      );
      if (row?.createdAt) {
        beforeIso = row.createdAt;
      } else {
        beforeIso = before;
      }
    }

    let rows: MessageRow[];
    if (beforeIso) {
      rows = await db.getAllAsync<MessageRow>(
        `SELECT * FROM messages
         WHERE conversationId = ? AND createdAt < ?
         ORDER BY createdAt DESC
         LIMIT ?`,
        conversationId,
        beforeIso,
        limit
      );
    } else {
      rows = await db.getAllAsync<MessageRow>(
        `SELECT * FROM messages
         WHERE conversationId = ?
         ORDER BY createdAt DESC
         LIMIT ?`,
        conversationId,
        limit
      );
    }

    return rows.map(mapRowToMessage);
  }

  /**
   * Retrieves a single message by ID.
   */
  async getMessageById(messageId: string): Promise<Message | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<MessageRow>(
      'SELECT * FROM messages WHERE id = ?',
      messageId
    );
    return row ? mapRowToMessage(row) : null;
  }

  /**
   * Saves a message to SQLite and notifies subscribers.
   */
  async addMessage(message: Message): Promise<Message> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT OR REPLACE INTO messages (
        id, conversationId, senderNumber, type, body, createdAt, status, sentAt, deliveredAt, readAt, isForwarded, linkPreview
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      message.id,
      message.conversationId,
      message.senderNumber,
      message.type,
      message.body,
      message.createdAt,
      message.status,
      message.sentAt ?? null,
      message.deliveredAt ?? null,
      message.readAt ?? null,
      message.isForwarded ? 1 : 0,
      message.linkPreview ? JSON.stringify(message.linkPreview) : null
    );

    notifyListeners();
    return message;
  }

  /**
   * Updates an existing message's status and records timestamp for delivery lifecycle stages.
   */
  async updateMessageStatus(
    messageId: string,
    status: MessageStatus,
    timestamp?: string
  ): Promise<Message | null> {
    const db = await getDatabase();
    const timeIso = timestamp || new Date().toISOString();

    if (status === 'sent') {
      await db.runAsync(
        'UPDATE messages SET status = ?, sentAt = COALESCE(sentAt, ?) WHERE id = ?',
        status,
        timeIso,
        messageId
      );
    } else if (status === 'delivered') {
      await db.runAsync(
        'UPDATE messages SET status = ?, deliveredAt = COALESCE(deliveredAt, ?) WHERE id = ?',
        status,
        timeIso,
        messageId
      );
    } else if (status === 'read') {
      await db.runAsync(
        'UPDATE messages SET status = ?, readAt = COALESCE(readAt, ?) WHERE id = ?',
        status,
        timeIso,
        messageId
      );
    } else {
      await db.runAsync(
        'UPDATE messages SET status = ? WHERE id = ?',
        status,
        messageId
      );
    }

    const updated = await db.getFirstAsync<MessageRow>(
      'SELECT * FROM messages WHERE id = ?',
      messageId
    );

    if (updated) {
      notifyListeners();
      return mapRowToMessage(updated);
    }
    return null;
  }

  /**
   * Searches messages within a conversation matching query (LIKE on body with escaped wildcards).
   */
  async searchMessages(
    conversationId: string,
    query: string,
    options?: { limit?: number; before?: string }
  ): Promise<Message[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const limit = options?.limit ?? 30;
    const before = options?.before;
    const db = await getDatabase();

    // Escape LIKE special wildcards (%, _, \)
    const escaped = trimmed.replace(/[%_\\]/g, '\\$&');

    let rows: MessageRow[];
    if (before) {
      rows = await db.getAllAsync<MessageRow>(
        `SELECT * FROM messages
         WHERE conversationId = ?
           AND body LIKE '%' || ? || '%' ESCAPE '\\'
           AND createdAt < ?
         ORDER BY createdAt DESC
         LIMIT ?`,
        conversationId,
        escaped,
        before,
        limit
      );
    } else {
      rows = await db.getAllAsync<MessageRow>(
        `SELECT * FROM messages
         WHERE conversationId = ?
           AND body LIKE '%' || ? || '%' ESCAPE '\\'
         ORDER BY createdAt DESC
         LIMIT ?`,
        conversationId,
        escaped,
        limit
      );
    }

    return rows.map(mapRowToMessage);
  }

  /**
   * Retrieves messages surrounding a specific message (all messages from newest down to target + context).
   */
  async getMessagesAround(
    conversationId: string,
    messageId: string,
    count = 50
  ): Promise<Message[]> {
    const db = await getDatabase();
    const target = await db.getFirstAsync<MessageRow>(
      'SELECT * FROM messages WHERE id = ? AND conversationId = ?',
      messageId,
      conversationId
    );

    if (!target) {
      return this.getMessages(conversationId, { limit: count });
    }

    // Fetch up to count messages that include the target message from newest down
    const rows = await db.getAllAsync<MessageRow>(
      `SELECT * FROM messages
       WHERE conversationId = ?
         AND createdAt <= (
           SELECT createdAt FROM messages WHERE conversationId = ? ORDER BY createdAt DESC LIMIT 1
         )
         AND createdAt >= (
           SELECT createdAt FROM messages
           WHERE conversationId = ? AND createdAt <= ?
           ORDER BY createdAt DESC LIMIT 10
         )
       ORDER BY createdAt DESC
       LIMIT ?`,
      conversationId,
      conversationId,
      conversationId,
      target.createdAt,
      count
    );

    if (rows.length === 0) {
      return this.getMessages(conversationId, { limit: count });
    }

    return rows.map(mapRowToMessage);
  }

  /**
   * Deletes a message by ID and updates conversation summary if needed.
   */
  async deleteMessage(messageId: string): Promise<boolean> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<MessageRow>(
      'SELECT * FROM messages WHERE id = ?',
      messageId
    );

    if (!existing) return false;

    const res = await db.runAsync('DELETE FROM messages WHERE id = ?', messageId);
    if (res.changes === 0) return false;

    notifyListeners();

    // Recalculate newest message for this conversation
    const newest = await db.getFirstAsync<MessageRow>(
      'SELECT * FROM messages WHERE conversationId = ? ORDER BY createdAt DESC LIMIT 1',
      existing.conversationId
    );

    if (newest) {
      await conversationsRepository.updateLastMessage({
        conversationId: newest.conversationId,
        message: newest.body,
        status: (newest.status as MessageStatus) || 'delivered',
        rawTimestamp: new Date(newest.createdAt).getTime(),
      });
    } else {
      await conversationsRepository.updateLastMessage({
        conversationId: existing.conversationId,
        message: 'No messages yet',
        status: 'delivered',
        rawTimestamp: Date.now(),
      });
    }

    return true;
  }

  /**
   * Subscribes to changes in the message store.
   */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /**
   * Resets in-memory listeners when the active account changes.
   */
  reset(): void {
    listeners.clear();
  }
}

export const messagesRepository = new MessagesRepository();
