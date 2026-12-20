import 'package:drift/drift.dart';

import '../../services/account_database.dart';

class ConversationSummary {
  const ConversationSummary({
    required this.id,
    required this.name,
    required this.lastMessage,
    required this.lastMessageTime,
    required this.rawTimestamp,
    required this.unreadCount,
    required this.isOutgoing,
    required this.deliveryStatus,
    this.phoneNumber,
    this.avatarUri,
    this.avatarInitials,
    this.avatarKind,
    this.avatarValue,
    this.isOnline = false,
    this.isMuted = false,
  });

  final String id;
  final String name;
  final String? phoneNumber;
  final String? avatarUri;
  final String? avatarInitials;
  final String? avatarKind;
  final String? avatarValue;
  final bool isOnline;
  final bool isMuted;
  final String lastMessage;
  final String lastMessageTime;
  final int rawTimestamp;
  final int unreadCount;
  final bool isOutgoing;
  final String? deliveryStatus;
}

abstract interface class ConversationsRepository {
  Future<List<ConversationSummary>> getConversations();

  Future<List<ConversationSummary>> searchConversations(String query);

  Future<ConversationSummary?> findByPhoneNumber(String phoneNumber);

  Future<void> markAsRead(String conversationId);

  Future<void> updateLastMessage({
    required String conversationId,
    required String name,
    required String phoneNumber,
    required String message,
    required String status,
    required int timestamp,
    required bool isOutgoing,
    required bool incrementUnread,
  });

  Future<void> updateDeliveryStatus(String conversationId, String status);
}

class SqliteConversationsRepository implements ConversationsRepository {
  const SqliteConversationsRepository(this._database);

  final VoxoraDatabase Function() _database;

  static const _select = '''
    SELECT
      c.id AS id,
      COALESCE(ct.name, c.name) AS name,
      c.phoneNumber AS phoneNumber,
      COALESCE(ct.avatarUri, c.avatarUri) AS avatarUri,
      COALESCE(ct.avatarInitials, c.avatarInitials) AS avatarInitials,
      COALESCE(ct.avatarKind, c.avatarKind) AS avatarKind,
      COALESCE(ct.avatarValue, c.avatarValue) AS avatarValue,
      COALESCE(c.isOnline, 0) AS isOnline,
      COALESCE(c.isMuted, 0) AS isMuted,
      c.lastMessage AS lastMessage,
      c.lastMessageTime AS lastMessageTime,
      c.rawTimestamp AS rawTimestamp,
      COALESCE(c.unreadCount, 0) AS unreadCount,
      COALESCE(c.isOutgoing, 0) AS isOutgoing,
      c.deliveryStatus AS deliveryStatus
    FROM conversations c
    LEFT JOIN contacts ct ON
      ct.phoneNumber = c.phoneNumber
      OR (
        c.phoneNumber IS NOT NULL
        AND LENGTH(REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', '')) >= 10
        AND REPLACE(REPLACE(ct.phoneNumber, '+', ''), ' ', '') LIKE
            '%' || SUBSTR(
              REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', ''),
              -10
            )
      )
  ''';

  @override
  Future<List<ConversationSummary>> getConversations() {
    return _load(
      '$_select GROUP BY c.id ORDER BY c.rawTimestamp DESC',
      const [],
    );
  }

  @override
  Future<List<ConversationSummary>> searchConversations(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return getConversations();

    final pattern = '%${trimmed.toLowerCase()}%';
    final digits = trimmed.replaceAll(RegExp(r'\D'), '');
    final conditions = <String>[
      'lower(COALESCE(ct.name, c.name)) LIKE ?',
      'lower(c.lastMessage) LIKE ?',
    ];
    final variables = <Variable<Object>>[
      Variable.withString(pattern),
      Variable.withString(pattern),
    ];
    if (digits.isNotEmpty) {
      conditions.add(
        "REPLACE(REPLACE(c.phoneNumber, '+', ''), ' ', '') LIKE ?",
      );
      variables.add(Variable.withString('%$digits%'));
    }

    return _load(
      '$_select WHERE ${conditions.join(' OR ')} '
      'GROUP BY c.id ORDER BY c.rawTimestamp DESC',
      variables,
    );
  }

  @override
  Future<ConversationSummary?> findByPhoneNumber(String phoneNumber) async {
    final digits = _digits(phoneNumber);
    if (digits.isEmpty) return null;
    final conversations = await getConversations();
    for (final conversation in conversations) {
      final candidate = _digits(conversation.phoneNumber ?? '');
      if (candidate == digits ||
          (candidate.length >= 10 &&
              digits.length >= 10 &&
              candidate.substring(candidate.length - 10) ==
                  digits.substring(digits.length - 10))) {
        return conversation;
      }
    }
    return null;
  }

  @override
  Future<void> markAsRead(String conversationId) async {
    await _database().customStatement(
      'UPDATE conversations SET unreadCount = 0 WHERE id = ?',
      [conversationId],
    );
  }

  @override
  Future<void> updateLastMessage({
    required String conversationId,
    required String name,
    required String phoneNumber,
    required String message,
    required String status,
    required int timestamp,
    required bool isOutgoing,
    required bool incrementUnread,
  }) async {
    final time = DateTime.fromMillisecondsSinceEpoch(timestamp).toLocal();
    final hour = time.hour % 12 == 0 ? 12 : time.hour % 12;
    final minute = time.minute.toString().padLeft(2, '0');
    final suffix = time.hour < 12 ? 'AM' : 'PM';
    final formattedTime = '$hour:$minute $suffix';
    await _database().customStatement(
      '''
      INSERT INTO conversations (
        id, name, phoneNumber, lastMessage, lastMessageTime, rawTimestamp,
        unreadCount, isOutgoing, deliveryStatus
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        lastMessage = excluded.lastMessage,
        lastMessageTime = excluded.lastMessageTime,
        rawTimestamp = excluded.rawTimestamp,
        unreadCount = CASE
          WHEN excluded.isOutgoing = 1 THEN 0
          WHEN ? = 1 THEN COALESCE(conversations.unreadCount, 0) + 1
          ELSE COALESCE(conversations.unreadCount, 0)
        END,
        isOutgoing = excluded.isOutgoing,
        deliveryStatus = excluded.deliveryStatus
      ''',
      [
        conversationId,
        name,
        phoneNumber,
        message,
        formattedTime,
        timestamp,
        isOutgoing ? 0 : (incrementUnread ? 1 : 0),
        isOutgoing ? 1 : 0,
        status,
        incrementUnread ? 1 : 0,
      ],
    );
  }

  @override
  Future<void> updateDeliveryStatus(
    String conversationId,
    String status,
  ) async {
    await _database().customStatement(
      'UPDATE conversations SET deliveryStatus = ? WHERE id = ?',
      [status, conversationId],
    );
  }

  Future<List<ConversationSummary>> _load(
    String sql,
    List<Variable<Object>> variables,
  ) async {
    final rows = await _database()
        .customSelect(sql, variables: variables)
        .get();
    return rows.map(_toSummary).toList(growable: false);
  }

  ConversationSummary _toSummary(QueryRow row) {
    String? stringValue(String column) {
      final value = row.data[column];
      return value is String ? value : null;
    }

    return ConversationSummary(
      id: row.read<String>('id'),
      name: row.read<String>('name'),
      phoneNumber: stringValue('phoneNumber'),
      avatarUri: stringValue('avatarUri'),
      avatarInitials: stringValue('avatarInitials'),
      avatarKind: stringValue('avatarKind'),
      avatarValue: stringValue('avatarValue'),
      isOnline: row.data['isOnline'] == 1,
      isMuted: row.data['isMuted'] == 1,
      lastMessage: row.read<String>('lastMessage'),
      lastMessageTime: row.read<String>('lastMessageTime'),
      rawTimestamp: row.read<int>('rawTimestamp'),
      unreadCount: row.read<int>('unreadCount'),
      isOutgoing: row.data['isOutgoing'] == 1,
      deliveryStatus: stringValue('deliveryStatus') ?? 'delivered',
    );
  }
}

String conversationIdForPhoneNumber(String phoneNumber) {
  final digits = _digits(phoneNumber);
  if (digits.isEmpty) return 'conv_empty';
  final suffix = digits.length >= 10
      ? digits.substring(digits.length - 10)
      : digits;
  return 'conv_$suffix';
}

String _digits(String value) => value.replaceAll(RegExp(r'\D'), '');
