import 'dart:convert';

import 'package:drift/drift.dart';

import '../../services/account_database.dart';

class LocalAttachment {
  const LocalAttachment({
    required this.id,
    required this.messageId,
    required this.conversationId,
    required this.kind,
    required this.mime,
    required this.fileName,
    required this.sizeBytes,
    required this.status,
    required this.createdAt,
    this.width,
    this.height,
    this.durationMs,
    this.waveform,
    this.isListened = false,
    this.localPath,
    this.thumbBase64,
    this.remoteId,
    this.keyRef,
    this.progress = 0,
    this.errorReason,
  });

  final String id;
  final String messageId;
  final String conversationId;
  final String kind;
  final String mime;
  final String fileName;
  final int sizeBytes;
  final int? width;
  final int? height;
  final int? durationMs;
  final List<double>? waveform;
  final bool isListened;
  final String? localPath;
  final String? thumbBase64;
  final String? remoteId;
  final String? keyRef;
  final String status;
  final double progress;
  final String? errorReason;
  final String createdAt;

  LocalAttachment copyWith({
    int? sizeBytes,
    int? width,
    int? height,
    int? durationMs,
    List<double>? waveform,
    bool? isListened,
    String? localPath,
    bool clearLocalPath = false,
    String? thumbBase64,
    String? remoteId,
    bool clearRemoteId = false,
    String? keyRef,
    bool clearKeyRef = false,
    String? status,
    double? progress,
    String? errorReason,
    bool clearErrorReason = false,
  }) {
    return LocalAttachment(
      id: id,
      messageId: messageId,
      conversationId: conversationId,
      kind: kind,
      mime: mime,
      fileName: fileName,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      width: width ?? this.width,
      height: height ?? this.height,
      durationMs: durationMs ?? this.durationMs,
      waveform: waveform ?? this.waveform,
      isListened: isListened ?? this.isListened,
      localPath: clearLocalPath ? null : localPath ?? this.localPath,
      thumbBase64: thumbBase64 ?? this.thumbBase64,
      remoteId: clearRemoteId ? null : remoteId ?? this.remoteId,
      keyRef: clearKeyRef ? null : keyRef ?? this.keyRef,
      status: status ?? this.status,
      progress: progress ?? this.progress,
      errorReason: clearErrorReason ? null : errorReason ?? this.errorReason,
      createdAt: createdAt,
    );
  }
}

abstract interface class AttachmentsRepository {
  Future<LocalAttachment?> getAttachmentById(String id);

  Future<LocalAttachment?> getAttachmentByMessageId(String messageId);

  Future<List<LocalAttachment>> getAttachmentsForConversation(
    String conversationId,
  );

  Future<void> saveAttachment(LocalAttachment attachment);
}

class SqliteAttachmentsRepository implements AttachmentsRepository {
  const SqliteAttachmentsRepository(this._database);

  final VoxoraDatabase Function() _database;

  @override
  Future<LocalAttachment?> getAttachmentById(String id) async {
    final rows = await _database()
        .customSelect(
          'SELECT * FROM attachments WHERE id = ?',
          variables: [Variable.withString(id)],
        )
        .get();
    return rows.isEmpty ? null : _toAttachment(rows.first);
  }

  @override
  Future<LocalAttachment?> getAttachmentByMessageId(String messageId) async {
    final rows = await _database()
        .customSelect(
          '''
          SELECT * FROM attachments
          WHERE messageId = ?
          ORDER BY rowid DESC
          LIMIT 1
          ''',
          variables: [Variable.withString(messageId)],
        )
        .get();
    return rows.isEmpty ? null : _toAttachment(rows.first);
  }

  @override
  Future<List<LocalAttachment>> getAttachmentsForConversation(
    String conversationId,
  ) async {
    final rows = await _database()
        .customSelect(
          '''
          SELECT * FROM attachments
          WHERE conversationId = ?
          ORDER BY createdAt DESC, rowid DESC
          ''',
          variables: [Variable.withString(conversationId)],
        )
        .get();
    return rows.map(_toAttachment).toList(growable: false);
  }

  @override
  Future<void> saveAttachment(LocalAttachment attachment) async {
    await _database().customStatement(
      '''
      INSERT OR REPLACE INTO attachments (
        id, messageId, conversationId, kind, mime, fileName, sizeBytes,
        width, height, durationMs, waveform, isListened, localPath, thumbBase64,
        remoteId, keyRef, status, progress, errorReason, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ''',
      [
        attachment.id,
        attachment.messageId,
        attachment.conversationId,
        attachment.kind,
        attachment.mime,
        attachment.fileName,
        attachment.sizeBytes,
        attachment.width,
        attachment.height,
        attachment.durationMs,
        attachment.waveform == null ? null : jsonEncode(attachment.waveform),
        attachment.isListened ? 1 : 0,
        attachment.localPath,
        attachment.thumbBase64,
        attachment.remoteId,
        attachment.keyRef,
        attachment.status,
        attachment.progress,
        attachment.errorReason,
        attachment.createdAt,
      ],
    );
  }

  LocalAttachment _toAttachment(QueryRow row) {
    String? nullableString(String column) {
      final value = row.data[column];
      return value is String ? value : null;
    }

    int? nullableInt(String column) {
      final value = row.data[column];
      return value is int ? value : null;
    }

    List<double>? waveform;
    final rawWaveform = nullableString('waveform');
    if (rawWaveform != null) {
      final decoded = jsonDecode(rawWaveform);
      if (decoded is List) {
        waveform = decoded
            .whereType<num>()
            .map((value) => value.toDouble())
            .toList();
      }
    }
    final rawProgress = row.data['progress'];

    return LocalAttachment(
      id: row.read<String>('id'),
      messageId: row.read<String>('messageId'),
      conversationId: row.read<String>('conversationId'),
      kind: row.read<String>('kind'),
      mime: row.read<String>('mime'),
      fileName: row.read<String>('fileName'),
      sizeBytes: row.read<int>('sizeBytes'),
      width: nullableInt('width'),
      height: nullableInt('height'),
      durationMs: nullableInt('durationMs'),
      waveform: waveform,
      isListened: row.data['isListened'] == 1,
      localPath: nullableString('localPath'),
      thumbBase64: nullableString('thumbBase64'),
      remoteId: nullableString('remoteId'),
      keyRef: nullableString('keyRef'),
      status: row.read<String>('status'),
      progress: rawProgress is num ? rawProgress.toDouble() : 0,
      errorReason: nullableString('errorReason'),
      createdAt: row.read<String>('createdAt'),
    );
  }
}
