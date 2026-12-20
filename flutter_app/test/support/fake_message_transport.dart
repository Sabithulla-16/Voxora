import 'dart:async';

import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/services/messaging/message_transport.dart';

class FakeMessageTransport implements MessageTransport {
  FakeMessageTransport({this.onMarkConversationAsRead});

  final Future<void> Function(String conversationId)? onMarkConversationAsRead;
  final updatesController =
      StreamController<MessageTransportUpdate>.broadcast();
  final incomingController = StreamController<LocalMessage>.broadcast();
  final connectionController =
      StreamController<MessageConnectionStatus>.broadcast();
  final liveUpdatesController =
      StreamController<ConversationLiveUpdate>.broadcast();
  final callEventsController =
      StreamController<Map<String, Object?>>.broadcast();
  final sentRawEvents = <Map<String, Object?>>[];
  final sentMessages = <LocalMessage>[];
  final sentMediaPayloads = <Map<String, Object?>>[];
  final typingChanges = <bool>[];
  bool queuedOffline = false;
  String? activeConversationId;

  @override
  Stream<MessageTransportUpdate> get updates => updatesController.stream;

  @override
  Stream<LocalMessage> get incomingMessages => incomingController.stream;

  @override
  Stream<MessageConnectionStatus> get connectionUpdates =>
      connectionController.stream;

  @override
  Stream<ConversationLiveUpdate> get conversationLiveUpdates =>
      liveUpdatesController.stream;

  @override
  Stream<Map<String, Object?>> get callEvents => callEventsController.stream;

  @override
  bool get isAuthenticated => true;

  @override
  bool sendRawEvent(Map<String, Object?> payload) {
    sentRawEvents.add(payload);
    return true;
  }

  @override
  Future<void> connect() async {}

  @override
  Future<void> resume() async {}

  @override
  Future<void> suspend() async {}

  @override
  Future<void> dispose() async {
    await updatesController.close();
    await incomingController.close();
    await connectionController.close();
    await liveUpdatesController.close();
    await callEventsController.close();
  }

  @override
  void setActiveConversation(
    String? conversationId, {
    String? recipientNumber,
  }) {
    activeConversationId = conversationId;
  }

  @override
  Future<void> setTypingIndicator(bool isTyping) async {
    typingChanges.add(isTyping);
  }

  @override
  Future<void> markConversationAsRead(String conversationId) async {
    await onMarkConversationAsRead?.call(conversationId);
  }

  @override
  Future<MessageSendResult> sendText({
    required String conversationId,
    required String recipientNumber,
    required String displayName,
    required String text,
    bool isForwarded = false,
    String? linkPreviewJson,
  }) async {
    final message = LocalMessage(
      id: 'local-send-${sentMessages.length + 1}',
      conversationId: conversationId,
      senderNumber: 'me',
      type: 'text',
      body: text,
      createdAt: DateTime.now().toUtc().toIso8601String(),
      status: 'pending',
      isForwarded: isForwarded,
      linkPreviewJson: linkPreviewJson,
    );
    sentMessages.add(message);
    return MessageSendResult(message: message, queuedOffline: queuedOffline);
  }

  @override
  Future<MessageSendResult> sendMedia({
    required LocalMessage message,
    required String recipientNumber,
    required String displayName,
    required Map<String, Object?> mediaPayload,
  }) async {
    sentMessages.add(message);
    sentMediaPayloads.add(mediaPayload);
    return MessageSendResult(message: message, queuedOffline: queuedOffline);
  }

  @override
  Future<bool> retryMessage(String messageId) async => true;
}
