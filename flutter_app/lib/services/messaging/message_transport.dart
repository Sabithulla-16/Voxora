import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:drift/drift.dart';

import '../../features/chats/attachments_repository.dart';
import '../../features/chats/conversations_repository.dart';
import '../../features/chats/messages_repository.dart';
import '../../features/contacts/blocked_contacts_repository.dart';
import '../../features/settings/privacy_settings_repository.dart';
import '../account_database.dart';
import '../secure_session_store.dart';
import '../voxora_api.dart';
import 'media_payload_codec.dart';
import 'message_payload_codec.dart';

enum MessageConnectionPhase {
  disconnected,
  connecting,
  connected,
  authenticated,
  signedOut,
  sessionRevoked,
}

String _mediaConversationPreview(MediaWirePayload? payload, String text) {
  if (text.trim().isNotEmpty) return text.trim();
  if (payload == null) return text;
  return switch (payload.kind) {
    'image' => 'Photo',
    'document' => 'Document: ${payload.fileName}',
    'voice' => 'Voice message',
    _ => 'Attachment',
  };
}

class MessageConnectionStatus {
  const MessageConnectionStatus(this.phase, {this.error});

  final MessageConnectionPhase phase;
  final String? error;
}

class MessageTransportUpdate {
  const MessageTransportUpdate({
    required this.messageId,
    required this.conversationId,
    this.status,
    this.error,
  });

  final String messageId;
  final String conversationId;
  final String? status;
  final String? error;
}

class ConversationLiveUpdate {
  const ConversationLiveUpdate({
    required this.conversationId,
    this.isTyping,
    this.isOnline,
    this.lastSeen,
    this.presenceChanged = false,
    this.error,
  });

  final String conversationId;
  final bool? isTyping;
  final bool? isOnline;
  final String? lastSeen;
  final bool presenceChanged;
  final String? error;
}

class MessageSendResult {
  const MessageSendResult({required this.message, required this.queuedOffline});

  final LocalMessage message;
  final bool queuedOffline;
}

abstract interface class MessageTransport {
  Stream<MessageTransportUpdate> get updates;

  Stream<LocalMessage> get incomingMessages;

  Stream<MessageConnectionStatus> get connectionUpdates;

  Stream<ConversationLiveUpdate> get conversationLiveUpdates;

  Stream<Map<String, Object?>> get callEvents;

  bool get isAuthenticated;

  bool sendRawEvent(Map<String, Object?> payload);

  Future<void> connect();

  Future<void> resume();

  Future<void> suspend();

  Future<void> dispose();

  void setActiveConversation(String? conversationId, {String? recipientNumber});

  Future<void> setTypingIndicator(bool isTyping);

  Future<void> markConversationAsRead(String conversationId);

  Future<MessageSendResult> sendText({
    required String conversationId,
    required String recipientNumber,
    required String displayName,
    required String text,
    bool isForwarded = false,
    String? linkPreviewJson,
  });

  Future<MessageSendResult> sendMedia({
    required LocalMessage message,
    required String recipientNumber,
    required String displayName,
    required Map<String, Object?> mediaPayload,
  });

  Future<bool> retryMessage(String messageId);
}

abstract interface class MessageSocket {
  Stream<Object?> get events;

  bool get isOpen;

  int? get closeCode;

  String? get closeReason;

  set pingInterval(Duration? value);

  void send(String data);

  Future<void> close([int? code, String? reason]);
}

abstract interface class MessageSocketConnector {
  Future<MessageSocket> connect(Uri endpoint);
}

class IoMessageSocketConnector implements MessageSocketConnector {
  const IoMessageSocketConnector();

  @override
  Future<MessageSocket> connect(Uri endpoint) async {
    final socket = await WebSocket.connect(endpoint.toString());
    return _IoMessageSocket(socket);
  }
}

class _IoMessageSocket implements MessageSocket {
  _IoMessageSocket(this._socket);

  final WebSocket _socket;

  @override
  Stream<Object?> get events => _socket.map<Object?>((event) => event);

  @override
  bool get isOpen => _socket.readyState == WebSocket.open;

  @override
  int? get closeCode => _socket.closeCode;

  @override
  String? get closeReason => _socket.closeReason;

  @override
  set pingInterval(Duration? value) => _socket.pingInterval = value;

  @override
  void send(String data) => _socket.add(data);

  @override
  Future<void> close([int? code, String? reason]) =>
      _socket.close(code, reason);
}

class WebSocketMessageTransport implements MessageTransport {
  WebSocketMessageTransport({
    required Uri endpoint,
    required this.api,
    required this.sessionStore,
    required this.messagesRepository,
    required this.conversationsRepository,
    required this.database,
    AttachmentsRepository? attachmentsRepository,
    BlockedContactsRepository? blockedContactsRepository,
    MessageSocketConnector connector = const IoMessageSocketConnector(),
  }) : _endpoint = endpoint,
       _connector = connector,
       _attachments =
           attachmentsRepository ?? SqliteAttachmentsRepository(database),
       _blockedContacts =
           blockedContactsRepository ??
           BlockedContactsRepository(database: database, api: api);

  final Uri _endpoint;
  final MessageSocketConnector _connector;
  final AttachmentsRepository _attachments;
  final BlockedContactsRepository _blockedContacts;
  final VoxoraApi api;
  final SecureSessionStore sessionStore;
  final MessagesRepository messagesRepository;
  final ConversationsRepository conversationsRepository;
  final VoxoraDatabase Function() database;
  late final PrivacySettingsRepository _privacySettings =
      PrivacySettingsRepository(database, api: api);

  final StreamController<MessageTransportUpdate> _updates =
      StreamController<MessageTransportUpdate>.broadcast();
  final StreamController<LocalMessage> _incomingMessages =
      StreamController<LocalMessage>.broadcast();
  final StreamController<MessageConnectionStatus> _connectionUpdates =
      StreamController<MessageConnectionStatus>.broadcast();
  final StreamController<ConversationLiveUpdate> _conversationLiveUpdates =
      StreamController<ConversationLiveUpdate>.broadcast();
  final StreamController<Map<String, Object?>> _callEvents =
      StreamController<Map<String, Object?>>.broadcast();
  final Map<String, Timer> _ackTimers = {};
  final Random _random = Random();

  MessageSocket? _socket;
  StreamSubscription<Object?>? _subscription;
  Completer<void>? _authentication;
  Future<void> _frameQueue = Future<void>.value();
  Timer? _reconnectTimer;
  Timer? _outgoingTypingTimer;
  Timer? _incomingTypingTimer;
  StoredVoxoraSession? _session;
  String? _activeConversationId;
  String? _activeRecipientNumber;
  DateTime? _lastTypingStartedAt;
  int _typingRequestId = 0;
  bool _isLocallyTyping = false;
  bool _isContactTyping = false;
  MessageConnectionPhase _phase = MessageConnectionPhase.disconnected;
  int _reconnectAttempts = 0;
  bool _connecting = false;
  bool _authenticated = false;
  bool _paused = false;
  bool _disposed = false;

  @override
  Stream<MessageTransportUpdate> get updates => _updates.stream;

  @override
  Stream<LocalMessage> get incomingMessages => _incomingMessages.stream;

  @override
  Stream<Map<String, Object?>> get callEvents => _callEvents.stream;

  @override
  bool get isAuthenticated => _authenticated;

  @override
  bool sendRawEvent(Map<String, Object?> payload) {
    if (!_authenticated || _socket == null) return false;
    _sendFrame(payload);
    return true;
  }

  @override
  Stream<MessageConnectionStatus> get connectionUpdates =>
      _connectionUpdates.stream;

  @override
  Stream<ConversationLiveUpdate> get conversationLiveUpdates =>
      _conversationLiveUpdates.stream;

  @override
  Future<void> connect() async {
    if (_paused ||
        _disposed ||
        _connecting ||
        _authenticated ||
        _phase == MessageConnectionPhase.sessionRevoked) {
      return;
    }

    _connecting = true;
    _setPhase(MessageConnectionPhase.connecting);
    try {
      final session = await sessionStore.readSession();
      if (session == null) {
        _setPhase(MessageConnectionPhase.signedOut);
        return;
      }
      _session = session;
      final socket = await _connector.connect(_endpoint);
      if (_paused || _disposed) {
        await socket.close(1000, 'Client paused');
        return;
      }

      _socket = socket;
      socket.pingInterval = const Duration(seconds: 30);
      _authentication = Completer<void>();
      _subscription = socket.events.listen(
        (event) => _enqueueFrame(socket, event),
        onError: (Object error, StackTrace stackTrace) {
          unawaited(_handleSocketEnd(socket, error: error));
        },
        onDone: () => unawaited(_handleSocketEnd(socket)),
        cancelOnError: true,
      );
      _setPhase(MessageConnectionPhase.connected);
      socket.send(
        jsonEncode({
          'type': 'connection.authenticate',
          'accessToken': session.accessToken,
        }),
      );
      await _authentication!.future.timeout(const Duration(seconds: 5));
    } catch (error) {
      if (!_paused && !_disposed) {
        if (_phase != MessageConnectionPhase.sessionRevoked) {
          _setPhase(MessageConnectionPhase.disconnected, error.toString());
          await _closeSocket();
          _scheduleReconnect();
        }
      }
    } finally {
      _connecting = false;
    }
  }

  @override
  Future<void> suspend() async {
    _paused = true;
    _stopOutgoingTyping();
    _clearIncomingTyping();
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    for (final timer in _ackTimers.values) {
      timer.cancel();
    }
    _ackTimers.clear();
    if (!(_authentication?.isCompleted ?? true)) {
      _authentication!.completeError(
        StateError('Connection paused before authentication.'),
      );
    }
    await _closeSocket(code: 1000, reason: 'App backgrounded');
    _setPhase(MessageConnectionPhase.disconnected);
  }

  @override
  Future<void> resume() {
    _paused = false;
    _reconnectAttempts = 0;
    return connect();
  }

  @override
  Future<void> dispose() async {
    if (_disposed) return;
    setActiveConversation(null);
    _disposed = true;
    _paused = true;
    _outgoingTypingTimer?.cancel();
    _clearIncomingTyping();
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    for (final timer in _ackTimers.values) {
      timer.cancel();
    }
    _ackTimers.clear();
    await _closeSocket(code: 1000, reason: 'Client disposed');
    await _updates.close();
    await _incomingMessages.close();
    await _connectionUpdates.close();
    await _conversationLiveUpdates.close();
    await _callEvents.close();
  }

  @override
  void setActiveConversation(
    String? conversationId, {
    String? recipientNumber,
  }) {
    final previousConversationId = _activeConversationId;
    final previousRecipientNumber = _activeRecipientNumber;
    if (previousConversationId == conversationId &&
        previousRecipientNumber == recipientNumber) {
      return;
    }
    _stopOutgoingTyping();
    _clearIncomingTyping();
    if (previousConversationId != null && previousRecipientNumber != null) {
      _sendFrame({
        'type': 'presence.unsubscribe',
        'number': previousRecipientNumber,
      });
    }
    _activeConversationId = conversationId;
    _activeRecipientNumber = recipientNumber;
    if (conversationId == null || recipientNumber == null) return;
    _emitConversationUpdate(
      ConversationLiveUpdate(
        conversationId: conversationId,
        isTyping: false,
        isOnline: null,
        lastSeen: null,
        presenceChanged: true,
      ),
    );
    if (_authenticated) _subscribeToActivePresence();
  }

  @override
  Future<void> setTypingIndicator(bool isTyping) async {
    final requestId = ++_typingRequestId;
    if (!isTyping) {
      _stopOutgoingTyping();
      return;
    }
    if (!await _privacySettings.typingIndicatorsEnabled() ||
        requestId != _typingRequestId) {
      return;
    }
    final recipient = _activeRecipientNumber;
    if (!_authenticated || recipient == null || recipient.isEmpty) return;

    final now = DateTime.now();
    final lastSent = _lastTypingStartedAt;
    if (!_isLocallyTyping ||
        lastSent == null ||
        now.difference(lastSent) >= const Duration(seconds: 3)) {
      if (_sendFrame({'type': 'typing.start', 'to': recipient})) {
        _isLocallyTyping = true;
        _lastTypingStartedAt = now;
      }
    }
    _outgoingTypingTimer?.cancel();
    _outgoingTypingTimer = Timer(
      const Duration(seconds: 5),
      _stopOutgoingTyping,
    );
  }

  @override
  Future<void> markConversationAsRead(String conversationId) async {
    await conversationsRepository.markAsRead(conversationId);
    if (!await _privacySettings.readReceiptsEnabled()) return;
    if (_session?.number == null) return;

    final messages = await messagesRepository.getMessages(
      conversationId,
      limit: 20,
    );
    for (final message in messages) {
      if (message.senderNumber == 'me') continue;
      _sendReadReceipt(message.id, message.senderNumber);
    }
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
    final trimmed = text.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError.value(text, 'text', 'Message cannot be empty.');
    }
    if (recipientNumber.trim().isEmpty) {
      throw ArgumentError.value(
        recipientNumber,
        'recipientNumber',
        'Recipient number is required.',
      );
    }
    if (await _blockedContacts.isBlocked(recipientNumber)) {
      throw StateError('Unblock this contact before sending a message.');
    }

    final messageId = _newMessageId();
    final createdAt = DateTime.now().toUtc().toIso8601String();
    final ciphertext = MessagePayloadCodec.encodeText(
      trimmed,
      linkPreviewJson: linkPreviewJson,
    );
    if (utf8.encode(ciphertext).length > 65536) {
      throw ArgumentError.value(
        text,
        'text',
        'Message exceeds the server limit.',
      );
    }
    final message = LocalMessage(
      id: messageId,
      conversationId: conversationId,
      senderNumber: 'me',
      type: 'text',
      body: trimmed,
      createdAt: createdAt,
      status: 'pending',
      isForwarded: isForwarded,
      linkPreviewJson: linkPreviewJson,
    );

    await database().transaction(() async {
      await messagesRepository.addMessage(message);
      await database().customStatement(
        '''
        INSERT OR REPLACE INTO pending_messages (
          messageId, conversationId, recipientNumber, body, createdAt, retryCount
        ) VALUES (?, ?, ?, ?, ?, COALESCE(
          (SELECT retryCount FROM pending_messages WHERE messageId = ?), 0
        ))
        ''',
        [
          message.id,
          conversationId,
          recipientNumber,
          trimmed,
          createdAt,
          message.id,
        ],
      );
      await conversationsRepository.updateLastMessage(
        conversationId: conversationId,
        name: displayName,
        phoneNumber: recipientNumber,
        message: trimmed,
        status: 'pending',
        timestamp: DateTime.parse(createdAt).millisecondsSinceEpoch,
        isOutgoing: true,
        incrementUnread: false,
      );
    });

    final sent = _sendFrame({
      'type': 'message.send',
      'messageId': messageId,
      'to': recipientNumber,
      'ciphertext': ciphertext,
    });
    if (sent) _startAcknowledgementTimer(message);
    return MessageSendResult(message: message, queuedOffline: !sent);
  }

  @override
  Future<MessageSendResult> sendMedia({
    required LocalMessage message,
    required String recipientNumber,
    required String displayName,
    required Map<String, Object?> mediaPayload,
  }) async {
    if (!const {'image', 'document', 'voice'}.contains(message.type)) {
      throw ArgumentError.value(message.type, 'message.type');
    }
    if (recipientNumber.trim().isEmpty) {
      throw ArgumentError.value(
        recipientNumber,
        'recipientNumber',
        'Recipient number is required.',
      );
    }
    if (await _blockedContacts.isBlocked(recipientNumber)) {
      throw StateError('Unblock this contact before sending a file.');
    }
    final payload = MediaPayloadCodec.parse(mediaPayload);
    final ciphertext = MessagePayloadCodec.encodeMedia(
      message.body,
      payload.toJson(),
    );
    if (utf8.encode(ciphertext).length > 65536) {
      throw ArgumentError.value(
        message.id,
        'message',
        'Media message exceeds the server limit.',
      );
    }

    final pendingMessage = LocalMessage(
      id: message.id,
      conversationId: message.conversationId,
      senderNumber: 'me',
      type: message.type,
      body: message.body,
      createdAt: message.createdAt,
      status: 'pending',
      isForwarded: message.isForwarded,
    );
    await database().transaction(() async {
      await messagesRepository.addMessage(pendingMessage);
      await database().customStatement(
        '''
        INSERT OR REPLACE INTO pending_messages (
          messageId, conversationId, recipientNumber, body, createdAt, retryCount
        ) VALUES (?, ?, ?, ?, ?, COALESCE(
          (SELECT retryCount FROM pending_messages WHERE messageId = ?), 0
        ))
        ''',
        [
          pendingMessage.id,
          pendingMessage.conversationId,
          recipientNumber,
          pendingMessage.body,
          pendingMessage.createdAt,
          pendingMessage.id,
        ],
      );
      await conversationsRepository.updateLastMessage(
        conversationId: pendingMessage.conversationId,
        name: displayName,
        phoneNumber: recipientNumber,
        message: _mediaConversationPreview(payload, pendingMessage.body),
        status: 'pending',
        timestamp: DateTime.parse(
          pendingMessage.createdAt,
        ).millisecondsSinceEpoch,
        isOutgoing: true,
        incrementUnread: false,
      );
    });

    final sent = _sendFrame({
      'type': 'message.send',
      'messageId': pendingMessage.id,
      'to': recipientNumber,
      'ciphertext': ciphertext,
    });
    if (sent) _startAcknowledgementTimer(pendingMessage);
    return MessageSendResult(message: pendingMessage, queuedOffline: !sent);
  }

  @override
  Future<bool> retryMessage(String messageId) async {
    final message = await messagesRepository.getMessageById(messageId);
    if (message == null) {
      throw StateError('Message $messageId is not available locally.');
    }
    if (message.type != 'text') {
      throw StateError(
        'Only text messages can be retried in this migration slice.',
      );
    }

    final rows = await database()
        .customSelect(
          'SELECT recipientNumber FROM pending_messages WHERE messageId = ?',
          variables: [Variable.withString(messageId)],
        )
        .get();
    final recipient = rows.isEmpty
        ? await _recipientFor(message.conversationId)
        : rows.first.read<String>('recipientNumber');
    if (await _blockedContacts.isBlocked(recipient)) {
      throw StateError('Unblock this contact before retrying the message.');
    }
    final createdAt = message.createdAt;

    await database().transaction(() async {
      await messagesRepository.updateMessageStatus(messageId, 'pending');
      await database().customStatement(
        '''
        INSERT OR REPLACE INTO pending_messages (
          messageId, conversationId, recipientNumber, body, createdAt, retryCount
        ) VALUES (?, ?, ?, ?, ?, COALESCE(
          (SELECT retryCount + 1 FROM pending_messages WHERE messageId = ?), 1
        ))
        ''',
        [
          message.id,
          message.conversationId,
          recipient,
          message.body,
          createdAt,
          message.id,
        ],
      );
      await conversationsRepository.updateDeliveryStatus(
        message.conversationId,
        'pending',
      );
    });

    final sent = _sendFrame({
      'type': 'message.send',
      'messageId': message.id,
      'to': recipient,
      'ciphertext': MessagePayloadCodec.encodeText(
        message.body,
        linkPreviewJson: message.linkPreviewJson,
      ),
    });
    if (sent) _startAcknowledgementTimer(message);
    _updates.add(
      MessageTransportUpdate(
        messageId: message.id,
        conversationId: message.conversationId,
        status: 'pending',
      ),
    );
    return sent;
  }

  void _enqueueFrame(MessageSocket socket, Object? frame) {
    _frameQueue = _frameQueue
        .then((_) => _handleFrame(socket, frame))
        .catchError((Object error, StackTrace stackTrace) {
          if (!_updates.isClosed) {
            _updates.add(
              MessageTransportUpdate(
                messageId: '',
                conversationId: '',
                error: error.toString(),
              ),
            );
          }
        });
  }

  Future<void> _handleFrame(MessageSocket socket, Object? frame) async {
    if (!identical(_socket, socket)) return;
    final raw = switch (frame) {
      String value => value,
      List<int> value => utf8.decode(value),
      _ => throw const FormatException('Unsupported WebSocket frame type.'),
    };
    final decoded = jsonDecode(raw);
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('WebSocket event must be a JSON object.');
    }

    switch (decoded['type']) {
      case 'connection.authenticated':
        _reconnectAttempts = 0;
        _authenticated = true;
        _setPhase(MessageConnectionPhase.authenticated);
        if (!(_authentication?.isCompleted ?? true)) {
          _authentication!.complete();
        }
        _sendFrame({'type': 'queue.sync'});
        await _resendPendingMessages();
        _subscribeToActivePresence();
        unawaited(_syncTypingPrivacyPreference());
        unawaited(_syncBlockedContacts());
        final activeConversationId = _activeConversationId;
        if (activeConversationId != null) {
          await markConversationAsRead(activeConversationId);
        }
        break;
      case 'message.accepted':
        final messageId = decoded['messageId'];
        if (messageId is String) await _updateStatus(messageId, 'sent');
        break;
      case 'message.failed':
        final messageId = decoded['messageId'];
        if (messageId is String) {
          final reason = decoded['reason'];
          await _updateStatus(
            messageId,
            'failed',
            error: reason is String ? reason : 'Message rejected by server.',
          );
        }
        break;
      case 'message.delivered':
        final messageId = decoded['messageId'];
        if (messageId is String) await _updateStatus(messageId, 'delivered');
        break;
      case 'message.read':
        final messageId = decoded['messageId'];
        if (messageId is String &&
            await _privacySettings.readReceiptsEnabled()) {
          await _updateStatus(messageId, 'read');
        }
        break;
      case 'message.received':
        await _handleIncoming(decoded);
        break;
      case 'queue.items':
        await _handleQueueItems(decoded['items']);
        break;
      case 'typing.start':
        _handleIncomingTyping(decoded, true);
        break;
      case 'typing.stop':
        _handleIncomingTyping(decoded, false);
        break;
      case 'presence.state':
        _handlePresenceState(decoded);
        break;
      case 'presence.online':
        _handlePresenceChange(decoded, online: true);
        break;
      case 'presence.offline':
        _handlePresenceChange(decoded, online: false);
        break;
      case 'presence.error':
        final conversationId = _activeConversationId;
        if (conversationId != null) {
          final message = decoded['message'];
          _emitConversationUpdate(
            ConversationLiveUpdate(
              conversationId: conversationId,
              error: message is String
                  ? message
                  : 'Presence subscription could not be updated.',
            ),
          );
        }
        break;
      default:
        if (decoded['type'] is String &&
            (decoded['type'] as String).startsWith('call.')) {
          if (!_callEvents.isClosed) {
            _callEvents.add(Map<String, Object?>.from(decoded));
          }
        }
    }
  }

  void _subscribeToActivePresence() {
    final number = _activeRecipientNumber;
    if (number == null || number.isEmpty || !_authenticated) return;
    _sendFrame({'type': 'presence.subscribe', 'number': number});
  }

  Future<void> _syncTypingPrivacyPreference() async {
    try {
      await _privacySettings.syncTypingIndicators();
    } on VoxoraApiFailure catch (error) {
      _notifyTypingPrivacySyncError(error.message);
    } on FormatException catch (error) {
      _notifyTypingPrivacySyncError(error.message);
    }
  }

  Future<void> _syncBlockedContacts() async {
    try {
      await _blockedContacts.syncWithServer();
    } on VoxoraApiFailure catch (error) {
      _notifyContactsSyncError(error.message);
    } on FormatException catch (error) {
      _notifyContactsSyncError(error.message);
    }
  }

  void _notifyContactsSyncError(String message) {
    final conversationId = _activeConversationId;
    if (conversationId == null) return;
    _emitConversationUpdate(
      ConversationLiveUpdate(
        conversationId: conversationId,
        error: 'Blocked contacts are waiting to sync: $message',
      ),
    );
  }

  void _notifyTypingPrivacySyncError(String message) {
    final conversationId = _activeConversationId;
    if (conversationId == null) return;
    _emitConversationUpdate(
      ConversationLiveUpdate(
        conversationId: conversationId,
        error: 'Typing privacy setting is still waiting to sync: $message',
      ),
    );
  }

  void _handlePresenceState(Map<String, dynamic> event) {
    final number = event['number'];
    if (number is! String || !_isActiveContact(number)) return;
    final online = event['online'];
    final lastSeen = event['lastSeen'];
    _emitConversationUpdate(
      ConversationLiveUpdate(
        conversationId: _activeConversationId!,
        isOnline: online is bool ? online : null,
        lastSeen: lastSeen is String ? lastSeen : null,
        presenceChanged: true,
      ),
    );
  }

  void _handlePresenceChange(
    Map<String, dynamic> event, {
    required bool online,
  }) {
    final number = event['number'];
    if (number is! String || !_isActiveContact(number)) return;
    final lastSeen = event['lastSeen'];
    _emitConversationUpdate(
      ConversationLiveUpdate(
        conversationId: _activeConversationId!,
        isOnline: online,
        lastSeen: lastSeen is String ? lastSeen : null,
        presenceChanged: true,
      ),
    );
  }

  void _handleIncomingTyping(Map<String, dynamic> event, bool isTyping) {
    final sender = event['from'];
    if (sender is! String || !_isActiveContact(sender)) return;
    _incomingTypingTimer?.cancel();
    _isContactTyping = isTyping;
    _emitConversationUpdate(
      ConversationLiveUpdate(
        conversationId: _activeConversationId!,
        isTyping: isTyping,
      ),
    );
    if (isTyping) {
      _incomingTypingTimer = Timer(
        const Duration(seconds: 6),
        _clearIncomingTyping,
      );
    }
  }

  bool _isActiveContact(String number) {
    final recipient = _activeRecipientNumber;
    return _activeConversationId != null &&
        recipient != null &&
        _normalizePhoneNumber(number) == _normalizePhoneNumber(recipient);
  }

  void _stopOutgoingTyping() {
    _typingRequestId++;
    _outgoingTypingTimer?.cancel();
    _outgoingTypingTimer = null;
    if (_isLocallyTyping) {
      final recipient = _activeRecipientNumber;
      if (recipient != null) {
        _sendFrame({'type': 'typing.stop', 'to': recipient});
      }
    }
    _isLocallyTyping = false;
    _lastTypingStartedAt = null;
  }

  void _clearIncomingTyping() {
    _incomingTypingTimer?.cancel();
    _incomingTypingTimer = null;
    if (!_isContactTyping) return;
    _isContactTyping = false;
    final conversationId = _activeConversationId;
    if (conversationId != null) {
      _emitConversationUpdate(
        ConversationLiveUpdate(conversationId: conversationId, isTyping: false),
      );
    }
  }

  void _emitConversationUpdate(ConversationLiveUpdate update) {
    if (!_conversationLiveUpdates.isClosed) {
      _conversationLiveUpdates.add(update);
    }
  }

  Future<void> _handleQueueItems(Object? rawItems) async {
    if (rawItems is! List) return;
    final acknowledged = <String>[];
    for (final item in rawItems) {
      if (item is! Map<String, dynamic>) continue;
      final messageId = item['messageId'];
      if (messageId is! String || messageId.isEmpty) continue;

      if (item['kind'] == 'message') {
        final accepted = await _handleIncoming(item);
        if (accepted) acknowledged.add(messageId);
      } else if (item['kind'] == 'receipt') {
        final receiptType = item['receiptType'];
        if (receiptType == 'read' &&
            !await _privacySettings.readReceiptsEnabled()) {
          acknowledged.add(messageId);
          continue;
        }
        final status = receiptType == 'read' ? 'read' : 'delivered';
        final updated = await _updateStatus(messageId, status);
        if (updated) acknowledged.add(messageId);
      }
    }
    if (acknowledged.isNotEmpty) {
      _sendFrame({'type': 'queue.acknowledge', 'ids': acknowledged});
    }
  }

  Future<bool> _handleIncoming(Map<String, dynamic> event) async {
    final messageId = event['messageId'];
    final sender = event['from'] ?? event['sender'];
    final ciphertext = event['ciphertext'];
    if (messageId is! String ||
        messageId.isEmpty ||
        sender is! String ||
        sender.isEmpty ||
        ciphertext is! String ||
        ciphertext.isEmpty) {
      throw const FormatException('Incoming message event is incomplete.');
    }

    final existing = await messagesRepository.getMessageById(messageId);
    if (existing != null) {
      _sendDeliveredReceipt(messageId, sender);
      return true;
    }

    final payload = MessagePayloadCodec.decode(ciphertext);
    MediaWirePayload? mediaPayload;
    if (payload.type == 'media') {
      mediaPayload = MediaPayloadCodec.parse(payload.mediaPayload);
    } else if (payload.type != 'text') {
      _updates.add(
        MessageTransportUpdate(
          messageId: messageId,
          conversationId: conversationIdForPhoneNumber(sender),
          error:
              'This message type is not migrated yet; it remains on the server queue.',
        ),
      );
      return false;
    }

    final conversationId = conversationIdForPhoneNumber(sender);
    final timestamp = _parseTimestamp(event['createdAt']);
    final createdAt = DateTime.fromMillisecondsSinceEpoch(
      timestamp,
      isUtc: true,
    ).toIso8601String();
    final isActive = _activeConversationId == conversationId;
    final contactName = await _contactName(sender);
    final message = LocalMessage(
      id: messageId,
      conversationId: conversationId,
      senderNumber: sender,
      type: mediaPayload?.kind ?? 'text',
      body: payload.text,
      createdAt: createdAt,
      status: 'delivered',
      linkPreviewJson: payload.linkPreviewJson,
    );

    await database().transaction(() async {
      if (mediaPayload != null) {
        await _attachments.saveAttachment(
          LocalAttachment(
            id: _newMessageId(),
            messageId: messageId,
            conversationId: conversationId,
            kind: mediaPayload.kind,
            mime: mediaPayload.mime,
            fileName: mediaPayload.fileName,
            sizeBytes: mediaPayload.size,
            width: mediaPayload.width,
            height: mediaPayload.height,
            durationMs: mediaPayload.durationMs,
            waveform: mediaPayload.waveform,
            isListened: false,
            thumbBase64: mediaPayload.thumb,
            remoteId: mediaPayload.mediaId,
            keyRef: MediaPayloadCodec.encodeKeyReference(mediaPayload),
            status: 'remote',
            progress: 0,
            createdAt: createdAt,
          ),
        );
      }
      await messagesRepository.addMessage(message);
      await conversationsRepository.updateLastMessage(
        conversationId: conversationId,
        name: contactName ?? sender,
        phoneNumber: sender,
        message: _mediaConversationPreview(mediaPayload, payload.text),
        status: 'delivered',
        timestamp: timestamp,
        isOutgoing: false,
        incrementUnread: !isActive,
      );
      if (isActive) await conversationsRepository.markAsRead(conversationId);
    });

    _incomingMessages.add(message);
    _sendDeliveredReceipt(messageId, sender);
    if (isActive && await _privacySettings.readReceiptsEnabled()) {
      _sendReadReceipt(messageId, sender);
    }
    return true;
  }

  void _sendReadReceipt(String messageId, String senderNumber) {
    if (senderNumber.isEmpty || senderNumber == 'me') return;
    _sendFrame({
      'type': 'message.read',
      'messageId': messageId,
      'from': senderNumber,
    });
  }

  void _sendDeliveredReceipt(String messageId, String senderNumber) {
    if (senderNumber.isEmpty || senderNumber == 'me') return;
    _sendFrame({
      'type': 'message.delivered',
      'messageId': messageId,
      'from': senderNumber,
    });
  }

  Future<void> _resendPendingMessages() async {
    final rows = await database()
        .customSelect(
          'SELECT messageId, conversationId, recipientNumber, body, createdAt '
          'FROM pending_messages ORDER BY createdAt ASC',
        )
        .get();

    for (final row in rows) {
      if (!_authenticated) return;
      final messageId = row.read<String>('messageId');
      final message = await messagesRepository.getMessageById(messageId);
      final recipient = row.read<String>('recipientNumber');
      if (await _blockedContacts.isBlocked(recipient)) continue;
      final body = message?.body ?? row.read<String>('body');
      String ciphertext;
      if (message == null || message.type == 'text') {
        ciphertext = MessagePayloadCodec.encodeText(
          body,
          linkPreviewJson: message?.linkPreviewJson,
        );
      } else if (const {'image', 'document', 'voice'}.contains(message.type)) {
        try {
          final attachment = await _attachments.getAttachmentByMessageId(
            messageId,
          );
          if (attachment == null) {
            throw const FormatException('Pending media attachment is missing.');
          }
          ciphertext = MessagePayloadCodec.encodeMedia(
            body,
            MediaPayloadCodec.fromAttachment(attachment).toJson(),
          );
        } on FormatException catch (error) {
          await _updateStatus(messageId, 'failed', error: error.toString());
          continue;
        }
      } else {
        continue;
      }
      if (utf8.encode(ciphertext).length > 65536) {
        await _updateStatus(
          messageId,
          'failed',
          error: 'Message exceeds the server payload limit.',
        );
        continue;
      }
      final sent = _sendFrame({
        'type': 'message.send',
        'messageId': messageId,
        'to': recipient,
        'ciphertext': ciphertext,
      });
      if (sent && message != null) _startAcknowledgementTimer(message);
      if (!sent) return;
    }
  }

  Future<bool> _updateStatus(
    String messageId,
    String status, {
    String? error,
  }) async {
    final message = await messagesRepository.getMessageById(messageId);
    if (message == null) return false;
    _ackTimers.remove(messageId)?.cancel();
    await messagesRepository.updateMessageStatus(messageId, status);
    await conversationsRepository.updateDeliveryStatus(
      message.conversationId,
      status,
    );
    if (!_updates.isClosed) {
      _updates.add(
        MessageTransportUpdate(
          messageId: messageId,
          conversationId: message.conversationId,
          status: status,
          error: error,
        ),
      );
    }
    if (status == 'sent' || status == 'delivered' || status == 'read') {
      await database().customStatement(
        'DELETE FROM pending_messages WHERE messageId = ?',
        [messageId],
      );
    }
    return true;
  }

  void _startAcknowledgementTimer(LocalMessage message) {
    _ackTimers.remove(message.id)?.cancel();
    _ackTimers[message.id] = Timer(const Duration(seconds: 10), () {
      unawaited(
        _updateStatus(
          message.id,
          'failed',
          error: 'Message send timed out. It will retry when connected.',
        ),
      );
    });
  }

  bool _sendFrame(Map<String, Object?> frame) {
    final socket = _socket;
    if (!_authenticated || socket == null || !socket.isOpen) return false;
    try {
      socket.send(jsonEncode(frame));
      return true;
    } on Exception catch (error) {
      _setPhase(MessageConnectionPhase.disconnected, error.toString());
      unawaited(_handleSocketEnd(socket, error: error));
      return false;
    }
  }

  Future<void> _handleSocketEnd(MessageSocket socket, {Object? error}) async {
    if (!identical(_socket, socket)) return;
    final closeCode = socket.closeCode;
    final closeReason = socket.closeReason;
    _socket = null;
    _authenticated = false;
    _subscription = null;
    _stopOutgoingTyping();
    _clearIncomingTyping();
    if (!(_authentication?.isCompleted ?? true)) {
      _authentication!.completeError(
        error ?? StateError(closeReason ?? 'WebSocket closed before auth.'),
      );
    }
    if (_paused || _disposed) return;

    if (closeCode == 4002 || closeCode == 4003) {
      _setPhase(
        MessageConnectionPhase.sessionRevoked,
        closeCode == 4003
            ? 'This account was signed in on another device.'
            : 'This account session has been revoked.',
      );
      return;
    }
    if (closeCode == 4001) {
      try {
        final session = await sessionStore.readSession();
        if (session != null) _session = await api.refreshSession(session);
      } catch (refreshError) {
        _setPhase(
          MessageConnectionPhase.disconnected,
          'Could not refresh the messaging session: $refreshError',
        );
      }
    }
    _setPhase(
      MessageConnectionPhase.disconnected,
      error?.toString() ?? closeReason,
    );
    _scheduleReconnect(
      closeCode == 1012 ? const Duration(milliseconds: 2500) : null,
    );
  }

  Future<void> _closeSocket({int? code, String? reason}) async {
    final socket = _socket;
    _socket = null;
    _authenticated = false;
    final subscription = _subscription;
    _subscription = null;
    if (subscription != null) await subscription.cancel();
    if (socket != null) await socket.close(code, reason);
  }

  void _scheduleReconnect([Duration? requestedDelay]) {
    if (_paused || _disposed || _reconnectTimer != null) return;
    final exponential = min(60000, 1000 * pow(1.5, _reconnectAttempts).round());
    final delay =
        requestedDelay ??
        Duration(milliseconds: exponential + _random.nextInt(500));
    _reconnectAttempts++;
    _reconnectTimer = Timer(delay, () {
      _reconnectTimer = null;
      unawaited(connect());
    });
  }

  void _setPhase(MessageConnectionPhase phase, [String? error]) {
    _phase = phase;
    if (!_connectionUpdates.isClosed) {
      _connectionUpdates.add(MessageConnectionStatus(phase, error: error));
    }
  }

  Future<String?> _contactName(String number) async {
    final digits = number.replaceAll(RegExp(r'\D'), '');
    final suffix = digits.length > 10
        ? digits.substring(digits.length - 10)
        : digits;
    final rows = await database()
        .customSelect(
          '''
          SELECT name FROM contacts
          WHERE phoneNumber = ?
             OR REPLACE(REPLACE(phoneNumber, '+', ''), ' ', '') LIKE ?
          LIMIT 1
          ''',
          variables: [
            Variable.withString(number),
            Variable.withString('%$suffix'),
          ],
        )
        .get();
    return rows.isEmpty ? null : rows.first.read<String>('name');
  }

  Future<String> _recipientFor(String conversationId) async {
    if (_activeConversationId == conversationId &&
        _activeRecipientNumber != null &&
        _activeRecipientNumber!.isNotEmpty) {
      return _activeRecipientNumber!;
    }
    final rows = await database()
        .customSelect(
          'SELECT phoneNumber FROM conversations WHERE id = ?',
          variables: [Variable.withString(conversationId)],
        )
        .get();
    if (rows.isEmpty) {
      throw StateError('Recipient number is missing for this conversation.');
    }
    final number = rows.first.data['phoneNumber'];
    if (number is! String || number.isEmpty) {
      throw StateError('Recipient number is missing for this conversation.');
    }
    return number;
  }
}

Uri defaultVoxoraWebSocketEndpoint() {
  final base = Uri.parse(
    const String.fromEnvironment(
      'VOXORA_API_URL',
      defaultValue: 'https://voxora.valtry.dev',
    ),
  );
  final scheme = switch (base.scheme) {
    'https' => 'wss',
    'http' => 'ws',
    _ => throw FormatException('Unsupported Voxora API URL scheme.'),
  };
  final basePath = base.path.endsWith('/')
      ? base.path.substring(0, base.path.length - 1)
      : base.path;
  return base.replace(
    scheme: scheme,
    path: '$basePath/v1/ws',
    query: '',
    fragment: '',
  );
}

int _parseTimestamp(Object? value) {
  if (value is int) return value;
  if (value is num) return value.toInt();
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed.millisecondsSinceEpoch;
  }
  return DateTime.now().toUtc().millisecondsSinceEpoch;
}

String _normalizePhoneNumber(String number) {
  final digits = number.replaceAll(RegExp(r'\D'), '');
  return digits.length > 10 ? digits.substring(digits.length - 10) : digits;
}

String _newMessageId() {
  final bytes = List<int>.generate(16, (_) => Random.secure().nextInt(256));
  bytes[6] = (bytes[6] & 0x0F) | 0x40;
  bytes[8] = (bytes[8] & 0x3F) | 0x80;
  final hex = bytes
      .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
      .join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
      '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}
