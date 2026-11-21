import { ConversationSummary, MessageDeliveryStatus } from '../../types';
import { getDatabase } from '../db';

export interface UpdateLastMessageParams {
  conversationId: string;
  phoneNumber?: string;
  name?: string;
  message: string;
  status?: MessageDeliveryStatus;
  rawTimestamp?: number;
  isOutgoing?: boolean;
  incrementUnread?: boolean;
}

export interface IConversationsRepository {
  getConversations(): Promise<ConversationSummary[]>;
  searchConversations(query: string): Promise<ConversationSummary[]>;
  updateLastMessage(params: UpdateLastMessageParams): Promise<ConversationSummary>;
  updateDeliveryStatus(conversationId: string, status: MessageDeliveryStatus): Promise<void>;
  markAsRead(conversationId: string): Promise<void>;
  updateAvatar(phoneNumberOrId: string, avatarKind?: string, avatarValue?: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}

interface ConversationRow {
  id: string;
  name: string;
  phoneNumber: string | null;
  avatarUri: string | null;
  avatarInitials: string | null;
  isOnline: number;
  isMuted: number;
  isEncrypted: number;
  lastMessage: string;
  lastMessageTime: string;
  rawTimestamp: number;
  unreadCount: number;
  isOutgoing: number;
  deliveryStatus: string | null;
  avatarKind?: string | null;
  avatarValue?: string | null;
}

function mapRowToConversation(row: ConversationRow): ConversationSummary {
  return {
    id: row.id,
    name: row.name,
    phoneNumber: row.phoneNumber ?? undefined,
    avatarUri: row.avatarUri ?? undefined,
    avatarInitials: row.avatarInitials ?? undefined,
    isOnline: row.isOnline === 1,
    isMuted: row.isMuted === 1,
    isEncrypted: row.isEncrypted === 1,
    lastMessage: row.lastMessage,
    lastMessageTime: row.lastMessageTime,
    rawTimestamp: row.rawTimestamp,
    unreadCount: row.unreadCount,
    isOutgoing: row.isOutgoing === 1,
    deliveryStatus: (row.deliveryStatus as MessageDeliveryStatus) ?? 'delivered',
    avatarKind: (row.avatarKind as any) ?? undefined,
    avatarValue: row.avatarValue ?? undefined,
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

function formatTime(timestamp: number): string {
  const now = new Date(timestamp);
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * SQLite-backed Conversations Repository
 * Manages conversation list state for Chats Dashboard with persistent SQLite storage and reactive updates.
 */
class ConversationsRepository implements IConversationsRepository {
  /**
   * Retrieves all conversation summaries sorted by timestamp descending.
   * Joins with contacts table to ensure user-customized nicknames and avatars are always up to date.
   */
  async getConversations(): Promise<ConversationSummary[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ConversationRow>(
      `SELECT 
        c.id,
        COALESCE(ct.name, c.name) AS name,
        c.phoneNumber,
        COALESCE(ct.avatarUri, c.avatarUri) AS avatarUri,
        COALESCE(ct.avatarInitials, c.avatarInitials) AS avatarInitials,
        COALESCE(ct.avatarKind, c.avatarKind) AS avatarKind,
        COALESCE(ct.avatarValue, c.avatarValue) AS avatarValue,
        c.isOnline,
        c.isMuted,
        c.isEncrypted,
        c.lastMessage,
        c.lastMessageTime,
        c.rawTimestamp,
        c.unreadCount,
        c.isOutgoing,
        c.deliveryStatus
       FROM conversations c
       LEFT JOIN contacts ct ON (
         ct.phoneNumber = c.phoneNumber
         OR (c.phoneNumber IS NOT NULL AND LENGTH(REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', '')) >= 10 
             AND REPLACE(REPLACE(ct.phoneNumber, '+', ''), ' ', '') LIKE '%' || SUBSTR(REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', ''), -10))
       )
       GROUP BY c.id
       ORDER BY c.rawTimestamp DESC`
    );
    const seen = new Set<string>();
    const result: ConversationSummary[] = [];
    for (const row of rows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        result.push(mapRowToConversation(row));
      }
    }
    return result;
  }

  /**
   * Filters conversations by name, phone number, or message text.
   */
  async searchConversations(query: string): Promise<ConversationSummary[]> {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return this.getConversations();
    }

    const cleanDigits = trimmed.replace(/\D/g, '');
    const db = await getDatabase();
    const rows = await db.getAllAsync<ConversationRow>(
      `SELECT 
        c.id,
        COALESCE(ct.name, c.name) AS name,
        c.phoneNumber,
        COALESCE(ct.avatarUri, c.avatarUri) AS avatarUri,
        COALESCE(ct.avatarInitials, c.avatarInitials) AS avatarInitials,
        COALESCE(ct.avatarKind, c.avatarKind) AS avatarKind,
        COALESCE(ct.avatarValue, c.avatarValue) AS avatarValue,
        c.isOnline,
        c.isMuted,
        c.isEncrypted,
        c.lastMessage,
        c.lastMessageTime,
        c.rawTimestamp,
        c.unreadCount,
        c.isOutgoing,
        c.deliveryStatus
       FROM conversations c
       LEFT JOIN contacts ct ON (
         ct.phoneNumber = c.phoneNumber
         OR (c.phoneNumber IS NOT NULL AND LENGTH(REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', '')) >= 10 
             AND REPLACE(REPLACE(ct.phoneNumber, '+', ''), ' ', '') LIKE '%' || SUBSTR(REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', ''), -10))
       )
       WHERE LOWER(COALESCE(ct.name, c.name)) LIKE ? OR LOWER(c.lastMessage) LIKE ? OR c.phoneNumber LIKE ?
       GROUP BY c.id
       ORDER BY c.rawTimestamp DESC`,
      `%${trimmed}%`,
      `%${trimmed}%`,
      cleanDigits ? `%${cleanDigits}%` : `%${trimmed}%`
    );

    const seen = new Set<string>();
    const result: ConversationSummary[] = [];
    for (const row of rows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        result.push(mapRowToConversation(row));
      }
    }
    return result;
  }

  notifyListeners(): void {
    notifyListeners();
  }

  /**
   * Updates or inserts a conversation's last message, moving it to the top.
   */
  async updateLastMessage(params: UpdateLastMessageParams): Promise<ConversationSummary> {
    const now = params.rawTimestamp ?? Date.now();
    const formattedTime = formatTime(now);
    const db = await getDatabase();

    // Check if conversation exists by id or matching phone number
    const rows = await db.getAllAsync<ConversationRow>(
      'SELECT * FROM conversations WHERE id = ? OR phoneNumber = ?',
      params.conversationId,
      params.phoneNumber ?? ''
    );

    let existing = rows[0];
    if (!existing && params.phoneNumber) {
      const clean = params.phoneNumber.replace(/\D/g, '');
      const allRows = await db.getAllAsync<ConversationRow>('SELECT * FROM conversations');
      existing = allRows.find((r) => {
        if (!r.phoneNumber) return false;
        const rClean = r.phoneNumber.replace(/\D/g, '');
        return (
          rClean === clean ||
          (rClean.length >= 10 && clean.length >= 10 && rClean.slice(-10) === clean.slice(-10))
        );
      })!;
    }

    const isOutgoing = params.isOutgoing ?? true;
    const deliveryStatus = params.status ?? (isOutgoing ? 'pending' : 'delivered');

    let updated: ConversationSummary;

    if (existing) {
      const shouldIncrement = !isOutgoing && params.incrementUnread !== false;
      const newUnreadCount = shouldIncrement
        ? (existing.unreadCount || 0) + 1
        : isOutgoing
        ? 0
        : existing.unreadCount;

      await db.runAsync(
        `UPDATE conversations SET
          lastMessage = ?,
          lastMessageTime = ?,
          rawTimestamp = ?,
          isOutgoing = ?,
          deliveryStatus = ?,
          unreadCount = ?
        WHERE id = ?`,
        params.message,
        formattedTime,
        now,
        isOutgoing ? 1 : 0,
        deliveryStatus,
        newUnreadCount,
        existing.id
      );

      updated = {
        ...mapRowToConversation(existing),
        lastMessage: params.message,
        lastMessageTime: formattedTime,
        rawTimestamp: now,
        isOutgoing,
        deliveryStatus,
        unreadCount: newUnreadCount,
      };
    } else {
      const cleanNumber = params.phoneNumber?.replace(/\D/g, '') || '';
      const formattedNum =
        cleanNumber.length === 10
          ? `+91 ${cleanNumber.slice(0, 4)} ${cleanNumber.slice(4)}`
          : params.phoneNumber || params.conversationId;

      const name = params.name || formattedNum;
      const initials = name
        ? name
            .trim()
            .split(' ')
            .map((p) => p[0])
            .slice(0, 2)
            .join('')
            .toUpperCase()
        : '??';

      const initialUnreadCount = isOutgoing
        ? 0
        : params.incrementUnread !== false
        ? 1
        : 0;

      await db.runAsync(
        `INSERT INTO conversations (
          id, name, phoneNumber, avatarUri, avatarInitials, isOnline, isMuted, isEncrypted,
          lastMessage, lastMessageTime, rawTimestamp, unreadCount, isOutgoing, deliveryStatus
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = COALESCE(excluded.name, conversations.name),
          lastMessage = excluded.lastMessage,
          lastMessageTime = excluded.lastMessageTime,
          rawTimestamp = excluded.rawTimestamp,
          unreadCount = conversations.unreadCount + excluded.unreadCount,
          isOutgoing = excluded.isOutgoing,
          deliveryStatus = excluded.deliveryStatus`,
        params.conversationId,
        name,
        params.phoneNumber ?? formattedNum,
        null,
        initials,
        0,
        0,
        1,
        params.message,
        formattedTime,
        now,
        initialUnreadCount,
        isOutgoing ? 1 : 0,
        deliveryStatus
      );

      updated = {
        id: params.conversationId,
        name,
        phoneNumber: params.phoneNumber ?? formattedNum,
        avatarInitials: initials,
        lastMessage: params.message,
        lastMessageTime: formattedTime,
        rawTimestamp: now,
        unreadCount: initialUnreadCount,
        isOutgoing,
        deliveryStatus,
        isEncrypted: true,
      };
    }

    notifyListeners();
    return updated;
  }

  /**
   * Updates delivery status for conversation's last message.
   */
  async updateDeliveryStatus(conversationId: string, status: MessageDeliveryStatus): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE conversations SET deliveryStatus = ? WHERE id = ? OR id = ?`,
      status,
      conversationId,
      `conv_${conversationId.replace(/\D/g, '')}`
    );
    notifyListeners();
  }

  /**
   * Marks all messages in conversation as read (sets unreadCount to 0).
   */
  async markAsRead(conversationId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE conversations SET unreadCount = 0 WHERE id = ? OR id = ?`,
      conversationId,
      `conv_${conversationId.replace(/\D/g, '')}`
    );
    notifyListeners();
  }

  /**
   * Updates avatar metadata for a conversation.
   */
  async updateAvatar(phoneNumberOrId: string, avatarKind?: string, avatarValue?: string): Promise<void> {
    const db = await getDatabase();
    const clean = phoneNumberOrId.replace(/\D/g, '');
    const last10 = clean.length >= 10 ? clean.slice(-10) : clean;
    await db.runAsync(
      `UPDATE conversations SET
        avatarKind = COALESCE(?, avatarKind),
        avatarValue = COALESCE(?, avatarValue)
       WHERE id = ? OR phoneNumber = ? OR (phoneNumber IS NOT NULL AND REPLACE(REPLACE(phoneNumber, '+', ''), ' ', '') LIKE '%' || ?)`,
      avatarKind ?? null,
      avatarValue ?? null,
      phoneNumberOrId,
      phoneNumberOrId,
      last10
    );
    notifyListeners();
  }

  /**
   * Subscribes to conversation changes.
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

export const conversationsRepository = new ConversationsRepository();
