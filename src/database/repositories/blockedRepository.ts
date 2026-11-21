import { getDatabase } from '../db';
import { apiClient } from '../../services/api/client';

export interface BlockedContactItem {
  phoneNumber: string;
  name: string;
  avatarUri?: string;
  avatarInitials?: string;
}

export interface IBlockedRepository {
  isBlocked(phoneNumber: string): Promise<boolean>;
  block(phoneNumber: string): Promise<void>;
  unblock(phoneNumber: string): Promise<void>;
  getBlockedNumbers(): Promise<string[]>;
  getBlockedDetails(): Promise<BlockedContactItem[]>;
  syncWithServer(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

interface BlockedRow {
  phoneNumber: string;
  createdAt: string;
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

function cleanDigits(num: string): string {
  return num.replace(/\D/g, '');
}

/**
 * SQLite-backed Blocked Contacts Repository
 * Keeps local SQLite `blocked` table in sync with `/v1/blocks` REST endpoints.
 */
class BlockedRepository implements IBlockedRepository {
  /**
   * Checks if a phone number is currently blocked.
   */
  async isBlocked(phoneNumber: string): Promise<boolean> {
    const clean = cleanDigits(phoneNumber);
    if (!clean) return false;

    const db = await getDatabase();
    const rows = await db.getAllAsync<BlockedRow>('SELECT phoneNumber FROM blocked');

    return rows.some((r) => {
      const rClean = cleanDigits(r.phoneNumber);
      return (
        rClean === clean ||
        (rClean.length >= 10 && clean.length >= 10 && rClean.slice(-10) === clean.slice(-10))
      );
    });
  }

  /**
   * Blocks a phone number locally in SQLite and notifies backend PUT /v1/blocks/:number.
   */
  async block(phoneNumber: string): Promise<void> {
    const clean = cleanDigits(phoneNumber);
    if (!clean) return;

    const db = await getDatabase();
    await db.runAsync(
      'INSERT OR REPLACE INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
      phoneNumber,
      new Date().toISOString()
    );

    notifyListeners();

    // Sync with backend asynchronously
    try {
      await apiClient(`/v1/blocks/${encodeURIComponent(phoneNumber)}`, {
        method: 'PUT',
      });
    } catch {
      // Offline or network error: will sync on reconnect
    }
  }

  /**
   * Unblocks a phone number. Calls DELETE /v1/blocks/:number on backend first.
   * If the server call fails, throws an error to preserve local consistency (no local-only unblock).
   */
  async unblock(phoneNumber: string): Promise<void> {
    const clean = cleanDigits(phoneNumber);
    if (!clean) return;

    // Call backend first to guarantee server and local consistency
    await apiClient(`/v1/blocks/${encodeURIComponent(phoneNumber)}`, {
      method: 'DELETE',
    });

    const db = await getDatabase();
    const rows = await db.getAllAsync<BlockedRow>('SELECT phoneNumber FROM blocked');

    const matching = rows.filter((r) => {
      const rClean = cleanDigits(r.phoneNumber);
      return (
        rClean === clean ||
        (rClean.length >= 10 && clean.length >= 10 && rClean.slice(-10) === clean.slice(-10))
      );
    });

    for (const match of matching) {
      await db.runAsync('DELETE FROM blocked WHERE phoneNumber = ?', match.phoneNumber);
    }

    notifyListeners();
  }

  /**
   * Returns list of all blocked numbers from SQLite.
   */
  async getBlockedNumbers(): Promise<string[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<BlockedRow>('SELECT phoneNumber FROM blocked ORDER BY createdAt DESC');
    return rows.map((r) => r.phoneNumber);
  }

  /**
   * Returns list of blocked contacts enriched with local contact information (name, avatar).
   */
  async getBlockedDetails(): Promise<BlockedContactItem[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<BlockedRow>('SELECT phoneNumber FROM blocked ORDER BY createdAt DESC');

    const results: BlockedContactItem[] = [];
    for (const row of rows) {
      const clean = cleanDigits(row.phoneNumber);
      let name = row.phoneNumber;
      let avatarUri: string | undefined;
      let avatarInitials: string | undefined;

      try {
        const contactRow = await db.getFirstAsync<{
          name: string;
          avatarUri?: string;
          avatarInitials?: string;
        }>(
          'SELECT name, avatarUri, avatarInitials FROM contacts WHERE phoneNumber = ?',
          row.phoneNumber
        );

        if (contactRow && contactRow.name) {
          name = contactRow.name;
          avatarUri = contactRow.avatarUri || undefined;
          avatarInitials = contactRow.avatarInitials || undefined;
        } else if (clean.length === 10) {
          name = `+91 ${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
        }
      } catch {
        // Fallback to number
      }

      if (!avatarInitials) {
        const parts = name.trim().split(' ');
        avatarInitials = (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : name.slice(0, 2)).toUpperCase();
      }

      results.push({
        phoneNumber: row.phoneNumber,
        name,
        avatarUri,
        avatarInitials,
      });
    }

    return results;
  }

  /**
   * Syncs local SQLite blocked table with server's GET /v1/blocks list.
   */
  async syncWithServer(): Promise<void> {
    try {
      const response = await apiClient<{ blockedNumbers: string[] }>('/v1/blocks', {
        method: 'GET',
      });

      if (response && Array.isArray(response.blockedNumbers)) {
        const db = await getDatabase();
        for (const num of response.blockedNumbers) {
          await db.runAsync(
            'INSERT OR IGNORE INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
            num,
            new Date().toISOString()
          );
        }
        notifyListeners();
      }
    } catch {
      // Not authenticated or offline
    }
  }

  /**
   * Subscribes to changes in blocked list.
   */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  reset(): void {
    listeners.clear();
  }
}

export const blockedRepository = new BlockedRepository();
