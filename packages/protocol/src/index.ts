import { z } from 'zod';

export const VoxNumberSchema = z.string().trim().min(5, 'Invalid number format').max(32);

// ==============================================================================
// WebSocket Close Codes
// ==============================================================================
export const WS_CLOSE_AUTH_FAILED = 4001;
export const WS_CLOSE_SESSION_REVOKED = 4002;
export const WS_CLOSE_SIGNED_IN_ELSEWHERE = 4003;

// ==============================================================================
// Client -> Server Schemas
// ==============================================================================

export const ConnectionAuthenticateSchema = z.object({
  type: z.literal('connection.authenticate'),
  accessToken: z.string().min(1, 'accessToken is required'),
});

export const MessageSendSchema = z.object({
  type: z.literal('message.send'),
  messageId: z.string().min(1, 'messageId is required').max(128),
  to: VoxNumberSchema,
  ciphertext: z
    .string()
    .min(1, 'ciphertext cannot be empty')
    .refine(
      (val: string) => new TextEncoder().encode(val).length <= 65536,
      'ciphertext exceeds max allowed size of 65536 bytes'
    ),
});

export const MessageDeliveredSchema = z.object({
  type: z.literal('message.delivered'),
  messageId: z.string().min(1, 'messageId is required').max(128),
  from: VoxNumberSchema,
});

export const MessageReadSchema = z.object({
  type: z.literal('message.read'),
  messageId: z.string().min(1, 'messageId is required').max(128),
  from: VoxNumberSchema,
});

export const QueueSyncSchema = z.object({
  type: z.literal('queue.sync'),
});

export const QueueAcknowledgeSchema = z.object({
  type: z.literal('queue.acknowledge'),
  ids: z.array(z.string().min(1)).min(1, 'ids array cannot be empty'),
});

// Ephemeral Typing Indicators
export const TypingStartSchema = z.object({
  type: z.literal('typing.start'),
  to: VoxNumberSchema,
});

export const TypingStopSchema = z.object({
  type: z.literal('typing.stop'),
  to: VoxNumberSchema,
});

// Pull-based Presence Subscriptions
export const PresenceSubscribeSchema = z.object({
  type: z.literal('presence.subscribe'),
  number: VoxNumberSchema,
});

export const PresenceUnsubscribeSchema = z.object({
  type: z.literal('presence.unsubscribe'),
  number: VoxNumberSchema,
});

export const ClientEventSchema = z.discriminatedUnion('type', [
  ConnectionAuthenticateSchema,
  MessageSendSchema,
  MessageDeliveredSchema,
  MessageReadSchema,
  QueueSyncSchema,
  QueueAcknowledgeSchema,
  TypingStartSchema,
  TypingStopSchema,
  PresenceSubscribeSchema,
  PresenceUnsubscribeSchema,
]);

export type ConnectionAuthenticate = z.infer<typeof ConnectionAuthenticateSchema>;
export type MessageSend = z.infer<typeof MessageSendSchema>;
export type MessageDelivered = z.infer<typeof MessageDeliveredSchema>;
export type MessageRead = z.infer<typeof MessageReadSchema>;
export type QueueSync = z.infer<typeof QueueSyncSchema>;
export type QueueAcknowledge = z.infer<typeof QueueAcknowledgeSchema>;
export type TypingStart = z.infer<typeof TypingStartSchema>;
export type TypingStop = z.infer<typeof TypingStopSchema>;
export type PresenceSubscribe = z.infer<typeof PresenceSubscribeSchema>;
export type PresenceUnsubscribe = z.infer<typeof PresenceUnsubscribeSchema>;
export type ClientEvent = z.infer<typeof ClientEventSchema>;

// ==============================================================================
// Server -> Client Payloads
// ==============================================================================

export interface ConnectionAuthenticatedEvent {
  type: 'connection.authenticated';
}

export interface MessageAcceptedEvent {
  type: 'message.accepted';
  messageId: string;
}

export interface MessageFailedEvent {
  type: 'message.failed';
  messageId: string;
  reason: string;
}

export interface MessageReceivedEvent {
  type: 'message.received';
  messageId: string;
  from: string;
  ciphertext: string;
  createdAt: string;
}

export interface ReceiptDeliveredEvent {
  type: 'message.delivered';
  messageId: string;
  by: string;
}

export interface ReceiptReadEvent {
  type: 'message.read';
  messageId: string;
  by: string;
}

export interface QueueItemPayload {
  id: string;
  messageId: string;
  kind: 'message' | 'receipt';
  sender: string;
  from?: string;
  recipient: string;
  ciphertext: string;
  receiptType?: 'delivered' | 'read';
  createdAt: string;
}

export interface QueueItemsEvent {
  type: 'queue.items';
  items: QueueItemPayload[];
}

// Server -> Client Typing Events (Relayed)
export interface TypingStartEvent {
  type: 'typing.start';
  from: string;
}

export interface TypingStopEvent {
  type: 'typing.stop';
  from: string;
}

// Server -> Client Presence Events
export interface PresenceStateEvent {
  type: 'presence.state';
  number: string;
  online?: boolean;
  lastSeen?: string;
}

export interface PresenceOnlineEvent {
  type: 'presence.online';
  number: string;
}

export interface PresenceOfflineEvent {
  type: 'presence.offline';
  number: string;
  lastSeen?: string;
}

export interface PresenceErrorEvent {
  type: 'presence.error';
  reason: string;
}

export type ServerEvent =
  | ConnectionAuthenticatedEvent
  | MessageAcceptedEvent
  | MessageFailedEvent
  | MessageReceivedEvent
  | ReceiptDeliveredEvent
  | ReceiptReadEvent
  | QueueItemsEvent
  | TypingStartEvent
  | TypingStopEvent
  | PresenceStateEvent
  | PresenceOnlineEvent
  | PresenceOfflineEvent
  | PresenceErrorEvent;
