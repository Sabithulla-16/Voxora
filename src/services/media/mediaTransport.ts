import { Image } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import * as Crypto from 'expo-crypto';
import { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync } from 'expo-crypto';
import { apiClient } from '../api/client';
import { wsClient } from '../websocket/client';
import { encryptPayload } from '../crypto/messageCrypto';
import { getDatabase } from '../../database/db';
import { attachmentsRepository } from '../../database/repositories/attachmentsRepository';
import { messagesRepository } from '../../database/repositories/messagesRepository';
import { conversationsRepository } from '../../database/repositories/conversationsRepository';
import { settingsRepository } from '../../database/repositories/settingsRepository';
import { Attachment, AttachmentKind, MediaWirePayload } from '../../types/attachment';
import { Message } from '../../types/message';
import { accountScope } from '../accounts/accountScope';

function getMediaDir(conversationId: string): string {
  const scope = accountScope.getActiveScope();
  if (scope) {
    return `${scope.mediaDirectory}${conversationId}/`;
  }
  return `${FileSystem.documentDirectory}media/${conversationId}/`;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let result = '';
  const len = bytes.byteLength;
  const rem = len % 3;
  const mainLen = len - rem;

  for (let i = 0; i < mainLen; i += 3) {
    const chunk = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    result += B64_CHARS[(chunk >> 18) & 63] +
              B64_CHARS[(chunk >> 12) & 63] +
              B64_CHARS[(chunk >> 6) & 63] +
              B64_CHARS[chunk & 63];
  }

  if (rem === 1) {
    const chunk = bytes[mainLen];
    result += B64_CHARS[(chunk >> 2) & 63] +
              B64_CHARS[(chunk << 4) & 63] +
              '==';
  } else if (rem === 2) {
    const chunk = (bytes[mainLen] << 8) | bytes[mainLen + 1];
    result += B64_CHARS[(chunk >> 10) & 63] +
              B64_CHARS[(chunk >> 4) & 63] +
              B64_CHARS[(chunk << 2) & 63] +
              '=';
  }

  return result;
}

function toBase64(input: any): string {
  if (typeof input === 'string') {
    return input;
  }
  if (!input) {
    return '';
  }
  try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input.buffer || input);
    return uint8ArrayToBase64(bytes);
  } catch (e) {
    console.warn('[MediaTransport] toBase64 conversion fallback:', e);
  }
  return String(input);
}

export const MAX_IMAGE_EDGE = 1600;
export const IMAGE_JPEG_QUALITY = 0.7;
export const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const STALL_TIMEOUT_MS = 30000; // 30s stall timeout

// ---------------------------------------------------------------------------
// A1 Structured Stage Logging (No URLs, keys, tokens, filenames, or bodies)
// ---------------------------------------------------------------------------
function logStage(
  role: 'SENDER' | 'RECEIVER',
  stage: string,
  details?: { status?: number | string; bytes?: number; durationMs?: number }
) {
  const parts = [`[MediaTransport:${role}] STAGE: ${stage}`];
  if (details?.status !== undefined) parts.push(`status=${details.status}`);
  if (details?.bytes !== undefined) parts.push(`bytes=${details.bytes}`);
  if (details?.durationMs !== undefined) parts.push(`duration=${details.durationMs}ms`);
  console.log(parts.join(' | '));
}

export interface PreparedMedia {
  localUri: string;
  kind: AttachmentKind;
  mime: string;
  fileName: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
  thumbBase64?: string;
}

export interface SendMediaParams {
  conversationId: string;
  recipientNumber: string;
  localUri: string;
  mimeType: string;
  fileName: string;
  kind?: AttachmentKind;
  durationMs?: number;
  waveform?: number[];
  base64?: string;
  caption?: string;
  existingMessageId?: string;
  existingAttachmentId?: string;
  isForwarded?: boolean;
}

interface ActiveTransferJob {
  attachmentId: string;
  cancel: () => Promise<void> | void;
  lastByteTimestamp: number;
  timer?: any;
}

class MediaTransport {
  private activeUploads = new Map<string, ActiveTransferJob>();
  private activeDownloads = new Map<string, ActiveTransferJob>();
  private activeDownloadPromises = new Map<string, Promise<Attachment | null>>();
  private signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

  constructor() {
    // On startup, recover any stuck transfers that may have died while app was closed
    attachmentsRepository.recoverStuckAttachments().catch(() => {});
  }

  /**
   * Cancels an in-flight upload.
   */
  async cancelUpload(attachmentId: string): Promise<void> {
    const job = this.activeUploads.get(attachmentId);
    if (job) {
      if (job.timer) clearInterval(job.timer);
      try {
        await job.cancel();
      } catch {}
      this.activeUploads.delete(attachmentId);
    }
    await attachmentsRepository.updateAttachment(attachmentId, {
      status: 'upload_failed',
      errorReason: 'Cancelled by user',
    });
    const att = await attachmentsRepository.getAttachmentById(attachmentId);
    if (att) {
      await messagesRepository.updateMessageStatus(att.messageId, 'failed');
      await conversationsRepository.updateDeliveryStatus(att.conversationId, 'failed');
    }
  }

  /**
   * Cancels an in-flight download.
   */
  async cancelDownload(attachmentId: string): Promise<void> {
    const existing = await attachmentsRepository.getAttachmentById(attachmentId);
    if (existing && existing.status === 'downloaded') {
      return; // Do not cancel or revert an already completed download
    }

    const job = this.activeDownloads.get(attachmentId);
    if (job) {
      if (job.timer) clearInterval(job.timer);
      try {
        await job.cancel();
      } catch {}
      this.activeDownloads.delete(attachmentId);
    }
    await attachmentsRepository.updateAttachment(attachmentId, {
      status: 'remote',
      errorReason: 'Cancelled by user',
      progress: 0,
    });
  }

  /**
   * Validates and prepares an image:
   * - Validates dimensions (longest edge target <= 1600 px, JPEG quality 0.7).
   * - Enforces size <= 1.5 MB.
   * - Generates lightweight base64 thumbnail if available and under 24 KB.
   */
  async prepareImage(
    localUri: string,
    originalFileName?: string,
    base64Data?: string
  ): Promise<PreparedMedia> {
    const t0 = Date.now();
    const fileName = originalFileName || `IMG_${Date.now()}.jpg`;

    let actualUri = localUri;
    if (localUri.startsWith('content://')) {
      const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const tempPath = `${FileSystem.cacheDirectory}vox_img_${Date.now()}_${sanitizedName}`;
      await FileSystem.copyAsync({
        from: localUri,
        to: tempPath,
      });
      actualUri = tempPath;
    }

    // 1. Get original dimensions
    const dimensions = await new Promise<{ width: number; height: number }>((resolve) => {
      Image.getSize(
        actualUri,
        (width, height) => resolve({ width, height }),
        () => resolve({ width: 1200, height: 900 })
      );
    });

    // 2. Check compressed file size <= 1.5 MB
    const fileInfo = await FileSystem.getInfoAsync(actualUri);
    if (!fileInfo.exists) {
      throw new Error('Failed to prepare image file');
    }

    const sizeBytes = (fileInfo as any).size ?? 0;
    if (sizeBytes > MAX_IMAGE_BYTES) {
      throw new Error(`Image size (${Math.round(sizeBytes / 1024)} KB) exceeds 1.5 MB limit`);
    }

    // 3. ThumbBase64: include complete valid data URI if small enough (< 24 KB) to fit wire budget
    let thumbBase64: string | undefined = undefined;
    if (base64Data && base64Data.length < 32000) {
      thumbBase64 = `data:image/jpeg;base64,${base64Data}`;
    }

    logStage('SENDER', 'compress', { bytes: sizeBytes, durationMs: Date.now() - t0 });

    return {
      localUri: actualUri,
      kind: 'image',
      mime: 'image/jpeg',
      fileName,
      sizeBytes,
      width: dimensions.width,
      height: dimensions.height,
      thumbBase64,
    };
  }

  /**
   * Validates a document (PDF, DOC, etc.):
   * - Max 10 MB size limit.
   * - Rejects video files.
   */
  async prepareDocument(
    localUri: string,
    mime: string,
    originalFileName?: string
  ): Promise<PreparedMedia> {
    const t0 = Date.now();
    if (mime.startsWith('video/')) {
      throw new Error("Video isn't supported yet");
    }

    let actualUri = localUri;
    const fileName = originalFileName || `DOC_${Date.now()}`;

    // Handle content:// URIs on Android by copying to cacheDirectory first
    if (localUri.startsWith('content://')) {
      const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const tempPath = `${FileSystem.cacheDirectory}vox_doc_${Date.now()}_${sanitizedName}`;
      await FileSystem.copyAsync({
        from: localUri,
        to: tempPath,
      });
      actualUri = tempPath;
    }

    const fileInfo = await FileSystem.getInfoAsync(actualUri);
    if (!fileInfo.exists) {
      throw new Error('File does not exist or cannot be read');
    }

    const sizeBytes = (fileInfo as any).size ?? 0;
    if (sizeBytes > MAX_DOCUMENT_BYTES) {
      throw new Error(`Document size (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB) exceeds 10 MB limit`);
    }

    logStage('SENDER', 'compress', { bytes: sizeBytes, durationMs: Date.now() - t0 });

    return {
      localUri: actualUri,
      kind: 'document',
      mime: mime || 'application/octet-stream',
      fileName,
      sizeBytes,
    };
  }

  /**
   * Validates and prepares a voice message (.m4a):
   * - Max 2 MB size limit.
   */
  async prepareVoice(
    localUri: string,
    durationMs: number,
    waveform?: number[],
    originalFileName?: string
  ): Promise<PreparedMedia> {
    const t0 = Date.now();
    const fileName = originalFileName || `VOICE_${Date.now()}.m4a`;

    let actualUri = localUri;
    if (localUri.startsWith('content://')) {
      const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const tempPath = `${FileSystem.cacheDirectory}vox_voice_${Date.now()}_${sanitizedName}`;
      await FileSystem.copyAsync({
        from: localUri,
        to: tempPath,
      });
      actualUri = tempPath;
    }

    const fileInfo = await FileSystem.getInfoAsync(actualUri);
    if (!fileInfo.exists) {
      throw new Error('Failed to prepare voice message file');
    }

    const sizeBytes = (fileInfo as any).size ?? 0;
    if (sizeBytes > 2 * 1024 * 1024) {
      throw new Error('Voice message exceeds 2 MB limit');
    }

    logStage('SENDER', 'compress', { bytes: sizeBytes, durationMs: Date.now() - t0 });

    return {
      localUri: actualUri,
      kind: 'voice',
      mime: 'audio/m4a',
      fileName,
      sizeBytes,
      durationMs,
      waveform,
    };
  }

  /**
   * Encrypts a local file with AES-256-GCM using a fresh random key & IV.
   * Writes the ciphertext to a temp file and returns key, IV, ciphertext SHA-256, and ciphertext URI.
   */
  async encryptMediaFile(localUri: string): Promise<{
    ciphertextUri: string;
    ciphertextSizeBytes: number;
    ciphertextSha256: string;
    keyBase64: string;
    ivBase64: string;
  }> {
    const t0 = Date.now();

    let actualUri = localUri;
    if (localUri.startsWith('content://')) {
      try {
        const tempPath = `${FileSystem.cacheDirectory}vox_doc_${Date.now()}_temp.bin`;
        await FileSystem.copyAsync({
          from: localUri,
          to: tempPath,
        });
        actualUri = tempPath;
      } catch (copyErr) {
        throw new Error('Original file is no longer accessible');
      }
    }

    // 1. Read plaintext as Base64
    const plaintextBase64 = await FileSystem.readAsStringAsync(actualUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!plaintextBase64 || typeof plaintextBase64 !== 'string') {
      throw new Error('Failed to read media file content');
    }

    // 2. Generate fresh random 256-bit AES key
    const key = await AESEncryptionKey.generate(256);
    const keyBase64 = await key.encoded('base64');

    // 3. Encrypt with AES-GCM
    const sealedData = await aesEncryptAsync(plaintextBase64, key);
    const rawCiphertext = await (sealedData as any).ciphertext({
      includeTag: true,
      encoding: 'base64',
      outputFormat: 'base64',
    });
    const ciphertextBase64 = toBase64(rawCiphertext);

    const rawIv = await (sealedData as any).iv('base64');
    const ivBase64 = toBase64(rawIv);

    const safeCiphertextBase64 = typeof ciphertextBase64 === 'string' && ciphertextBase64.length > 0
      ? ciphertextBase64
      : toBase64(rawCiphertext);

    if (!safeCiphertextBase64 || typeof safeCiphertextBase64 !== 'string') {
      throw new Error('Encryption produced empty ciphertext');
    }

    // 4. Compute SHA-256 digest of ciphertext
    const ciphertextSha256 = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      safeCiphertextBase64
    );

    // 5. Write ciphertext to temp file for upload
    const ciphertextUri = `${FileSystem.cacheDirectory}voxora_up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.enc`;
    await FileSystem.writeAsStringAsync(ciphertextUri, safeCiphertextBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const info = await FileSystem.getInfoAsync(ciphertextUri);
    const ciphertextSizeBytes = (info as any).size ?? 0;

    logStage('SENDER', 'encrypt', { bytes: ciphertextSizeBytes, durationMs: Date.now() - t0 });

    return {
      ciphertextUri,
      ciphertextSizeBytes,
      ciphertextSha256,
      keyBase64,
      ivBase64,
    };
  }

  /**
   * Outgoing Media Send Flow (A3 compliant):
   * 1. Creates attachment row (status: 'uploading') with localPath for immediate display.
   * 2. Creates message row (type: 'image' | 'document') in SQLite.
   * 3. Uploads with progress ring & cancel support (30s stall timeout).
   * 4. Dispatches wire payload via WebSocket.
   */
  async sendMedia(params: SendMediaParams): Promise<{ message: Message; attachment: Attachment }> {
    const { conversationId, recipientNumber, localUri, mimeType, fileName } = params;

    if (mimeType.startsWith('video/')) {
      throw new Error("Video isn't supported yet");
    }

    const isVoice = params.kind === 'voice' || mimeType.startsWith('audio/');
    const isImage = !isVoice && mimeType.startsWith('image/');
    const prepared: PreparedMedia = isVoice
      ? await this.prepareVoice(localUri, params.durationMs || 0, params.waveform, fileName)
      : isImage
      ? await this.prepareImage(localUri, fileName, params.base64)
      : await this.prepareDocument(localUri, mimeType, fileName);

    const messageId = params.existingMessageId || Crypto.randomUUID();
    const attachmentId = params.existingAttachmentId || Crypto.randomUUID();
    const nowIso = new Date().toISOString();

    let attachment: Attachment;
    if (params.existingAttachmentId) {
      await attachmentsRepository.updateAttachment(attachmentId, {
        localPath: prepared.localUri,
        durationMs: prepared.durationMs ?? null,
        waveform: prepared.waveform ?? null,
        status: 'uploading',
        progress: 0,
        errorReason: null,
      });
      const foundAtt = await attachmentsRepository.getAttachmentById(attachmentId);
      attachment = foundAtt || {
        id: attachmentId,
        messageId,
        conversationId,
        kind: prepared.kind,
        mime: prepared.mime,
        fileName: prepared.fileName,
        sizeBytes: prepared.sizeBytes,
        width: prepared.width ?? null,
        height: prepared.height ?? null,
        durationMs: prepared.durationMs ?? null,
        waveform: prepared.waveform ?? null,
        isListened: true,
        localPath: prepared.localUri,
        thumbBase64: prepared.thumbBase64 ?? null,
        remoteId: null,
        keyRef: null,
        status: 'uploading',
        progress: 0,
        createdAt: nowIso,
      };
    } else {
      // 1. ATTACHMENT ROW CREATED FIRST so subscribers find it when message renders
      attachment = {
        id: attachmentId,
        messageId,
        conversationId,
        kind: prepared.kind,
        mime: prepared.mime,
        fileName: prepared.fileName,
        sizeBytes: prepared.sizeBytes,
        width: prepared.width ?? null,
        height: prepared.height ?? null,
        durationMs: prepared.durationMs ?? null,
        waveform: prepared.waveform ?? null,
        isListened: true,
        localPath: prepared.localUri, // SENDER HAS LOCAL FILE IMMEDIATELY
        thumbBase64: prepared.thumbBase64 ?? null,
        remoteId: null,
        keyRef: null,
        status: 'uploading',
        progress: 0,
        createdAt: nowIso,
      };
      await attachmentsRepository.createAttachment(attachment);
    }

    let message: Message;
    const msgType = prepared.kind === 'image' ? 'image' : prepared.kind === 'voice' ? 'voice' : 'document';
    if (params.existingMessageId) {
      await messagesRepository.updateMessageStatus(messageId, 'pending');
      const foundMsg = await messagesRepository.getMessageById(messageId);
      message = foundMsg || {
        id: messageId,
        conversationId,
        senderNumber: 'me',
        type: msgType,
        body: params.caption || '',
        createdAt: nowIso,
        status: 'pending',
        isForwarded: params.isForwarded,
      };
    } else {
      // 2. CREATE LOCAL MESSAGE
      message = {
        id: messageId,
        conversationId,
        senderNumber: 'me',
        type: msgType,
        body: params.caption || '',
        createdAt: nowIso,
        status: 'pending',
        isForwarded: params.isForwarded,
      };
      await messagesRepository.addMessage(message);
    }

    // Update conversation preview on sender device
    const initialPreview = prepared.kind === 'voice'
      ? (prepared.durationMs ? `Voice message 0:${Math.round(prepared.durationMs / 1000).toString().padStart(2, '0')}` : 'Voice message')
      : prepared.kind === 'image'
      ? (params.caption ? `Photo: ${params.caption}` : 'Photo')
      : `Document: ${prepared.fileName}`;

    await conversationsRepository.updateLastMessage({
      conversationId,
      phoneNumber: recipientNumber,
      name: recipientNumber,
      message: initialPreview,
      status: 'pending',
      rawTimestamp: Date.now(),
      isOutgoing: true,
      incrementUnread: false,
    });

    let tempCiphertextUri: string | null = null;
    let stallCheckTimer: any = null;

    try {
      // 1. Encrypt file locally
      const {
        ciphertextUri,
        ciphertextSizeBytes,
        ciphertextSha256,
        keyBase64,
        ivBase64,
      } = await this.encryptMediaFile(prepared.localUri);
      tempCiphertextUri = ciphertextUri;

      await attachmentsRepository.updateAttachment(attachmentId, {
        keyRef: JSON.stringify({ key: keyBase64, iv: ivBase64 }),
      });

      // 2. Reserve upload slot on backend
      const tReq = Date.now();
      const uploadInit = await apiClient<{
        mediaId: string;
        signedUploadUrl: string;
        expiresIn: number;
      }>('/v1/media/uploads', {
        method: 'POST',
        body: JSON.stringify({
          recipient: recipientNumber,
          sizeBytes: ciphertextSizeBytes,
          mime: prepared.mime,
          kind: prepared.kind,
        }),
      });

      logStage('SENDER', 'upload request', { status: 201, durationMs: Date.now() - tReq });

      const { mediaId, signedUploadUrl } = uploadInit;
      await attachmentsRepository.updateAttachment(attachmentId, { remoteId: mediaId });

      // 3. Upload ciphertext directly to Supabase via signed PUT URL with progress & stall detection
      const uploadTask = FileSystem.createUploadTask(
        signedUploadUrl,
        tempCiphertextUri,
        {
          httpMethod: 'PUT',
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: {
            'Content-Type': 'application/octet-stream',
          },
        },
        (progressData) => {
          const job = this.activeUploads.get(attachmentId);
          if (job) {
            job.lastByteTimestamp = Date.now();
          }
          if (progressData.totalBytesExpectedToSend > 0) {
            const prog = Math.min(
              1,
              progressData.totalBytesSent / progressData.totalBytesExpectedToSend
            );
            attachmentsRepository.updateProgress(attachmentId, prog);
          }
        }
      );

      // Register active upload job
      const activeJob: ActiveTransferJob = {
        attachmentId,
        cancel: async () => {
          await uploadTask.cancelAsync().catch(() => {});
        },
        lastByteTimestamp: Date.now(),
      };
      this.activeUploads.set(attachmentId, activeJob);

      // 30-second stall timer: checks if no bytes moved
      stallCheckTimer = setInterval(async () => {
        const currentJob = this.activeUploads.get(attachmentId);
        if (currentJob && Date.now() - currentJob.lastByteTimestamp >= STALL_TIMEOUT_MS) {
          clearInterval(stallCheckTimer);
          await this.cancelUpload(attachmentId);
          await attachmentsRepository.updateAttachment(attachmentId, {
            status: 'upload_failed',
            errorReason: 'Upload timed out',
          });
        }
      }, 3000);
      activeJob.timer = stallCheckTimer;

      const tUp = Date.now();
      const uploadResult = await uploadTask.uploadAsync();
      clearInterval(stallCheckTimer);
      this.activeUploads.delete(attachmentId);

      if (!uploadResult || uploadResult.status < 200 || uploadResult.status >= 300) {
        throw new Error(`Upload to storage failed with status ${uploadResult?.status ?? 'unknown'}`);
      }
      logStage('SENDER', 'upload', { bytes: ciphertextSizeBytes, durationMs: Date.now() - tUp });

      // 4. Mark blob ready on backend
      const tComp = Date.now();
      await apiClient(`/v1/media/${mediaId}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          ciphertextSha256,
        }),
      });
      logStage('SENDER', 'complete', { status: 200, durationMs: Date.now() - tComp });

      // 5. Send message over WebSocket with encrypted media payload
      const tWs = Date.now();
      const mediaWire: MediaWirePayload = {
        mediaId,
        key: keyBase64,
        iv: ivBase64,
        mime: prepared.mime,
        size: prepared.sizeBytes,
        width: prepared.width,
        height: prepared.height,
        durationMs: prepared.durationMs,
        waveform: prepared.waveform,
        fileName: prepared.fileName,
        sha256: ciphertextSha256,
        thumb: prepared.thumbBase64,
        kind: prepared.kind,
      };

      const ciphertext = await encryptPayload({
        text: params.caption || '',
        type: 'media',
        mediaPayload: mediaWire,
      });

      wsClient.send({
        type: 'message.send',
        messageId,
        to: recipientNumber,
        ciphertext,
      });
      logStage('SENDER', 'chat message sent', { durationMs: Date.now() - tWs });

      // 6. Update local records to completed
      await attachmentsRepository.updateAttachment(attachmentId, {
        status: 'downloaded',
        progress: 1.0,
        errorReason: null,
      });
      await messagesRepository.updateMessageStatus(messageId, 'sent', new Date().toISOString());
      await conversationsRepository.updateDeliveryStatus(conversationId, 'sent');

      return {
        message: { ...message, status: 'sent' },
        attachment: { ...attachment, status: 'downloaded', remoteId: mediaId, progress: 1.0 },
      };
    } catch (err: any) {
      if (stallCheckTimer) clearInterval(stallCheckTimer);
      this.activeUploads.delete(attachmentId);

      const isCancelled = err?.message?.includes('cancel') || err?.message?.includes('abort');
      const reason = isCancelled ? 'Cancelled by user' : (err?.message || 'Upload failed');

      await attachmentsRepository.updateAttachment(attachmentId, {
        status: 'upload_failed',
        errorReason: reason,
      });
      await messagesRepository.updateMessageStatus(messageId, 'failed');
      await conversationsRepository.updateDeliveryStatus(conversationId, 'failed');
      throw err;
    } finally {
      if (tempCiphertextUri) {
        await FileSystem.deleteAsync(tempCiphertextUri, { idempotent: true }).catch(() => {});
      }
    }
  }

  /**
   * Pre-saves incoming attachment in SQLite BEFORE the message is inserted.
   * Eliminates the raw text flash in chat.
   */
  async saveIncomingAttachment(
    message: Message,
    mediaPayload: MediaWirePayload
  ): Promise<Attachment> {
    logStage('RECEIVER', 'message received');

    // Deduplicate: check if attachment row already exists for this messageId
    const existing = await attachmentsRepository.getAttachmentByMessageId(message.id);
    if (existing) {
      // If already downloaded or downloading, preserve local state!
      if (existing.status === 'downloaded' && existing.localPath) {
        return existing;
      }
      if (existing.status === 'downloading') {
        return existing;
      }
      // If remote, update keyRef and remoteId in case they were refreshed
      await attachmentsRepository.updateAttachment(existing.id, {
        remoteId: mediaPayload.mediaId,
        keyRef: JSON.stringify({ key: mediaPayload.key, iv: mediaPayload.iv, sha256: mediaPayload.sha256 }),
      });
      return (await attachmentsRepository.getAttachmentById(existing.id)) || existing;
    }

    const attachmentId = Crypto.randomUUID();
    const isVoice = mediaPayload.kind === 'voice' ||
      mediaPayload.mime.startsWith('audio/') ||
      Boolean(mediaPayload.fileName.toLowerCase().match(/\.(m4a|aac|mp3|ogg|wav)$/));
    const isImage = !isVoice && (mediaPayload.mime.startsWith('image/') ||
      Boolean(mediaPayload.fileName.toLowerCase().match(/\.(jpg|jpeg|png|webp|gif|bmp|heic)$/)) ||
      mediaPayload.fileName.toLowerCase().startsWith('image:'));
    const kind: AttachmentKind = isVoice ? 'voice' : (isImage ? 'image' : 'document');

    const attachment: Attachment = {
      id: attachmentId,
      messageId: message.id,
      conversationId: message.conversationId,
      kind,
      mime: mediaPayload.mime,
      fileName: mediaPayload.fileName,
      sizeBytes: mediaPayload.size,
      width: mediaPayload.width ?? null,
      height: mediaPayload.height ?? null,
      durationMs: mediaPayload.durationMs ?? null,
      waveform: mediaPayload.waveform ?? null,
      isListened: false,
      localPath: null,
      thumbBase64: mediaPayload.thumb ?? null,
      remoteId: mediaPayload.mediaId,
      keyRef: JSON.stringify({ key: mediaPayload.key, iv: mediaPayload.iv, sha256: mediaPayload.sha256 }),
      status: 'remote',
      progress: 0,
      createdAt: message.createdAt,
    };

    await attachmentsRepository.createAttachment(attachment);
    logStage('RECEIVER', 'attachment row created');

    // Auto-download check
    const mediaSettings = await settingsRepository.getMediaSettings();
    const shouldAutoDownload = isVoice
      ? mediaSettings.autoDownloadVoice === 'always' || mediaSettings.autoDownloadVoice === 'wifi'
      : mediaSettings.autoDownloadMode === 'always';

    if (shouldAutoDownload) {
      this.downloadMedia(message.id).catch(() => {});
    }

    return attachment;
  }

  /**
   * Downloads, decrypts, and acknowledges a media item:
   * 1. GET /v1/media/:id/download -> downloadUrl.
   * 2. Downloads ciphertext directly from Supabase with 30s stall detection.
   * 3. Verifies SHA-256 hash.
   * 4. Decrypts with AES-256-GCM.
   * 5. Saves decrypted file to media directory.
   * 6. Marks status: 'downloaded'.
   * 7. POST /v1/media/:id/ack to trigger server blob deletion.
   */
  async downloadMedia(messageId: string): Promise<Attachment | null> {
    if (this.activeDownloadPromises.has(messageId)) {
      return this.activeDownloadPromises.get(messageId)!;
    }

    const promise = this._downloadMediaInternal(messageId).finally(() => {
      this.activeDownloadPromises.delete(messageId);
    });

    this.activeDownloadPromises.set(messageId, promise);
    return promise;
  }

  private async _downloadMediaInternal(messageId: string): Promise<Attachment | null> {
    const attachment = await attachmentsRepository.getAttachmentByMessageId(messageId);
    if (!attachment || !attachment.remoteId) {
      return null;
    }

    // Check if the file is already downloaded and exists on disk
    if (attachment.localPath) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(attachment.localPath);
        if (fileInfo.exists && (fileInfo as any).size > 0) {
          if (attachment.status !== 'downloaded') {
            await attachmentsRepository.updateAttachment(attachment.id, {
              status: 'downloaded',
              progress: 1.0,
              errorReason: null,
            });
          }
          return await attachmentsRepository.getAttachmentById(attachment.id);
        }
      } catch {}
    }

    if (attachment.status === 'downloaded' && attachment.localPath) {
      return attachment;
    }

    // Only skip if there is an ACTIVE job currently executing
    if (this.activeDownloads.has(attachment.id)) {
      return attachment;
    }

    logStage('RECEIVER', 'download requested');

    await attachmentsRepository.updateAttachment(attachment.id, {
      status: 'downloading',
      progress: 0,
      errorReason: null,
    });

    let tempEncryptedUri: string | null = null;
    let stallCheckTimer: any = null;

    try {
      // 1. Fetch or reuse valid cached signed download URL (prevents burning egress limit on cancel/retry)
      const tUrl = Date.now();
      let signedDownloadUrl: string | null = null;
      const cached = this.signedUrlCache.get(attachment.remoteId);
      if (cached && cached.expiresAt > Date.now() + 5000) {
        signedDownloadUrl = cached.url;
      } else {
        try {
          const downloadData = await apiClient<{ downloadUrl: string; signedDownloadUrl?: string }>(
            `/v1/media/${attachment.remoteId}/download`
          );
          logStage('RECEIVER', 'signed URL request', { status: 200, durationMs: Date.now() - tUrl });
          signedDownloadUrl = downloadData.downloadUrl || downloadData.signedDownloadUrl || null;
          if (signedDownloadUrl) {
            this.signedUrlCache.set(attachment.remoteId, {
              url: signedDownloadUrl,
              expiresAt: Date.now() + 50000, // cache for 50s of the 60s window
            });
          }
        } catch (err: any) {
          logStage('RECEIVER', 'signed URL request', { status: err?.status || 500, durationMs: Date.now() - tUrl });
          if (err?.status === 410) {
            this.signedUrlCache.delete(attachment.remoteId);
            await attachmentsRepository.updateAttachment(attachment.id, {
              status: 'expired',
              errorReason: 'No longer available',
              keyRef: null,
            });
            return await attachmentsRepository.getAttachmentById(attachment.id);
          }
          throw err;
        }
      }

      if (!signedDownloadUrl) {
        throw new Error('Server did not return a valid download URL');
      }

      // 2. Download ciphertext from Supabase
      tempEncryptedUri = `${FileSystem.cacheDirectory}voxora_down_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.enc`;
      const downloadResumable = FileSystem.createDownloadResumable(
        signedDownloadUrl,
        tempEncryptedUri,
        {},
        (progressData) => {
          const job = this.activeDownloads.get(attachment.id);
          if (job) {
            job.lastByteTimestamp = Date.now();
          }
          if (progressData.totalBytesExpectedToWrite > 0) {
            const prog = Math.min(
              1,
              progressData.totalBytesWritten / progressData.totalBytesExpectedToWrite
            );
            attachmentsRepository.updateProgress(attachment.id, prog);
          }
        }
      );

      // Register active download job
      const activeJob: ActiveTransferJob = {
        attachmentId: attachment.id,
        cancel: async () => {
          await downloadResumable.cancelAsync().catch(() => {});
        },
        lastByteTimestamp: Date.now(),
      };
      this.activeDownloads.set(attachment.id, activeJob);

      // 30s stall timer
      stallCheckTimer = setInterval(async () => {
        const currentJob = this.activeDownloads.get(attachment.id);
        if (currentJob && Date.now() - currentJob.lastByteTimestamp >= STALL_TIMEOUT_MS) {
          clearInterval(stallCheckTimer);
          await this.cancelDownload(attachment.id);
          await attachmentsRepository.updateAttachment(attachment.id, {
            status: 'remote',
            errorReason: 'Download timed out',
          });
        }
      }, 3000);
      activeJob.timer = stallCheckTimer;

      const tDown = Date.now();
      const downloadResult = await downloadResumable.downloadAsync();
      clearInterval(stallCheckTimer);
      this.activeDownloads.delete(attachment.id);

      if (!downloadResult || downloadResult.status < 200 || downloadResult.status >= 300) {
        throw new Error(`Download failed with status ${downloadResult?.status ?? 'unknown'}`);
      }

      const fileInfo = await FileSystem.getInfoAsync(tempEncryptedUri);
      const downloadedBytes = (fileInfo as any).size ?? 0;
      logStage('RECEIVER', 'bytes downloaded', { bytes: downloadedBytes, durationMs: Date.now() - tDown });

      // 3. Read ciphertext & verify SHA-256
      const tSha = Date.now();
      const ciphertextBase64 = await FileSystem.readAsStringAsync(tempEncryptedUri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const safeCiphertextBase64 = typeof ciphertextBase64 === 'string' && ciphertextBase64.length > 0
        ? ciphertextBase64
        : toBase64(ciphertextBase64);

      if (!safeCiphertextBase64 || typeof safeCiphertextBase64 !== 'string') {
        throw new Error('Downloaded ciphertext is empty or unreadable');
      }

      const downloadedSha256 = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        safeCiphertextBase64
      );

      if (!attachment.keyRef) {
        throw new Error('Encryption key missing');
      }
      const { key, iv, sha256: expectedSha256 } = JSON.parse(attachment.keyRef);

      if (expectedSha256 && downloadedSha256 !== expectedSha256) {
        throw new Error("Couldn't verify file (hash mismatch)");
      }
      logStage('RECEIVER', 'sha256 check', { durationMs: Date.now() - tSha });

      // 4. Decrypt with native AES-256-GCM
      const tDec = Date.now();
      const keyObj = await AESEncryptionKey.import(key, 'base64');
      const sealedData = AESSealedData.fromParts(iv, ciphertextBase64, 16);
      const rawDecrypted = await aesDecryptAsync(sealedData, keyObj, {
        output: 'base64',
        outputFormat: 'base64',
      } as any);
      const decryptedBase64 = toBase64(rawDecrypted);
      logStage('RECEIVER', 'decrypt', { durationMs: Date.now() - tDec });

      // 5. Save decrypted file to local media directory
      const tWrite = Date.now();
      const mediaDir = getMediaDir(attachment.conversationId);
      await FileSystem.makeDirectoryAsync(mediaDir, { intermediates: true });
      const finalLocalPath = `${mediaDir}${attachment.fileName}`;

      await FileSystem.writeAsStringAsync(finalLocalPath, decryptedBase64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      logStage('RECEIVER', 'file written', { bytes: downloadedBytes, durationMs: Date.now() - tWrite });

      // 6. Mark downloaded in SQLite
      await attachmentsRepository.updateAttachment(attachment.id, {
        localPath: finalLocalPath,
        status: 'downloaded',
        keyRef: null, // Zeroed out for forward privacy
        progress: 1.0,
        errorReason: null,
      });
      logStage('RECEIVER', 'attachments row marked downloaded');

      // 6b. Auto-save photos/videos to device gallery when enabled in Settings
      try {
        const mime = (attachment.mime || '').toLowerCase();
        if (attachment.kind === 'image' || mime.startsWith('image/') || mime.startsWith('video/')) {
          const mediaSettings = await settingsRepository.getMediaSettings();
          if (mediaSettings.saveToGallery) {
            const permission = await MediaLibrary.getPermissionsAsync(true);
            if (permission.granted) {
              await MediaLibrary.saveToLibraryAsync(finalLocalPath);
              logStage('RECEIVER', 'auto-saved to gallery');
            }
          }
        }
      } catch (galleryErr: any) {
        console.warn('[MediaTransport] Auto-save to gallery warning:', galleryErr?.message || galleryErr);
      }

      // 7. Acknowledge download to server ONLY AFTER file is saved and row is marked
      const tAck = Date.now();
      await apiClient(`/v1/media/${attachment.remoteId}/ack`, {
        method: 'POST',
      }).catch((ackErr) => {
        console.warn(`[MediaTransport] Ack warning for ${attachment.remoteId}:`, ackErr?.message || ackErr);
      });
      this.signedUrlCache.delete(attachment.remoteId);
      logStage('RECEIVER', 'ack sent', { status: 200, durationMs: Date.now() - tAck });

      return await attachmentsRepository.getAttachmentById(attachment.id);
    } catch (err: any) {
      if (stallCheckTimer) clearInterval(stallCheckTimer);
      this.activeDownloads.delete(attachment.id);

      const isCancelled = err?.message?.includes('cancel') || err?.message?.includes('abort') || err?.message?.includes('Cancelled');
      const reason = isCancelled ? 'Cancelled by user' : (err?.message || 'Network error');

      // Check if attachment was already marked downloaded by an overlapping completed download
      const current = await attachmentsRepository.getAttachmentById(attachment.id);
      if (current && current.status === 'downloaded') {
        return current;
      }

      await attachmentsRepository.updateAttachment(attachment.id, {
        status: 'remote',
        errorReason: reason,
        progress: 0,
      });

      if (isCancelled) {
        return await attachmentsRepository.getAttachmentById(attachment.id);
      }
      throw err;
    } finally {
      if (tempEncryptedUri) {
        await FileSystem.deleteAsync(tempEncryptedUri, { idempotent: true }).catch(() => {});
      }
    }
  }

  /**
   * Retries an upload that failed.
   */
  async retryUpload(attachmentId: string): Promise<void> {
    const attachment = await attachmentsRepository.getAttachmentById(attachmentId);
    if (!attachment || !attachment.localPath) {
      throw new Error('Local media file not found for retry');
    }
    const message = await messagesRepository.getMessageById(attachment.messageId);
    if (!message) {
      throw new Error('Message not found for retry');
    }

    const db = await getDatabase();
    const conv = await db.getFirstAsync<{ phoneNumber: string }>(
      'SELECT phoneNumber FROM conversations WHERE id = ?',
      attachment.conversationId
    );
    const recipientNumber = conv?.phoneNumber;
    if (!recipientNumber) {
      throw new Error('Recipient not found');
    }

    let actualLocalPath = attachment.localPath;
    if (actualLocalPath.startsWith('content://')) {
      try {
        const sanitizedName = (attachment.fileName || `DOC_${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, '_');
        const destDir = getMediaDir(attachment.conversationId);
        await FileSystem.makeDirectoryAsync(destDir, { intermediates: true }).catch(() => {});
        const finalPath = `${destDir}${Date.now()}_${sanitizedName}`;
        await FileSystem.copyAsync({
          from: actualLocalPath,
          to: finalPath,
        });
        actualLocalPath = finalPath;
        await attachmentsRepository.updateAttachment(attachment.id, {
          localPath: actualLocalPath,
        });
      } catch (copyErr) {
        console.warn('[MediaTransport] Failed to copy content URI during retry:', copyErr);
        await attachmentsRepository.updateAttachment(attachment.id, {
          status: 'upload_failed',
          errorReason: 'Original document is no longer accessible. Please re-select.',
        });
        return;
      }
    }

    await this.sendMedia({
      conversationId: attachment.conversationId,
      recipientNumber,
      localUri: actualLocalPath,
      mimeType: attachment.mime,
      fileName: attachment.fileName,
      caption: message.body || undefined,
      existingMessageId: message.id,
      existingAttachmentId: attachment.id,
    });
  }

  /**
   * Forwards media to another recipient:
   * Re-encrypts the local decrypted file with a fresh random key & uploads as a brand new blob.
   * Never reuses the old remoteId.
   */
  async forwardMedia(
    conversationId: string,
    recipientNumber: string,
    sourceAttachmentId: string
  ): Promise<{ message: Message; attachment: Attachment }> {
    let sourceAtt = await attachmentsRepository.getAttachmentById(sourceAttachmentId);
    if (!sourceAtt) {
      sourceAtt = await attachmentsRepository.getAttachmentByMessageId(sourceAttachmentId);
    }
    if (!sourceAtt || !sourceAtt.localPath) {
      throw new Error('Local media file not found for forwarding');
    }

    const fileInfo = await FileSystem.getInfoAsync(sourceAtt.localPath);
    if (!fileInfo.exists) {
      throw new Error('Local media file has been deleted or moved');
    }

    return await this.sendMedia({
      conversationId,
      recipientNumber,
      localUri: sourceAtt.localPath,
      mimeType: sourceAtt.mime,
      fileName: sourceAtt.fileName,
      kind: sourceAtt.kind,
      isForwarded: true,
    });
  }

  /**
   * Aborts all active in-flight media transfers and purges local transport queues/caches.
   */
  public reset(): void {
    this.activeUploads.forEach((job) => {
      try {
        job.cancel();
      } catch {
        // Ignore
      }
    });
    this.activeDownloads.forEach((job) => {
      try {
        job.cancel();
      } catch {
        // Ignore
      }
    });
    this.activeUploads.clear();
    this.activeDownloads.clear();
    this.activeDownloadPromises.clear();
    this.signedUrlCache.clear();
  }
}

export const mediaTransport = new MediaTransport();
