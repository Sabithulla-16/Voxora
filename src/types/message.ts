export type MessageType = 'text' | 'image' | 'voice' | 'document' | 'media' | 'call';
export type MessageStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface LinkPreviewData {
  url: string;
  title?: string;
  description?: string;
  imageUrl?: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderNumber: string;
  type: MessageType;
  body: string;
  createdAt: string; // ISO 8601 string timestamp
  status: MessageStatus;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  isForwarded?: boolean;
  linkPreview?: LinkPreviewData | null;
}

export interface GetMessagesOptions {
  limit?: number;
  before?: string; // id or ISO timestamp before which to fetch older messages
}
