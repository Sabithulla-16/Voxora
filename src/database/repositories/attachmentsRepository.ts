import { Attachment, AttachmentStatus } from '../../types/attachment';
import { getDatabase } from '../db';

export interface IAttachmentsRepository {
  createAttachment(attachment: Attachment): Promise<Attachment>;
  getAttachmentById(id: string): Promise<Attachment | null>;
  getAttachmentByMessageId(messageId: string): Promise<Attachment | null>;
  getAttachmentsForConversation(conversationId: string): Promise<Attachment[]>;
  updateAttachment(id: string, updates: Partial<Attachment>): Promise<void>;
  updateProgress(id: string, progress: number): Promise<void>;
  deleteAttachment(id: string): Promise<void>;
  recoverStuckAttachments(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

interface AttachmentRow {
  id: string;
  messageId: string;
  conversationId: string;
  kind: string;
  mime: string;
  fileName: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  waveform?: string | null;
  isListened?: number | null;
  localPath?: string | null;
  thumbBase64?: string | null;
  remoteId?: string | null;
  keyRef?: string | null;
  status: string;
  progress: number;
  errorReason?: string | null;
  createdAt: string;
}

function mapRowToAttachment(row: AttachmentRow): Attachment {
  let parsedWaveform: number[] | null = null;
  if (row.waveform) {
    try {
      parsedWaveform = JSON.parse(row.waveform);
    } catch {}
  }
  return {
    id: row.id,
    messageId: row.messageId,
    conversationId: row.conversationId,
    kind: row.kind as any,
    mime: row.mime,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    width: row.width ?? null,
    height: row.height ?? null,
    durationMs: row.durationMs ?? null,
    waveform: parsedWaveform,
    isListened: Boolean(row.isListened),
    localPath: row.localPath ?? null,
    thumbBase64: row.thumbBase64 ?? null,
    remoteId: row.remoteId ?? null,
    keyRef: row.keyRef ?? null,
    status: row.status as AttachmentStatus,
    progress: row.progress ?? 0,
    errorReason: row.errorReason ?? null,
    createdAt: row.createdAt,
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

class AttachmentsRepository implements IAttachmentsRepository {
  async createAttachment(attachment: Attachment): Promise<Attachment> {
    const db = await getDatabase();
    // Prevent duplicate attachment rows for the same messageId
    await db.runAsync(
      'DELETE FROM attachments WHERE messageId = ? AND id != ?',
      attachment.messageId,
      attachment.id
    );

    await db.runAsync(
      `INSERT OR REPLACE INTO attachments (
        id, messageId, conversationId, kind, mime, fileName,
        sizeBytes, width, height, durationMs, waveform, isListened, localPath, thumbBase64,
        remoteId, keyRef, status, progress, errorReason, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      attachment.id,
      attachment.messageId,
      attachment.conversationId,
      attachment.kind,
      attachment.mime,
      attachment.fileName,
      attachment.sizeBytes,
      attachment.width ?? null,
      attachment.height ?? null,
      attachment.durationMs ?? null,
      attachment.waveform ? JSON.stringify(attachment.waveform) : null,
      attachment.isListened ? 1 : 0,
      attachment.localPath ?? null,
      attachment.thumbBase64 ?? null,
      attachment.remoteId ?? null,
      attachment.keyRef ?? null,
      attachment.status,
      attachment.progress ?? 0,
      attachment.errorReason ?? null,
      attachment.createdAt
    );
    notifyListeners();
    return attachment;
  }

  async getAttachmentById(id: string): Promise<Attachment | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<AttachmentRow>(
      'SELECT * FROM attachments WHERE id = ?',
      id
    );
    return row ? mapRowToAttachment(row) : null;
  }

  async getAttachmentByMessageId(messageId: string): Promise<Attachment | null> {
    const db = await getDatabase();
    // Prioritize downloaded attachments over un-downloaded or duplicate rows
    const row = await db.getFirstAsync<AttachmentRow>(
      `SELECT * FROM attachments WHERE messageId = ? 
       ORDER BY CASE WHEN status = 'downloaded' THEN 1 ELSE 0 END DESC, rowid DESC`,
      messageId
    );
    return row ? mapRowToAttachment(row) : null;
  }

  async getAttachmentsForConversation(conversationId: string): Promise<Attachment[]> {
    const db = await getDatabase();
    // Prioritize downloaded attachments first, followed by newest records
    const rows = await db.getAllAsync<AttachmentRow>(
      `SELECT * FROM attachments WHERE conversationId = ? 
       ORDER BY CASE WHEN status = 'downloaded' AND localPath IS NOT NULL THEN 0 ELSE 1 END ASC, rowid DESC`,
      conversationId
    );
    return rows.map(mapRowToAttachment);
  }

  async updateAttachment(id: string, updates: Partial<Attachment>): Promise<void> {
    const db = await getDatabase();
    const fields: string[] = [];
    const values: any[] = [];

    for (const [key, val] of Object.entries(updates)) {
      if (key === 'id') continue;
      fields.push(`${key} = ?`);
      if (key === 'waveform' && Array.isArray(val)) {
        values.push(JSON.stringify(val));
      } else if (key === 'isListened' && typeof val === 'boolean') {
        values.push(val ? 1 : 0);
      } else {
        values.push(val === undefined ? null : val);
      }
    }

    if (fields.length === 0) return;

    values.push(id);
    await db.runAsync(
      `UPDATE attachments SET ${fields.join(', ')} WHERE id = ?`,
      ...values
    );
    notifyListeners();
  }

  async updateProgress(id: string, progress: number): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE attachments SET progress = ? WHERE id = ?',
      progress,
      id
    );
    notifyListeners();
  }

  async deleteAttachment(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM attachments WHERE id = ?', id);
    notifyListeners();
  }

  async recoverStuckAttachments(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE attachments SET status = 'remote', progress = 0, errorReason = 'Interrupted' WHERE status = 'downloading'`
    );
    await db.runAsync(
      `UPDATE attachments SET status = 'upload_failed', progress = 0, errorReason = 'Upload interrupted' WHERE status = 'uploading'`
    );
    notifyListeners();
  }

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

export const attachmentsRepository = new AttachmentsRepository();
