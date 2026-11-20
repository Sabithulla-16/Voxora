export type AttachmentKind = 'image' | 'document' | 'voice';

export type AttachmentStatus =
  | 'uploading'
  | 'upload_failed'
  | 'remote'
  | 'downloading'
  | 'downloaded'
  | 'expired';

export interface Attachment {
  id: string;
  messageId: string;
  conversationId: string;
  kind: AttachmentKind;
  mime: string;
  fileName: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  waveform?: number[] | null;
  isListened?: boolean;
  localPath?: string | null;
  thumbBase64?: string | null;
  remoteId?: string | null;
  keyRef?: string | null;
  status: AttachmentStatus;
  progress: number;
  errorReason?: string | null;
  createdAt: string;
}

export interface MediaWirePayload {
  mediaId: string;
  key: string;
  iv: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
  fileName: string;
  sha256: string;
  thumb?: string;
  kind?: AttachmentKind;
}
