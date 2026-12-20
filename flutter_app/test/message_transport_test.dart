import 'dart:async';
import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/features/settings/privacy_settings_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/messaging/media_payload_codec.dart';
import 'package:voxora/services/messaging/message_payload_codec.dart';
import 'package:voxora/services/messaging/message_transport.dart';
import 'package:voxora/services/secure_session_store.dart';
import 'package:voxora/services/voxora_api.dart';

void main() {
  test(
    'sends and persists incoming media using the existing wire envelope',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final sessionStore = _FakeSecureSessionStore();
      final socket = _FakeMessageSocket();
      final attachments = SqliteAttachmentsRepository(() => database);
      final messages = SqliteMessagesRepository(() => database);
      final transport = WebSocketMessageTransport(
        endpoint: Uri.parse('wss://example.test/v1/ws'),
        api: _FakeMessageApi(sessionStore),
        sessionStore: sessionStore,
        messagesRepository: messages,
        conversationsRepository: SqliteConversationsRepository(() => database),
        attachmentsRepository: attachments,
        database: () => database,
        connector: _FakeMessageSocketConnector(socket),
      );
      const mediaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const incomingMediaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      final media = MediaWirePayload(
        mediaId: mediaId,
        key: base64Encode(List<int>.filled(32, 1)),
        iv: base64Encode(List<int>.filled(12, 2)),
        mime: 'image/jpeg',
        size: 12,
        fileName: 'photo.jpg',
        sha256: List<String>.filled(64, 'a').join(),
        kind: 'image',
      );

      try {
        final connecting = transport.connect();
        await Future<void>.delayed(Duration.zero);
        socket.receive({'type': 'connection.authenticated'});
        await connecting;

        final outgoingMessage = LocalMessage(
          id: 'media-outgoing',
          conversationId: 'conv_1234567890',
          senderNumber: 'me',
          type: 'image',
          body: '',
          createdAt: DateTime.utc(2026).toIso8601String(),
          status: 'pending',
        );
        await attachments.saveAttachment(
          LocalAttachment(
            id: 'attachment-outgoing',
            messageId: outgoingMessage.id,
            conversationId: outgoingMessage.conversationId,
            kind: 'image',
            mime: media.mime,
            fileName: media.fileName,
            sizeBytes: media.size,
            remoteId: media.mediaId,
            keyRef: MediaPayloadCodec.encodeKeyReference(media),
            status: 'downloaded',
            createdAt: outgoingMessage.createdAt,
          ),
        );
        final result = await transport.sendMedia(
          message: outgoingMessage,
          recipientNumber: '+91 12345 67890',
          displayName: 'Ada',
          mediaPayload: media.toJson(),
        );
        expect(result.queuedOffline, isFalse);

        final outgoingFrame = socket.sentFrames
            .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
            .singleWhere(
              (frame) =>
                  frame['type'] == 'message.send' &&
                  frame['messageId'] == outgoingMessage.id,
            );
        final decodedOutgoing = MessagePayloadCodec.decode(
          outgoingFrame['ciphertext'] as String,
        );
        expect(
          MediaPayloadCodec.parse(decodedOutgoing.mediaPayload).mediaId,
          mediaId,
        );

        socket.receive({
          'type': 'message.received',
          'messageId': 'media-incoming',
          'from': '+91 12345 67890',
          'ciphertext': MessagePayloadCodec.encodeMedia(
            'caption',
            media.toJson()..['mediaId'] = incomingMediaId,
          ),
          'createdAt': DateTime.utc(2026).toIso8601String(),
        });
        await _flushFrames();
        expect(
          (await messages.getMessageById('media-incoming'))?.type,
          'image',
        );
        final incomingAttachment = await attachments.getAttachmentByMessageId(
          'media-incoming',
        );
        expect(incomingAttachment?.status, 'remote');
        expect(incomingAttachment?.remoteId, incomingMediaId);
        expect(incomingAttachment?.keyRef, contains('"sha256"'));
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.delivered' &&
                    frame['messageId'] == 'media-incoming',
              ),
          isTrue,
        );
      } finally {
        await transport.dispose();
        await database.close();
      }
    },
  );

  test(
    'authenticates, sends text, persists it, and accepts incoming text',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final sessionStore = _FakeSecureSessionStore();
      final socket = _FakeMessageSocket();
      final api = _FakeMessageApi(sessionStore);
      final transport = WebSocketMessageTransport(
        endpoint: Uri.parse('wss://example.test/v1/ws'),
        api: api,
        sessionStore: sessionStore,
        messagesRepository: SqliteMessagesRepository(() => database),
        conversationsRepository: SqliteConversationsRepository(() => database),
        database: () => database,
        connector: _FakeMessageSocketConnector(socket),
      );

      try {
        final connecting = transport.connect();
        await Future<void>.delayed(Duration.zero);
        expect(jsonDecode(socket.sentFrames.single), {
          'type': 'connection.authenticate',
          'accessToken': 'access-token',
        });

        socket.receive({'type': 'connection.authenticated'});
        await connecting;
        expect(jsonDecode(socket.sentFrames[1]), {'type': 'queue.sync'});

        final outgoing = await transport.sendText(
          conversationId: 'conv_1234567890',
          recipientNumber: '+91 12345 67890',
          displayName: 'Ada',
          text: 'Hello 🌍',
        );
        final sendFrame =
            jsonDecode(socket.sentFrames[2]) as Map<String, dynamic>;
        expect(sendFrame['type'], 'message.send');
        expect(sendFrame['messageId'], outgoing.message.id);
        expect(sendFrame['to'], '+91 12345 67890');
        expect(
          MessagePayloadCodec.decode(sendFrame['ciphertext'] as String).text,
          'Hello 🌍',
        );
        expect(outgoing.queuedOffline, isFalse);

        final pending = await database
            .customSelect('SELECT messageId FROM pending_messages')
            .getSingle();
        expect(pending.read<String>('messageId'), outgoing.message.id);

        socket.receive({
          'type': 'message.accepted',
          'messageId': outgoing.message.id,
        });
        await _flushFrames();
        final sentMessage = await SqliteMessagesRepository(
          () => database,
        ).getMessageById(outgoing.message.id);
        expect(sentMessage?.status, 'sent');
        expect(
          await database
              .customSelect('SELECT messageId FROM pending_messages')
              .get(),
          isEmpty,
        );

        socket.receive({
          'type': 'message.received',
          'messageId': 'incoming-1',
          'from': '+91 12345 67890',
          'ciphertext': MessagePayloadCodec.encodeText(
            'Reply 🌱',
            linkPreviewJson:
                '{"url":"https://example.com/reply","title":"A reply"}',
          ),
          'createdAt': DateTime.utc(2026, 3, 10).toIso8601String(),
        });
        await _flushFrames();
        final incoming = await SqliteMessagesRepository(
          () => database,
        ).getMessageById('incoming-1');
        expect(incoming?.body, 'Reply 🌱');
        expect(incoming?.status, 'delivered');
        expect(jsonDecode(incoming!.linkPreviewJson!)['title'], 'A reply');
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.delivered' &&
                    frame['messageId'] == 'incoming-1',
              ),
          isTrue,
        );

        await transport.markConversationAsRead('conv_1234567890');
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.read' &&
                    frame['messageId'] == 'incoming-1',
              ),
          isTrue,
        );

        transport.setActiveConversation(
          'conv_1234567890',
          recipientNumber: '+91 12345 67890',
        );
        socket.receive({
          'type': 'message.received',
          'messageId': 'incoming-active',
          'from': '+91 12345 67890',
          'ciphertext': MessagePayloadCodec.encodeText('Active reply'),
        });
        await _flushFrames();
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.read' &&
                    frame['messageId'] == 'incoming-active',
              ),
          isTrue,
        );

        await PrivacySettingsRepository(
          () => database,
        ).setReadReceiptsEnabled(false);
        socket.receive({
          'type': 'message.received',
          'messageId': 'incoming-disabled',
          'from': '+91 12345 67890',
          'ciphertext': MessagePayloadCodec.encodeText('Private reply'),
        });
        socket.receive({
          'type': 'message.read',
          'messageId': outgoing.message.id,
        });
        await _flushFrames();
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.delivered' &&
                    frame['messageId'] == 'incoming-disabled',
              ),
          isTrue,
        );
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.read' &&
                    frame['messageId'] == 'incoming-disabled',
              ),
          isFalse,
        );
        expect(
          (await SqliteMessagesRepository(
            () => database,
          ).getMessageById(outgoing.message.id))?.status,
          'sent',
        );

        final mediaCiphertext = base64.encode(
          utf8.encode('{"text":"attachment","type":"image"}'),
        );
        socket.receive({
          'type': 'message.received',
          'messageId': 'incoming-media',
          'from': '+91 12345 67890',
          'ciphertext': mediaCiphertext,
        });
        await _flushFrames();
        expect(
          await SqliteMessagesRepository(
            () => database,
          ).getMessageById('incoming-media'),
          isNull,
        );
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'message.delivered' &&
                    frame['messageId'] == 'incoming-media',
              ),
          isFalse,
        );
      } finally {
        await transport.dispose();
        await database.close();
      }
    },
  );

  test('keeps unsent text in the local outbox when disconnected', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final sessionStore = _FakeSecureSessionStore();
    final socket = _FakeMessageSocket();
    final api = _FakeMessageApi(sessionStore);
    final transport = WebSocketMessageTransport(
      endpoint: Uri.parse('wss://example.test/v1/ws'),
      api: api,
      sessionStore: sessionStore,
      messagesRepository: SqliteMessagesRepository(() => database),
      conversationsRepository: SqliteConversationsRepository(() => database),
      database: () => database,
      connector: _FakeMessageSocketConnector(socket),
    );

    try {
      transport.setActiveConversation(
        'conv_1234567890',
        recipientNumber: '+91 12345 67890',
      );
      final result = await transport.sendText(
        conversationId: 'conv_1234567890',
        recipientNumber: '+91 12345 67890',
        displayName: 'Ada',
        text: 'Saved offline',
      );

      expect(result.queuedOffline, isTrue);
      expect(result.message.status, 'pending');
      final stored = await SqliteMessagesRepository(
        () => database,
      ).getMessageById(result.message.id);
      expect(stored?.body, 'Saved offline');
      expect(
        await database
            .customSelect('SELECT messageId FROM pending_messages')
            .get(),
        hasLength(1),
      );
      await database.customStatement(
        'INSERT INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
        ['+91 8400 111 222', DateTime.now().toUtc().toIso8601String()],
      );

      final connecting = transport.connect();
      await Future<void>.delayed(Duration.zero);
      socket.receive({'type': 'connection.authenticated'});
      await connecting;
      await _flushFrames();
      expect(
        socket.sentFrames
            .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
            .any(
              (frame) =>
                  frame['type'] == 'presence.subscribe' &&
                  frame['number'] == '+91 12345 67890',
            ),
        isTrue,
      );
      expect(api.blockedNumbers, ['+91 8400 111 222']);
      final replayedFrame = socket.sentFrames
          .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
          .singleWhere((frame) => frame['type'] == 'message.send');
      expect(replayedFrame['messageId'], result.message.id);
      expect(
        MessagePayloadCodec.decode(replayedFrame['ciphertext'] as String).text,
        'Saved offline',
      );
    } finally {
      await transport.dispose();
      await database.close();
    }
  });

  test('persists forwarded state for forwarded text messages', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final sessionStore = _FakeSecureSessionStore();
    final messagesRepository = SqliteMessagesRepository(() => database);
    final transport = WebSocketMessageTransport(
      endpoint: Uri.parse('wss://example.test/v1/ws'),
      api: _FakeMessageApi(sessionStore),
      sessionStore: sessionStore,
      messagesRepository: messagesRepository,
      conversationsRepository: SqliteConversationsRepository(() => database),
      database: () => database,
    );

    try {
      final result = await transport.sendText(
        conversationId: 'conv_1234567890',
        recipientNumber: '+91 12345 67890',
        displayName: 'Ada',
        text: 'Forwarded locally',
        isForwarded: true,
      );
      final stored = await messagesRepository.getMessageById(result.message.id);

      expect(result.queuedOffline, isTrue);
      expect(stored?.isForwarded, isTrue);
    } finally {
      await transport.dispose();
      await database.close();
    }
  });

  test('does not queue text to a locally blocked contact', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final sessionStore = _FakeSecureSessionStore();
    final transport = WebSocketMessageTransport(
      endpoint: Uri.parse('wss://example.test/v1/ws'),
      api: _FakeMessageApi(sessionStore),
      sessionStore: sessionStore,
      messagesRepository: SqliteMessagesRepository(() => database),
      conversationsRepository: SqliteConversationsRepository(() => database),
      database: () => database,
    );

    try {
      await database.customStatement(
        'INSERT INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
        ['+91 12345 67890', DateTime.now().toUtc().toIso8601String()],
      );
      await expectLater(
        transport.sendText(
          conversationId: 'conv_1234567890',
          recipientNumber: '+91 12345 67890',
          displayName: 'Ada',
          text: 'Do not send',
        ),
        throwsA(isA<StateError>()),
      );
      expect(
        await database
            .customSelect('SELECT messageId FROM pending_messages')
            .get(),
        isEmpty,
      );
    } finally {
      await transport.dispose();
      await database.close();
    }
  });

  test(
    'subscribes to presence and handles typing for the active contact',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final sessionStore = _FakeSecureSessionStore();
      final socket = _FakeMessageSocket();
      final transport = WebSocketMessageTransport(
        endpoint: Uri.parse('wss://example.test/v1/ws'),
        api: _FakeMessageApi(sessionStore),
        sessionStore: sessionStore,
        messagesRepository: SqliteMessagesRepository(() => database),
        conversationsRepository: SqliteConversationsRepository(() => database),
        database: () => database,
        connector: _FakeMessageSocketConnector(socket),
      );
      final liveUpdates = <ConversationLiveUpdate>[];
      final liveSubscription = transport.conversationLiveUpdates.listen(
        liveUpdates.add,
      );

      try {
        final connecting = transport.connect();
        await Future<void>.delayed(Duration.zero);
        socket.receive({'type': 'connection.authenticated'});
        await connecting;

        transport.setActiveConversation(
          'conv_1234567890',
          recipientNumber: '+91 12345 67890',
        );
        await Future<void>.delayed(Duration.zero);
        liveUpdates.clear();
        await transport.setTypingIndicator(true);
        await transport.setTypingIndicator(false);

        socket.receive({'type': 'presence.state', 'number': '+91 12345 67890'});
        socket.receive({
          'type': 'presence.online',
          'number': '+91 12345 67890',
        });
        socket.receive({'type': 'typing.start', 'from': '+91 12345 67890'});
        socket.receive({'type': 'typing.stop', 'from': '+91 11111 11111'});
        await _flushFrames();

        final frames = socket.sentFrames
            .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
            .toList();
        expect(
          frames.any(
            (frame) =>
                frame['type'] == 'presence.subscribe' &&
                frame['number'] == '+91 12345 67890',
          ),
          isTrue,
        );
        expect(
          frames.any(
            (frame) =>
                frame['type'] == 'typing.start' &&
                frame['to'] == '+91 12345 67890',
          ),
          isTrue,
        );
        expect(
          frames.any(
            (frame) =>
                frame['type'] == 'typing.stop' &&
                frame['to'] == '+91 12345 67890',
          ),
          isTrue,
        );
        expect(liveUpdates, hasLength(3));
        expect(liveUpdates[0].presenceChanged, isTrue);
        expect(liveUpdates[0].isOnline, isNull);
        expect(liveUpdates[1].isOnline, isTrue);
        expect(liveUpdates[2].isTyping, isTrue);

        await PrivacySettingsRepository(
          () => database,
        ).setTypingIndicatorsEnabled(false);
        await transport.setTypingIndicator(true);
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .where((frame) => frame['type'] == 'typing.start'),
          hasLength(1),
        );
        transport.setActiveConversation(null);
        expect(
          socket.sentFrames
              .map((frame) => jsonDecode(frame) as Map<String, dynamic>)
              .any(
                (frame) =>
                    frame['type'] == 'presence.unsubscribe' &&
                    frame['number'] == '+91 12345 67890',
              ),
          isTrue,
        );
      } finally {
        await liveSubscription.cancel();
        await transport.dispose();
        await database.close();
      }
    },
  );
}

Future<void> _flushFrames() async {
  await Future<void>.delayed(const Duration(milliseconds: 20));
}

class _FakeSecureSessionStore extends SecureSessionStore {
  @override
  Future<StoredVoxoraSession?> readSession() async => const StoredVoxoraSession(
    number: '+91 12345 67890',
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
  );
}

class _FakeMessageApi extends HttpVoxoraApi {
  _FakeMessageApi(SecureSessionStore sessionStore)
    : super(sessionStore: sessionStore);

  bool? typingIndicatorsEnabled = true;
  final blockedNumbers = <String>[];

  @override
  Future<bool?> getTypingIndicatorsEnabled() async => typingIndicatorsEnabled;

  @override
  Future<void> updateTypingIndicatorsEnabled(bool enabled) async {
    typingIndicatorsEnabled = enabled;
  }

  @override
  Future<List<String>> getBlockedNumbers() async => [...blockedNumbers];

  @override
  Future<void> blockNumber(String number) async {
    if (!blockedNumbers.contains(number)) blockedNumbers.add(number);
  }

  @override
  Future<void> unblockNumber(String number) async {
    blockedNumbers.remove(number);
  }
}

class _FakeMessageSocketConnector implements MessageSocketConnector {
  _FakeMessageSocketConnector(this.socket);

  final _FakeMessageSocket socket;

  @override
  Future<MessageSocket> connect(Uri endpoint) async => socket;
}

class _FakeMessageSocket implements MessageSocket {
  final _events = StreamController<Object?>.broadcast(sync: true);
  final sentFrames = <String>[];
  bool _isOpen = true;

  @override
  Stream<Object?> get events => _events.stream;

  @override
  bool get isOpen => _isOpen;

  @override
  int? get closeCode => null;

  @override
  String? get closeReason => null;

  @override
  set pingInterval(Duration? value) {}

  @override
  void send(String data) => sentFrames.add(data);

  void receive(Map<String, Object?> frame) => _events.add(jsonEncode(frame));

  @override
  Future<void> close([int? code, String? reason]) async {
    _isOpen = false;
    await _events.close();
  }
}
