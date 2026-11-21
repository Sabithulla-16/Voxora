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

// ==============================================================================
// Client -> Server Call Signaling Schemas
// ==============================================================================

export const CallInviteSchema = z.object({
  type: z.literal('call.invite'),
  callId: z.string().min(1, 'callId is required').max(128),
  to: VoxNumberSchema,
  kind: z.enum(['voice', 'video']),
});

export const CallAcceptSchema = z.object({
  type: z.literal('call.accept'),
  callId: z.string().min(1, 'callId is required').max(128),
});

export const CallDeclineSchema = z.object({
  type: z.literal('call.decline'),
  callId: z.string().min(1, 'callId is required').max(128),
  reason: z.string().optional(),
});

export const CallCancelSchema = z.object({
  type: z.literal('call.cancel'),
  callId: z.string().min(1, 'callId is required').max(128),
});

export const CallEndSchema = z.object({
  type: z.literal('call.end'),
  callId: z.string().min(1, 'callId is required').max(128),
  reason: z.string().optional(),
});

export const CallSignalSchema = z.object({
  type: z.literal('call.signal'),
  callId: z.string().min(1, 'callId is required').max(128),
  signalType: z.enum(['offer', 'answer', 'candidate']).optional(),
  signal: z.enum(['offer', 'answer', 'candidate']).optional(),
  payload: z.unknown().refine((val) => {
    try {
      const str = typeof val === 'string' ? val : JSON.stringify(val);
      return new TextEncoder().encode(str).length <= 16384;
    } catch {
      return false;
    }
  }, 'signal_payload_too_large'),
}).passthrough();

export const CallStateSchema = z.object({
  type: z.literal('call.state'),
  callId: z.string().min(1, 'callId is required').max(128),
  state: z.record(z.unknown()),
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
  CallInviteSchema,
  CallAcceptSchema,
  CallDeclineSchema,
  CallCancelSchema,
  CallEndSchema,
  CallSignalSchema,
  CallStateSchema,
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
export type CallInvite = z.infer<typeof CallInviteSchema>;
export type CallAccept = z.infer<typeof CallAcceptSchema>;
export type CallDecline = z.infer<typeof CallDeclineSchema>;
export type CallCancel = z.infer<typeof CallCancelSchema>;
export type CallEnd = z.infer<typeof CallEndSchema>;
export type CallSignal = z.infer<typeof CallSignalSchema>;
export type CallState = z.infer<typeof CallStateSchema>;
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

export interface CallEventData {
  callId: string;
  from: string;
  kind: 'voice' | 'video';
  outcome: string;
  timestamp: string;
}

export interface QueueItemPayload {
  id: string;
  messageId: string;
  kind: 'message' | 'receipt' | 'call_event';
  sender: string;
  from?: string;
  recipient: string;
  ciphertext: string;
  receiptType?: 'delivered' | 'read';
  callEvent?: CallEventData;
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

// Server -> Client Call Events
export interface CallIncomingEvent {
  type: 'call.incoming';
  callId: string;
  from: string;
  kind: 'voice' | 'video';
  createdAt: string;
}

export interface CallRingingEvent {
  type: 'call.ringing';
  callId: string;
}

export interface CallAcceptedEvent {
  type: 'call.accepted';
  callId: string;
  reason?: string;
}

export interface CallDeclinedEvent {
  type: 'call.declined';
  callId: string;
  reason?: string;
}

export interface CallCancelledEvent {
  type: 'call.cancelled';
  callId: string;
  reason?: string;
}

export interface CallEndedEvent {
  type: 'call.ended';
  callId: string;
  reason: string;
}

export interface CallSignalEvent {
  type: 'call.signal';
  callId: string;
  from: string;
  signalType: 'offer' | 'answer' | 'candidate';
  signal?: 'offer' | 'answer' | 'candidate';
  payload: unknown;
}

export interface CallStateRelayEvent {
  type: 'call.state';
  callId: string;
  from: string;
  state: Record<string, unknown>;
}

export interface CallFailedEvent {
  type: 'call.failed';
  callId: string;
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
  | PresenceErrorEvent
  | CallIncomingEvent
  | CallRingingEvent
  | CallAcceptedEvent
  | CallDeclinedEvent
  | CallCancelledEvent
  | CallEndedEvent
  | CallSignalEvent
  | CallStateRelayEvent
  | CallFailedEvent;
