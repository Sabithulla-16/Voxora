import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path_provider/path_provider.dart';

import 'account_scope.dart';

abstract interface class AccountDatabase {
  VoxoraDatabase? get activeDatabase;

  Future<void> openFor(VoxoraAccountScope scope);

  Future<void> close();
}

class DriftAccountDatabase implements AccountDatabase {
  VoxoraDatabase? _database;
  String? _databaseName;
  Future<void>? _opening;
  String? _openingName;

  @override
  VoxoraDatabase? get activeDatabase => _database;

  @override
  Future<void> openFor(VoxoraAccountScope scope) {
    if (_database != null && _databaseName == scope.databaseName) {
      return Future<void>.value();
    }
    if (_opening != null && _openingName == scope.databaseName) {
      return _opening!;
    }

    final opening = _open(scope);
    _opening = opening;
    _openingName = scope.databaseName;
    return opening.whenComplete(() {
      if (identical(_opening, opening)) {
        _opening = null;
        _openingName = null;
      }
    });
  }

  Future<void> _open(VoxoraAccountScope scope) async {
    if (_database != null) await close();

    final documents = await getApplicationDocumentsDirectory();
    final separator = Platform.pathSeparator;
    final sqliteDirectory = Directory('${documents.path}${separator}SQLite');
    await sqliteDirectory.create(recursive: true);
    final file = File('${sqliteDirectory.path}$separator${scope.databaseName}');
    final database = VoxoraDatabase(
      NativeDatabase.createInBackground(
        file,
        setup: (database) {
          database.execute('PRAGMA journal_mode = WAL');
        },
      ),
    );

    try {
      await database.customSelect('SELECT 1').get();
      _database = database;
      _databaseName = scope.databaseName;
    } catch (_) {
      await database.close();
      rethrow;
    }
  }

  @override
  Future<void> close() async {
    final database = _database;
    if (database == null) return;
    await database.close();
    _database = null;
    _databaseName = null;
  }
}

class VoxoraDatabase extends GeneratedDatabase {
  VoxoraDatabase(super.executor);

  @override
  int get schemaVersion => 9;

  @override
  Iterable<TableInfo> get allTables => const [];

  @override
  MigrationStrategy get migration => MigrationStrategy(
    onCreate: (_) => _runOrderedMigrations(),
    onUpgrade: (_, _, _) => _runOrderedMigrations(),
  );

  Future<void> _runOrderedMigrations() async {
    await customStatement('''
      CREATE TABLE IF NOT EXISTS migrations (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    ''');

    final appliedRows = await customSelect(
      'SELECT id FROM migrations ORDER BY id ASC',
    ).get();
    final appliedIds = appliedRows.map((row) => row.read<int>('id')).toSet();

    for (final migration in _migrations) {
      if (appliedIds.contains(migration.id)) continue;
      await transaction(() async {
        await migration.apply();
        await customStatement(
          'INSERT INTO migrations (id, name, applied_at) VALUES (?, ?, ?)',
          [
            migration.id,
            migration.name,
            DateTime.now().toUtc().toIso8601String(),
          ],
        );
      });
    }
  }

  Future<bool> _hasColumn(String table, String column) async {
    final rows = await customSelect('PRAGMA table_info("$table")').get();
    return rows.any((row) => row.read<String>('name') == column);
  }

  Future<void> _addColumn(
    String table,
    String column,
    String definition,
  ) async {
    if (!await _hasColumn(table, column)) {
      await customStatement(
        'ALTER TABLE "$table" ADD COLUMN "$column" $definition',
      );
    }
  }

  List<_VoxoraMigration> get _migrations => [
    _VoxoraMigration(1, '001_initial_schema', () async {
      await customStatement('''
        CREATE TABLE IF NOT EXISTS contacts (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          phoneNumber TEXT NOT NULL UNIQUE,
          avatarUri TEXT,
          avatarInitials TEXT,
          status TEXT,
          isOnline INTEGER DEFAULT 0,
          createdAt TEXT NOT NULL
        )
      ''');
      await customStatement('''
        CREATE TABLE IF NOT EXISTS blocked (
          phoneNumber TEXT PRIMARY KEY NOT NULL,
          createdAt TEXT NOT NULL
        )
      ''');
      await customStatement('''
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          phoneNumber TEXT,
          avatarUri TEXT,
          avatarInitials TEXT,
          isOnline INTEGER DEFAULT 0,
          isMuted INTEGER DEFAULT 0,
          isEncrypted INTEGER DEFAULT 1,
          lastMessage TEXT NOT NULL,
          lastMessageTime TEXT NOT NULL,
          rawTimestamp INTEGER NOT NULL,
          unreadCount INTEGER DEFAULT 0,
          isOutgoing INTEGER DEFAULT 0,
          deliveryStatus TEXT DEFAULT 'pending'
        )
      ''');
      await customStatement('''
        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY NOT NULL,
          conversationId TEXT NOT NULL,
          senderNumber TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'text',
          body TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending'
        )
      ''');
      await customStatement('''
        CREATE TABLE IF NOT EXISTS pending_messages (
          messageId TEXT PRIMARY KEY NOT NULL,
          conversationId TEXT NOT NULL,
          recipientNumber TEXT NOT NULL,
          body TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          retryCount INTEGER DEFAULT 0
        )
      ''');
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_messages_conv_created '
        'ON messages(conversationId, createdAt DESC)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_conversations_timestamp '
        'ON conversations(rawTimestamp DESC)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name ASC)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_contacts_phone '
        'ON contacts(phoneNumber ASC)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_pending_created '
        'ON pending_messages(createdAt ASC)',
      );
    }),
    _VoxoraMigration(2, '002_message_timestamps_and_forwarding', () async {
      await _addColumn('messages', 'sentAt', 'TEXT');
      await _addColumn('messages', 'deliveredAt', 'TEXT');
      await _addColumn('messages', 'readAt', 'TEXT');
      await _addColumn('messages', 'isForwarded', 'INTEGER DEFAULT 0');
    }),
    _VoxoraMigration(3, '003_local_settings', () async {
      await customStatement('''
        CREATE TABLE IF NOT EXISTS local_settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        )
      ''');
    }),
    _VoxoraMigration(4, '004_link_previews', () async {
      await _addColumn('messages', 'linkPreview', 'TEXT');
      await customStatement('''
        CREATE TABLE IF NOT EXISTS link_previews (
          url TEXT PRIMARY KEY NOT NULL,
          title TEXT,
          description TEXT,
          imageUrl TEXT,
          fetchedAt TEXT NOT NULL
        )
      ''');
    }),
    _VoxoraMigration(5, '005_attachments', () async {
      await customStatement('''
        CREATE TABLE IF NOT EXISTS attachments (
          id TEXT PRIMARY KEY NOT NULL,
          messageId TEXT NOT NULL,
          conversationId TEXT NOT NULL,
          kind TEXT NOT NULL,
          mime TEXT NOT NULL,
          fileName TEXT NOT NULL,
          sizeBytes INTEGER NOT NULL,
          width INTEGER,
          height INTEGER,
          localPath TEXT,
          thumbBase64 TEXT,
          remoteId TEXT,
          keyRef TEXT,
          status TEXT NOT NULL,
          progress REAL DEFAULT 0,
          createdAt TEXT NOT NULL
        )
      ''');
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_attachments_msg '
        'ON attachments(messageId)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_attachments_conv '
        'ON attachments(conversationId)',
      );
    }),
    _VoxoraMigration(6, '006_attachment_error_reason', () async {
      await _addColumn('attachments', 'errorReason', 'TEXT');
    }),
    _VoxoraMigration(7, '007_voice_attachments', () async {
      await _addColumn('attachments', 'durationMs', 'INTEGER');
      await _addColumn('attachments', 'waveform', 'TEXT');
      await _addColumn('attachments', 'isListened', 'INTEGER DEFAULT 0');
    }),
    _VoxoraMigration(8, '008_profile_metadata', () async {
      await _addColumn('contacts', 'about', 'TEXT');
      await _addColumn('contacts', 'avatarKind', 'TEXT');
      await _addColumn('contacts', 'avatarValue', 'TEXT');
      await _addColumn('contacts', 'profileUpdatedAt', 'TEXT');
      await _addColumn('conversations', 'avatarKind', 'TEXT');
      await _addColumn('conversations', 'avatarValue', 'TEXT');
    }),
    _VoxoraMigration(9, '009_calls_history', () async {
      await customStatement('''
        CREATE TABLE IF NOT EXISTS calls (
          id TEXT PRIMARY KEY NOT NULL,
          callId TEXT NOT NULL UNIQUE,
          phoneNumber TEXT NOT NULL,
          direction TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'voice',
          startedAt TEXT NOT NULL,
          connectedAt TEXT,
          endedAt TEXT,
          outcome TEXT NOT NULL,
          duration INTEGER DEFAULT 0
        )
      ''');
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_calls_started ON calls(startedAt DESC)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_calls_phone ON calls(phoneNumber ASC)',
      );
      await customStatement(
        'CREATE INDEX IF NOT EXISTS idx_calls_outcome ON calls(outcome ASC)',
      );
    }),
  ];
}

class _VoxoraMigration {
  const _VoxoraMigration(this.id, this.name, this.apply);

  final int id;
  final String name;
  final Future<void> Function() apply;
}
