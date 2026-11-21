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
