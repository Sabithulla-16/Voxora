import 'package:drift/drift.dart';

import '../../services/account_database.dart';

class LocalMessage {
  const LocalMessage({
    required this.id,
    required this.conversationId,
    required this.senderNumber,
    required this.type,
    required this.body,
    required this.createdAt,
    required this.status,
    this.sentAt,
    this.deliveredAt,
    this.readAt,
    this.isForwarded = false,
    this.linkPreviewJson,
  });

  final String id;
  final String conversationId;
  final String senderNumber;
  final String type;
  final String body;
  final String createdAt;
  final String status;
  final String? sentAt;
  final String? deliveredAt;
  final String? readAt;
  final bool isForwarded;
  final String? linkPreviewJson;
}

abstract interface class MessagesRepository {
  Future<LocalMessage?> getMessageById(String messageId);

  Future<List<LocalMessage>> getMessages(
    String conversationId, {
    int limit = 30,
    String? before,
  });

  Future<List<LocalMessage>> searchMessages(
    String conversationId,
    String query, {
    int limit = 25,
    String? before,
  });

  Future<List<LocalMessage>> getMessagesAround(
    String conversationId,
    String messageId, {
    int count = 30,
  });

  Future<LocalMessage> addMessage(LocalMessage message);

  Future<void> updateMessageStatus(String messageId, String status);
}

class SqliteMessagesRepository implements MessagesRepository {
  const SqliteMessagesRepository(this._database);

  final VoxoraDatabase Function() _database;

  @override
  Future<LocalMessage?> getMessageById(String messageId) async {
    final rows = await _database()
        .customSelect(
          '''
          SELECT id, conversationId, senderNumber, type, body, createdAt,
                 status, sentAt, deliveredAt, readAt, isForwarded, linkPreview
          FROM messages WHERE id = ?
          ''',
          variables: [Variable.withString(messageId)],
        )
        .get();
    return rows.isEmpty ? null : _toMessage(rows.first);
  }

  @override
  Future<List<LocalMessage>> getMessages(
    String conversationId, {
    int limit = 30,
    String? before,
  }) async {
    if (limit <= 0) {
      throw ArgumentError.value(limit, 'limit', 'Must be greater than zero.');
    }

    final database = _database();
    final variables = <Variable<Object>>[Variable.withString(conversationId)];
    var beforeTimestamp = before;
    if (before != null) {
      final rows = await database
          .customSelect(
            'SELECT createdAt FROM messages WHERE id = ?',
            variables: [Variable.withString(before)],
          )
          .get();
      if (rows.isNotEmpty) {
        beforeTimestamp = rows.first.read<String>('createdAt');
      }
    }

    final whereBefore = beforeTimestamp == null ? '' : ' AND createdAt < ?';
    if (beforeTimestamp != null) {
      variables.add(Variable.withString(beforeTimestamp));
    }
    variables.add(Variable.withInt(limit));

    final rows = await database.customSelect('''
          SELECT id, conversationId, senderNumber, type, body, createdAt,
                 status, sentAt, deliveredAt, readAt, isForwarded, linkPreview
          FROM messages
          WHERE conversationId = ?$whereBefore
          ORDER BY createdAt DESC
          LIMIT ?
          ''', variables: variables).get();
    return rows.map(_toMessage).toList(growable: false);
  }

  @override
  Future<List<LocalMessage>> searchMessages(
    String conversationId,
    String query, {
    int limit = 25,
    String? before,
  }) async {
    if (limit <= 0) {
      throw ArgumentError.value(limit, 'limit', 'Must be greater than zero.');
    }
    final trimmed = query.trim();
    if (trimmed.isEmpty) return const [];
    final escaped = trimmed
        .replaceAll(r'\', r'\\')
        .replaceAll('%', r'\%')
        .replaceAll('_', r'\_');
    final variables = <Variable<Object>>[
      Variable.withString(conversationId),
      Variable.withString(escaped),
    ];
    var beforeClause = '';
    if (before != null) {
      final beforeRows = await _database()
          .customSelect(
            'SELECT createdAt, rowid FROM messages '
            'WHERE id = ? AND conversationId = ?',
            variables: [
              Variable.withString(before),
              Variable.withString(conversationId),
            ],
          )
          .get();
      if (beforeRows.isNotEmpty) {
        final timestamp = beforeRows.first.read<String>('createdAt');
        final rowId = beforeRows.first.read<int>('rowid');
        beforeClause = ' AND (createdAt < ? OR (createdAt = ? AND rowid < ?))';
        variables
          ..add(Variable.withString(timestamp))
          ..add(Variable.withString(timestamp))
          ..add(Variable.withInt(rowId));
      }
    }
    variables.add(Variable.withInt(limit));

    final rows = await _database().customSelect('''
          SELECT id, conversationId, senderNumber, type, body, createdAt,
                 status, sentAt, deliveredAt, readAt, isForwarded, linkPreview
          FROM messages
          WHERE conversationId = ?
            AND lower(body) LIKE lower('%' || ? || '%') ESCAPE char(92)
            $beforeClause
          ORDER BY createdAt DESC, rowid DESC
          LIMIT ?
          ''', variables: variables).get();
    return rows.map(_toMessage).toList(growable: false);
  }

  @override
  Future<List<LocalMessage>> getMessagesAround(
    String conversationId,
    String messageId, {
    int count = 30,
  }) async {
    if (count <= 0) {
      throw ArgumentError.value(count, 'count', 'Must be greater than zero.');
    }
    final midpoint = count ~/ 2;
    final rows = await _database()
        .customSelect(
          '''
          WITH ranked AS (
            SELECT id, conversationId, senderNumber, type, body, createdAt,
                   status, sentAt, deliveredAt, readAt, isForwarded, linkPreview,
                   ROW_NUMBER() OVER (ORDER BY createdAt DESC, rowid DESC) AS position
            FROM messages
            WHERE conversationId = ?
          ),
          target AS (
            SELECT position FROM ranked WHERE id = ?
          )
          SELECT ranked.id, ranked.conversationId, ranked.senderNumber,
                 ranked.type, ranked.body, ranked.createdAt, ranked.status,
                 ranked.sentAt, ranked.deliveredAt, ranked.readAt,
                 ranked.isForwarded, ranked.linkPreview
          FROM ranked, target
          WHERE ranked.position BETWEEN
                MAX(1, target.position - ?) AND
                MAX(1, target.position - ?) + ? - 1
          ORDER BY ranked.position ASC
          ''',
          variables: [
            Variable.withString(conversationId),
            Variable.withString(messageId),
            Variable.withInt(midpoint),
            Variable.withInt(midpoint),
            Variable.withInt(count),
          ],
        )
        .get();
    if (rows.isEmpty) {
      return const [];
    }
    return rows.map(_toMessage).toList(growable: false);
  }

  @override
  Future<LocalMessage> addMessage(LocalMessage message) async {
    await _database().customStatement(
      '''
      INSERT OR REPLACE INTO messages (
        id, conversationId, senderNumber, type, body, createdAt, status,
        sentAt, deliveredAt, readAt, isForwarded, linkPreview
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ''',
      [
        message.id,
        message.conversationId,
        message.senderNumber,
        message.type,
        message.body,
        message.createdAt,
        message.status,
        message.sentAt,
        message.deliveredAt,
        message.readAt,
        message.isForwarded ? 1 : 0,
        message.linkPreviewJson,
      ],
    );
    return message;
  }

  @override
  Future<void> updateMessageStatus(String messageId, String status) async {
    final timestamp = DateTime.now().toUtc().toIso8601String();
    final statement = switch (status) {
      'sent' =>
        'UPDATE messages SET status = ?, sentAt = COALESCE(sentAt, ?) WHERE id = ?',
      'delivered' =>
        'UPDATE messages SET status = ?, deliveredAt = COALESCE(deliveredAt, ?) WHERE id = ?',
      'read' =>
        'UPDATE messages SET status = ?, readAt = COALESCE(readAt, ?) WHERE id = ?',
      _ => 'UPDATE messages SET status = ? WHERE id = ?',
    };
    final variables = switch (status) {
      'sent' || 'delivered' || 'read' => [status, timestamp, messageId],
      _ => [status, messageId],
    };
    await _database().customStatement(statement, variables);
  }

  LocalMessage _toMessage(QueryRow row) {
    String? nullableString(String column) {
      final value = row.data[column];
      return value is String ? value : null;
    }

    return LocalMessage(
      id: row.read<String>('id'),
      conversationId: row.read<String>('conversationId'),
      senderNumber: row.read<String>('senderNumber'),
      type: row.read<String>('type'),
      body: row.read<String>('body'),
      createdAt: row.read<String>('createdAt'),
      status: row.read<String>('status'),
      sentAt: nullableString('sentAt'),
      deliveredAt: nullableString('deliveredAt'),
      readAt: nullableString('readAt'),
      isForwarded: row.data['isForwarded'] == 1,
      linkPreviewJson: nullableString('linkPreview'),
    );
  }
}
