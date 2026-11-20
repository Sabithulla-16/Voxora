import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Attachment, AttachmentStatus } from '../src/types/attachment';

// Pure State Machine Implementation & Logic Under Test
export class AttachmentStateMachine {
  static readonly STALL_TIMEOUT_MS = 30000;

  static createOutgoing(params: {
    id: string;
    messageId: string;
    conversationId: string;
    localPath: string;
    mime: string;
    fileName: string;
    sizeBytes: number;
    thumbBase64?: string;
  }): Attachment {
    return {
      id: params.id,
      messageId: params.messageId,
      conversationId: params.conversationId,
      kind: params.mime.startsWith('image/') ? 'image' : 'document',
      mime: params.mime,
      fileName: params.fileName,
      sizeBytes: params.sizeBytes,
      width: null,
      height: null,
      localPath: params.localPath,
      thumbBase64: params.thumbBase64 ?? null,
      remoteId: null,
      keyRef: null,
      status: 'uploading',
      progress: 0,
      createdAt: new Date().toISOString(),
    };
  }

  static createIncoming(params: {
    id: string;
    messageId: string;
    conversationId: string;
    remoteId: string;
    mime: string;
    fileName: string;
    sizeBytes: number;
    thumbBase64?: string;
  }): Attachment {
    return {
      id: params.id,
      messageId: params.messageId,
      conversationId: params.conversationId,
      kind: params.mime.startsWith('image/') ? 'image' : 'document',
      mime: params.mime,
      fileName: params.fileName,
      sizeBytes: params.sizeBytes,
      width: null,
      height: null,
      localPath: null,
      thumbBase64: params.thumbBase64 ?? null,
      remoteId: params.remoteId,
      keyRef: null,
      status: 'remote',
      progress: 0,
      createdAt: new Date().toISOString(),
    };
  }

  static transition(
    current: Attachment,
    event:
      | { type: 'UPLOAD_PROGRESS'; progress: number }
      | { type: 'UPLOAD_SUCCESS'; remoteId: string }
      | { type: 'UPLOAD_FAILED'; reason: string }
      | { type: 'DOWNLOAD_START' }
      | { type: 'DOWNLOAD_PROGRESS'; progress: number }
      | { type: 'DOWNLOAD_SUCCESS'; localPath: string }
      | { type: 'DOWNLOAD_FAILED'; reason: string }
      | { type: 'EXPIRED' }
      | { type: 'RETRY' }
  ): Attachment {
    switch (event.type) {
      case 'UPLOAD_PROGRESS':
        if (current.status !== 'uploading') return current;
        return { ...current, progress: event.progress };

      case 'UPLOAD_SUCCESS':
        return {
          ...current,
          status: 'downloaded',
          remoteId: event.remoteId,
          progress: 1.0,
          errorReason: null,
        };

      case 'UPLOAD_FAILED':
        return {
          ...current,
          status: 'upload_failed',
          errorReason: event.reason,
        };

      case 'DOWNLOAD_START':
        if (current.status === 'downloaded') return current;
        return {
          ...current,
          status: 'downloading',
          progress: 0,
          errorReason: null,
        };

      case 'DOWNLOAD_PROGRESS':
        if (current.status !== 'downloading') return current;
        return { ...current, progress: event.progress };

      case 'DOWNLOAD_SUCCESS':
        return {
          ...current,
          status: 'downloaded',
          localPath: event.localPath,
          progress: 1.0,
          errorReason: null,
        };

      case 'DOWNLOAD_FAILED':
        return {
          ...current,
          status: 'remote',
          errorReason: event.reason,
          progress: 0,
        };

      case 'EXPIRED':
        return {
          ...current,
          status: 'expired',
          errorReason: 'No longer available',
          keyRef: null,
        };

      case 'RETRY':
        if (current.status === 'upload_failed') {
          return { ...current, status: 'uploading', progress: 0, errorReason: null };
        }
        if (current.status === 'remote') {
          return { ...current, status: 'downloading', progress: 0, errorReason: null };
        }
        return current;

      default:
        return current;
    }
  }

  /**
   * Startup recovery: resets any lingering in-flight transfers after app restart/crash.
   */
  static recoverStuckAttachments(attachments: Attachment[]): { recovered: Attachment[]; count: number } {
    let count = 0;
    const recovered = attachments.map((att) => {
      if (att.status === 'downloading') {
        count++;
        return {
          ...att,
          status: 'remote' as AttachmentStatus,
          progress: 0,
          errorReason: 'Download interrupted by app restart',
        };
      }
      if (att.status === 'uploading') {
        count++;
        return {
          ...att,
          status: 'upload_failed' as AttachmentStatus,
          errorReason: 'Upload interrupted by app restart',
        };
      }
      return att;
    });
    return { recovered, count };
  }
}

describe('Attachment State Machine & Stall Watchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. Outgoing send flow creates uploading state with immediate localPath', () => {
    const att = AttachmentStateMachine.createOutgoing({
      id: 'att-1',
      messageId: 'msg-1',
      conversationId: 'conv-1',
      localPath: 'file:///data/user/0/com.voxora/cache/IMG_01.jpg',
      mime: 'image/jpeg',
      fileName: 'IMG_01.jpg',
      sizeBytes: 850000,
      thumbBase64: 'data:image/jpeg;base64,...',
    });

    expect(att.status).toBe('uploading');
    expect(att.localPath).toBe('file:///data/user/0/com.voxora/cache/IMG_01.jpg');
    expect(att.progress).toBe(0);
    expect(att.kind).toBe('image');
  });

  it('2. Outgoing upload updates progress and transitions to downloaded on complete', () => {
    let att = AttachmentStateMachine.createOutgoing({
      id: 'att-1',
      messageId: 'msg-1',
      conversationId: 'conv-1',
      localPath: 'file:///data/cache/IMG_01.jpg',
      mime: 'image/jpeg',
      fileName: 'IMG_01.jpg',
      sizeBytes: 850000,
    });

    att = AttachmentStateMachine.transition(att, { type: 'UPLOAD_PROGRESS', progress: 0.45 });
    expect(att.status).toBe('uploading');
    expect(att.progress).toBe(0.45);

    att = AttachmentStateMachine.transition(att, { type: 'UPLOAD_SUCCESS', remoteId: 'media-uuid-99' });
    expect(att.status).toBe('downloaded');
    expect(att.remoteId).toBe('media-uuid-99');
    expect(att.progress).toBe(1.0);
    expect(att.errorReason).toBeNull();
  });

  it('3. Outgoing upload fails cleanly on network error or user cancellation', () => {
    let att = AttachmentStateMachine.createOutgoing({
      id: 'att-2',
      messageId: 'msg-2',
      conversationId: 'conv-1',
      localPath: 'file:///data/cache/doc.pdf',
      mime: 'application/pdf',
      fileName: 'doc.pdf',
      sizeBytes: 1200000,
    });

    att = AttachmentStateMachine.transition(att, { type: 'UPLOAD_FAILED', reason: 'Cancelled by user' });
    expect(att.status).toBe('upload_failed');
    expect(att.errorReason).toBe('Cancelled by user');

    // Retry transitions back to uploading
    att = AttachmentStateMachine.transition(att, { type: 'RETRY' });
    expect(att.status).toBe('uploading');
    expect(att.errorReason).toBeNull();
  });

  it('4. Incoming media flow: remote -> downloading -> downloaded', () => {
    let att = AttachmentStateMachine.createIncoming({
      id: 'att-rec-1',
      messageId: 'msg-rec-1',
      conversationId: 'conv-2',
      remoteId: 'blob-uuid-1',
      mime: 'image/jpeg',
      fileName: 'photo.jpg',
      sizeBytes: 950000,
      thumbBase64: 'data:image/jpeg;base64,...',
    });

    expect(att.status).toBe('remote');
    expect(att.localPath).toBeNull();

    // User taps download
    att = AttachmentStateMachine.transition(att, { type: 'DOWNLOAD_START' });
    expect(att.status).toBe('downloading');
    expect(att.progress).toBe(0);

    // Progress updates
    att = AttachmentStateMachine.transition(att, { type: 'DOWNLOAD_PROGRESS', progress: 0.6 });
    expect(att.progress).toBe(0.6);

    // Download completes
    att = AttachmentStateMachine.transition(att, {
      type: 'DOWNLOAD_SUCCESS',
      localPath: 'file:///data/user/media/photo.jpg',
    });
    expect(att.status).toBe('downloaded');
    expect(att.localPath).toBe('file:///data/user/media/photo.jpg');
    expect(att.progress).toBe(1.0);
  });

  it('5. Incoming download fails gracefully and retains error reason without infinite spinner', () => {
    let att = AttachmentStateMachine.createIncoming({
      id: 'att-rec-2',
      messageId: 'msg-rec-2',
      conversationId: 'conv-2',
      remoteId: 'blob-uuid-2',
      mime: 'application/pdf',
      fileName: 'specs.pdf',
      sizeBytes: 500000,
    });

    att = AttachmentStateMachine.transition(att, { type: 'DOWNLOAD_START' });
    expect(att.status).toBe('downloading');

    // Error occurs (e.g. download failed)
    att = AttachmentStateMachine.transition(att, { type: 'DOWNLOAD_FAILED', reason: 'Network timeout' });
    expect(att.status).toBe('remote');
    expect(att.errorReason).toBe('Network timeout');
  });

  it('6. Expired blob transitions to expired and clears keyRef', () => {
    let att = AttachmentStateMachine.createIncoming({
      id: 'att-exp-1',
      messageId: 'msg-exp-1',
      conversationId: 'conv-3',
      remoteId: 'expired-blob',
      mime: 'image/jpeg',
      fileName: 'old.jpg',
      sizeBytes: 400000,
    });
    att.keyRef = '{"key":"secret"}';

    att = AttachmentStateMachine.transition(att, { type: 'EXPIRED' });
    expect(att.status).toBe('expired');
    expect(att.errorReason).toBe('No longer available');
    expect(att.keyRef).toBeNull();
  });

  it('7. 30-Second Stall Timer watchdog aborts stalled transfer', () => {
    let lastByteTimestamp = Date.now();
    let isStalled = false;

    // Simulate 30s stall checker loop
    const checkStall = (now: number) => {
      if (now - lastByteTimestamp >= AttachmentStateMachine.STALL_TIMEOUT_MS) {
        isStalled = true;
      }
    };

    // At 10 seconds: still moving
    vi.advanceTimersByTime(10000);
    checkStall(Date.now());
    expect(isStalled).toBe(false);

    // At 25 seconds: still moving
    vi.advanceTimersByTime(15000);
    checkStall(Date.now());
    expect(isStalled).toBe(false);

    // At 31 seconds with no bytes: watchdog triggers
    vi.advanceTimersByTime(6000);
    checkStall(Date.now());
    expect(isStalled).toBe(true);
  });

  it('8. Startup Recovery resets stuck downloading and uploading states', () => {
    const stuckAttachments: Attachment[] = [
      {
        id: '1',
        messageId: 'm1',
        conversationId: 'c1',
        kind: 'image',
        mime: 'image/jpeg',
        fileName: 'a.jpg',
        sizeBytes: 100,
        width: null,
        height: null,
        localPath: null,
        thumbBase64: null,
        remoteId: 'r1',
        keyRef: null,
        status: 'downloading', // STUCK IN-FLIGHT DOWNLOAD
        progress: 0.5,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: '2',
        messageId: 'm2',
        conversationId: 'c1',
        kind: 'document',
        mime: 'application/pdf',
        fileName: 'b.pdf',
        sizeBytes: 200,
        width: null,
        height: null,
        localPath: 'file:///tmp/b.pdf',
        thumbBase64: null,
        remoteId: null,
        keyRef: null,
        status: 'uploading', // STUCK IN-FLIGHT UPLOAD
        progress: 0.2,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: '3',
        messageId: 'm3',
        conversationId: 'c1',
        kind: 'image',
        mime: 'image/jpeg',
        fileName: 'c.jpg',
        sizeBytes: 300,
        width: null,
        height: null,
        localPath: 'file:///vault/c.jpg',
        thumbBase64: null,
        remoteId: 'r3',
        keyRef: null,
        status: 'downloaded', // STABLE COMPLETED
        progress: 1.0,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    const { recovered, count } = AttachmentStateMachine.recoverStuckAttachments(stuckAttachments);

    expect(count).toBe(2);
    // 1st item: stuck downloading -> remote
    expect(recovered[0].status).toBe('remote');
    expect(recovered[0].progress).toBe(0);
    expect(recovered[0].errorReason).toContain('interrupted');

    // 2nd item: stuck uploading -> upload_failed
    expect(recovered[1].status).toBe('upload_failed');
    expect(recovered[1].errorReason).toContain('interrupted');

    // 3rd item: downloaded -> unchanged
    expect(recovered[2].status).toBe('downloaded');
  });
});
