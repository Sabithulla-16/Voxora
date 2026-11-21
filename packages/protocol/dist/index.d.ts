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
export declare const CallInviteSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.invite">;
    callId: z.ZodString;
    to: z.ZodString;
    kind: z.ZodEnum<["voice", "video"]>;
}, "strip", z.ZodTypeAny, {
    type: "call.invite";
    to: string;
    callId: string;
    kind: "voice" | "video";
}, {
    type: "call.invite";
    to: string;
    callId: string;
    kind: "voice" | "video";
}>;
export declare const CallAcceptSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.accept">;
    callId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "call.accept";
    callId: string;
}, {
    type: "call.accept";
    callId: string;
}>;
export declare const CallDeclineSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.decline">;
    callId: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "call.decline";
    callId: string;
    reason?: string | undefined;
}, {
    type: "call.decline";
    callId: string;
    reason?: string | undefined;
}>;
export declare const CallCancelSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.cancel">;
    callId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "call.cancel";
    callId: string;
}, {
    type: "call.cancel";
    callId: string;
}>;
export declare const CallEndSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.end">;
    callId: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "call.end";
    callId: string;
    reason?: string | undefined;
}, {
    type: "call.end";
    callId: string;
    reason?: string | undefined;
}>;
export declare const CallSignalSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.signal">;
    callId: z.ZodString;
    signalType: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    signal: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    payload: z.ZodEffects<z.ZodUnknown, unknown, unknown>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"call.signal">;
    callId: z.ZodString;
    signalType: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    signal: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    payload: z.ZodEffects<z.ZodUnknown, unknown, unknown>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"call.signal">;
    callId: z.ZodString;
    signalType: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    signal: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    payload: z.ZodEffects<z.ZodUnknown, unknown, unknown>;
}, z.ZodTypeAny, "passthrough">>;
export declare const CallStateSchema: z.ZodObject<{
    type: z.ZodLiteral<"call.state">;
    callId: z.ZodString;
    state: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, "strip", z.ZodTypeAny, {
    type: "call.state";
    callId: string;
    state: Record<string, unknown>;
}, {
    type: "call.state";
    callId: string;
    state: Record<string, unknown>;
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
}>, z.ZodObject<{
    type: z.ZodLiteral<"call.invite">;
    callId: z.ZodString;
    to: z.ZodString;
    kind: z.ZodEnum<["voice", "video"]>;
}, "strip", z.ZodTypeAny, {
    type: "call.invite";
    to: string;
    callId: string;
    kind: "voice" | "video";
}, {
    type: "call.invite";
    to: string;
    callId: string;
    kind: "voice" | "video";
}>, z.ZodObject<{
    type: z.ZodLiteral<"call.accept">;
    callId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "call.accept";
    callId: string;
}, {
    type: "call.accept";
    callId: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"call.decline">;
    callId: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "call.decline";
    callId: string;
    reason?: string | undefined;
}, {
    type: "call.decline";
    callId: string;
    reason?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"call.cancel">;
    callId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "call.cancel";
    callId: string;
}, {
    type: "call.cancel";
    callId: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"call.end">;
    callId: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "call.end";
    callId: string;
    reason?: string | undefined;
}, {
    type: "call.end";
    callId: string;
    reason?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"call.signal">;
    callId: z.ZodString;
    signalType: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    signal: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    payload: z.ZodEffects<z.ZodUnknown, unknown, unknown>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"call.signal">;
    callId: z.ZodString;
    signalType: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    signal: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    payload: z.ZodEffects<z.ZodUnknown, unknown, unknown>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"call.signal">;
    callId: z.ZodString;
    signalType: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    signal: z.ZodOptional<z.ZodEnum<["offer", "answer", "candidate"]>>;
    payload: z.ZodEffects<z.ZodUnknown, unknown, unknown>;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"call.state">;
    callId: z.ZodString;
    state: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, "strip", z.ZodTypeAny, {
    type: "call.state";
    callId: string;
    state: Record<string, unknown>;
}, {
    type: "call.state";
    callId: string;
    state: Record<string, unknown>;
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
export type CallInvite = z.infer<typeof CallInviteSchema>;
export type CallAccept = z.infer<typeof CallAcceptSchema>;
export type CallDecline = z.infer<typeof CallDeclineSchema>;
export type CallCancel = z.infer<typeof CallCancelSchema>;
export type CallEnd = z.infer<typeof CallEndSchema>;
export type CallSignal = z.infer<typeof CallSignalSchema>;
export type CallState = z.infer<typeof CallStateSchema>;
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
export type ServerEvent = ConnectionAuthenticatedEvent | MessageAcceptedEvent | MessageFailedEvent | MessageReceivedEvent | ReceiptDeliveredEvent | ReceiptReadEvent | QueueItemsEvent | TypingStartEvent | TypingStopEvent | PresenceStateEvent | PresenceOnlineEvent | PresenceOfflineEvent | PresenceErrorEvent | CallIncomingEvent | CallRingingEvent | CallAcceptedEvent | CallDeclinedEvent | CallCancelledEvent | CallEndedEvent | CallSignalEvent | CallStateRelayEvent | CallFailedEvent;
//# sourceMappingURL=index.d.ts.map