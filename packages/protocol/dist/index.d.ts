import { z } from 'zod';
export declare const VoxNumberSchema: z.ZodString;
export declare const WS_CLOSE_AUTH_FAILED = 4001;
export declare const WS_CLOSE_SESSION_REVOKED = 4002;
export declare const WS_CLOSE_SIGNED_IN_ELSEWHERE = 4003;
export declare const ConnectionAuthenticateSchema: z.ZodObject<{
    type: z.ZodLiteral<"connection.authenticate">;
    accessToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "connection.authenticate";
    accessToken: string;
}, {
    type: "connection.authenticate";
    accessToken: string;
}>;
export declare const MessageSendSchema: z.ZodObject<{
    type: z.ZodLiteral<"message.send">;
    messageId: z.ZodString;
    to: z.ZodString;
    ciphertext: z.ZodEffects<z.ZodString, string, string>;
}, "strip", z.ZodTypeAny, {
    type: "message.send";
    messageId: string;
    to: string;
    ciphertext: string;
}, {
    type: "message.send";
    messageId: string;
    to: string;
    ciphertext: string;
}>;
export declare const MessageDeliveredSchema: z.ZodObject<{
    type: z.ZodLiteral<"message.delivered">;
    messageId: z.ZodString;
    from: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "message.delivered";
    messageId: string;
    from: string;
}, {
    type: "message.delivered";
    messageId: string;
    from: string;
}>;
export declare const MessageReadSchema: z.ZodObject<{
    type: z.ZodLiteral<"message.read">;
    messageId: z.ZodString;
    from: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "message.read";
    messageId: string;
    from: string;
}, {
    type: "message.read";
    messageId: string;
    from: string;
}>;
export declare const QueueSyncSchema: z.ZodObject<{
    type: z.ZodLiteral<"queue.sync">;
}, "strip", z.ZodTypeAny, {
    type: "queue.sync";
}, {
    type: "queue.sync";
}>;
export declare const QueueAcknowledgeSchema: z.ZodObject<{
    type: z.ZodLiteral<"queue.acknowledge">;
    ids: z.ZodArray<z.ZodString, "many">;
}, "strip", z.ZodTypeAny, {
    type: "queue.acknowledge";
    ids: string[];
}, {
    type: "queue.acknowledge";
    ids: string[];
}>;
export declare const TypingStartSchema: z.ZodObject<{
    type: z.ZodLiteral<"typing.start">;
    to: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "typing.start";
    to: string;
}, {
    type: "typing.start";
    to: string;
}>;
export declare const TypingStopSchema: z.ZodObject<{
    type: z.ZodLiteral<"typing.stop">;
    to: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "typing.stop";
    to: string;
}, {
    type: "typing.stop";
    to: string;
}>;
export declare const PresenceSubscribeSchema: z.ZodObject<{
    type: z.ZodLiteral<"presence.subscribe">;
    number: z.ZodString;
}, "strip", z.ZodTypeAny, {
    number: string;
    type: "presence.subscribe";
}, {
    number: string;
    type: "presence.subscribe";
}>;
export declare const PresenceUnsubscribeSchema: z.ZodObject<{
    type: z.ZodLiteral<"presence.unsubscribe">;
    number: z.ZodString;
}, "strip", z.ZodTypeAny, {
    number: string;
    type: "presence.unsubscribe";
}, {
    number: string;
    type: "presence.unsubscribe";
}>;
export declare const ClientEventSchema: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"connection.authenticate">;
    accessToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "connection.authenticate";
    accessToken: string;
}, {
    type: "connection.authenticate";
    accessToken: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"message.send">;
    messageId: z.ZodString;
    to: z.ZodString;
    ciphertext: z.ZodEffects<z.ZodString, string, string>;
}, "strip", z.ZodTypeAny, {
    type: "message.send";
    messageId: string;
    to: string;
    ciphertext: string;
}, {
    type: "message.send";
    messageId: string;
    to: string;
    ciphertext: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"message.delivered">;
    messageId: z.ZodString;
    from: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "message.delivered";
    messageId: string;
    from: string;
}, {
    type: "message.delivered";
    messageId: string;
    from: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"message.read">;
    messageId: z.ZodString;
    from: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "message.read";
    messageId: string;
    from: string;
}, {
    type: "message.read";
    messageId: string;
    from: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"queue.sync">;
}, "strip", z.ZodTypeAny, {
    type: "queue.sync";
}, {
    type: "queue.sync";
}>, z.ZodObject<{
    type: z.ZodLiteral<"queue.acknowledge">;
    ids: z.ZodArray<z.ZodString, "many">;
}, "strip", z.ZodTypeAny, {
    type: "queue.acknowledge";
    ids: string[];
}, {
    type: "queue.acknowledge";
    ids: string[];
}>, z.ZodObject<{
    type: z.ZodLiteral<"typing.start">;
    to: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "typing.start";
    to: string;
}, {
    type: "typing.start";
    to: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"typing.stop">;
    to: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "typing.stop";
    to: string;
}, {
    type: "typing.stop";
    to: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"presence.subscribe">;
    number: z.ZodString;
}, "strip", z.ZodTypeAny, {
    number: string;
    type: "presence.subscribe";
}, {
    number: string;
    type: "presence.subscribe";
}>, z.ZodObject<{
    type: z.ZodLiteral<"presence.unsubscribe">;
    number: z.ZodString;
}, "strip", z.ZodTypeAny, {
    number: string;
    type: "presence.unsubscribe";
}, {
    number: string;
    type: "presence.unsubscribe";
}>]>;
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
export interface TypingStartEvent {
    type: 'typing.start';
    from: string;
}
export interface TypingStopEvent {
    type: 'typing.stop';
    from: string;
}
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
export type ServerEvent = ConnectionAuthenticatedEvent | MessageAcceptedEvent | MessageFailedEvent | MessageReceivedEvent | ReceiptDeliveredEvent | ReceiptReadEvent | QueueItemsEvent | TypingStartEvent | TypingStopEvent | PresenceStateEvent | PresenceOnlineEvent | PresenceOfflineEvent | PresenceErrorEvent;
//# sourceMappingURL=index.d.ts.map