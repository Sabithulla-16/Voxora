import { getDatabase } from '../db';
import { CallRecord, CallDirection, CallKind, CallOutcome } from '../../types/call';

export interface ICallsRepository {
  addCall(record: CallRecord): Promise<void>;
  updateCall(callId: string, updates: Partial<CallRecord>): Promise<void>;
  getCalls(filter?: 'all' | 'missed' | 'incoming' | 'outgoing', query?: string): Promise<CallRecord[]>;
  getCallsForContact(phoneNumber: string): Promise<CallRecord[]>;
  deleteCall(id: string): Promise<boolean>;
  clearHistoryForContact(phoneNumber: string): Promise<boolean>;
  clearAllHistory(): Promise<boolean>;
  subscribe(listener: () => void): () => void;
}

interface CallRow {
  id: string;
  callId: string;
  phoneNumber: string;
  direction: string;
  kind: string;
  startedAt: string;
  connectedAt?: string | null;
  endedAt?: string | null;
  outcome: string;
  duration: number;
}

function mapRowToCall(row: CallRow): CallRecord {
  return {
    id: row.id,
    callId: row.callId,
    phoneNumber: row.phoneNumber,
    direction: row.direction as CallDirection,
    kind: row.kind as CallKind,
    startedAt: row.startedAt,
    connectedAt: row.connectedAt ?? null,
    endedAt: row.endedAt ?? null,
    outcome: row.outcome as CallOutcome,
    duration: Number(row.duration) || 0,
  };
}

class CallsRepository implements ICallsRepository {
  private listeners = new Set<() => void>();

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {
        // ignore
      }
    });
  }

  public async addCall(record: CallRecord): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT OR REPLACE INTO calls (
        id, callId, phoneNumber, direction, kind, startedAt, connectedAt, endedAt, outcome, duration
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      record.id,
      record.callId,
      record.phoneNumber,
      record.direction,
      record.kind,
      record.startedAt,
      record.connectedAt ?? null,
      record.endedAt ?? null,
      record.outcome,
      record.duration
    );
    this.notify();
  }

  public async getCallByCallId(callId: string): Promise<CallRecord | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>('SELECT * FROM calls WHERE callId = ? LIMIT 1', callId);
    if (!row) return null;
    return {
      id: row.id,
      callId: row.callId,
      phoneNumber: row.phoneNumber,
      direction: row.direction,
      kind: row.kind,
      startedAt: row.startedAt,
      connectedAt: row.connectedAt,
      endedAt: row.endedAt,
      outcome: row.outcome,
      duration: row.duration,
    };
  }

  public async updateCall(callId: string, updates: Partial<CallRecord>): Promise<void> {
    const db = await getDatabase();
    const setClauses: string[] = [];
    const values: any[] = [];

    if (updates.connectedAt !== undefined) {
      setClauses.push('connectedAt = ?');
      values.push(updates.connectedAt);
    }
    if (updates.endedAt !== undefined) {
      setClauses.push('endedAt = ?');
      values.push(updates.endedAt);
    }
    if (updates.outcome !== undefined) {
      setClauses.push('outcome = ?');
      values.push(updates.outcome);
    }
    if (updates.duration !== undefined) {
      setClauses.push('duration = ?');
      values.push(updates.duration);
    }

    if (setClauses.length === 0) return;

    values.push(callId);
    await db.runAsync(
      `UPDATE calls SET ${setClauses.join(', ')} WHERE callId = ?`,
      ...values
    );
    this.notify();
  }

  public async getCalls(filter?: 'all' | 'missed' | 'incoming' | 'outgoing', query?: string): Promise<CallRecord[]> {
    const db = await getDatabase();
    let sql = 'SELECT * FROM calls WHERE 1=1';
    const params: any[] = [];

    if (filter === 'missed') {
      sql += " AND (outcome = 'missed' OR outcome = 'busy')";
    } else if (filter === 'incoming') {
      sql += " AND direction = 'incoming'";
    } else if (filter === 'outgoing') {
      sql += " AND direction = 'outgoing'";
    }

    if (query && query.trim().length > 0) {
      sql += ' AND phoneNumber LIKE ?';
      params.push(`%${query.trim()}%`);
    }

    sql += ' ORDER BY startedAt DESC';

    const rows = await db.getAllAsync<CallRow>(sql, ...params);
    return rows.map(mapRowToCall);
  }

  public async getCallsForContact(phoneNumber: string): Promise<CallRecord[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<CallRow>(
      'SELECT * FROM calls WHERE phoneNumber = ? ORDER BY startedAt DESC',
      phoneNumber
    );
    return rows.map(mapRowToCall);
  }

  public async deleteCall(id: string): Promise<boolean> {
    const db = await getDatabase();
    const res = await db.runAsync('DELETE FROM calls WHERE id = ? OR callId = ?', id, id);
    if (res.changes > 0) {
      this.notify();
      return true;
    }
    return false;
  }

  public async clearHistoryForContact(phoneNumber: string): Promise<boolean> {
    const db = await getDatabase();
    const res = await db.runAsync('DELETE FROM calls WHERE phoneNumber = ?', phoneNumber);
    if (res.changes > 0) {
      this.notify();
      return true;
    }
    return false;
  }

  public async clearAllHistory(): Promise<boolean> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM calls');
    this.notify();
    return true;
  }
}

export const callsRepository = new CallsRepository();
