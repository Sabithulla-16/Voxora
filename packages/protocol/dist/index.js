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
        .refine((val) => new TextEncoder().encode(val).length <= 65536, 'ciphertext exceeds max allowed size of 65536 bytes'),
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
        }
        catch {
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
