import 'package:drift/drift.dart';

import '../../services/account_database.dart';

class CallLogEntry {
  const CallLogEntry({
    required this.id,
    required this.callId,
    required this.phoneNumber,
    required this.direction,
    required this.kind,
    required this.startedAt,
    required this.outcome,
    this.connectedAt,
    this.endedAt,
    this.durationSeconds = 0,
  });

  final String id;
  final String callId;
  final String phoneNumber;
  final String direction; // 'incoming' | 'outgoing'
  final String kind; // 'voice' | 'video'
  final String startedAt;
  final String? connectedAt;
  final String? endedAt;
  final String
  outcome; // 'answered' | 'missed' | 'declined' | 'cancelled' | ...
  final int durationSeconds;

  bool get isMissed =>
      direction == 'incoming' &&
      (outcome == 'missed' || outcome == 'unanswered' || outcome == 'timeout');
}

abstract interface class CallsRepository {
  Future<List<CallLogEntry>> getCalls();

  Future<CallLogEntry?> getCallById(String id);

  Future<List<CallLogEntry>> getCallsForNumber(String phoneNumber);

  Future<void> saveCall(CallLogEntry entry);

  Future<void> deleteCallsForNumber(String phoneNumber);
}

class SqliteCallsRepository implements CallsRepository {
  const SqliteCallsRepository(this._database);

  final VoxoraDatabase Function() _database;

  @override
  Future<List<CallLogEntry>> getCalls() async {
    final rows = await _database()
        .customSelect('SELECT * FROM calls ORDER BY startedAt DESC')
        .get();
    return rows.map(_toEntry).toList(growable: false);
  }

  @override
  Future<CallLogEntry?> getCallById(String id) async {
    final rows = await _database()
        .customSelect(
          'SELECT * FROM calls WHERE id = ? LIMIT 1',
          variables: [Variable.withString(id)],
        )
        .get();
    return rows.isEmpty ? null : _toEntry(rows.first);
  }

  @override
  Future<List<CallLogEntry>> getCallsForNumber(String phoneNumber) async {
    final targetDigits = _lastTenDigits(phoneNumber);
    final all = await getCalls();
    if (targetDigits.isEmpty) return const [];
    return all
        .where((entry) => _lastTenDigits(entry.phoneNumber) == targetDigits)
        .toList(growable: false);
  }

  @override
  Future<void> saveCall(CallLogEntry entry) async {
    await _database().customStatement(
      '''
      INSERT INTO calls (
        id, callId, phoneNumber, direction, kind, startedAt,
        connectedAt, endedAt, outcome, duration
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        connectedAt = excluded.connectedAt,
        endedAt = excluded.endedAt,
        outcome = excluded.outcome,
        duration = excluded.duration
      ''',
      [
        entry.id,
        entry.callId,
        entry.phoneNumber,
        entry.direction,
        entry.kind,
        entry.startedAt,
        entry.connectedAt,
        entry.endedAt,
        entry.outcome,
        entry.durationSeconds,
      ],
    );
  }

  @override
  Future<void> deleteCallsForNumber(String phoneNumber) async {
    final matching = await getCallsForNumber(phoneNumber);
    if (matching.isEmpty) return;
    final db = _database();
    await db.transaction(() async {
      for (final call in matching) {
        await db.customStatement('DELETE FROM calls WHERE id = ?', [call.id]);
      }
    });
  }

  CallLogEntry _toEntry(QueryRow row) => CallLogEntry(
    id: row.read<String>('id'),
    callId: row.read<String>('callId'),
    phoneNumber: row.read<String>('phoneNumber'),
    direction: row.read<String>('direction'),
    kind: row.read<String>('kind'),
    startedAt: row.read<String>('startedAt'),
    connectedAt: row.readNullable<String>('connectedAt'),
    endedAt: row.readNullable<String>('endedAt'),
    outcome: row.read<String>('outcome'),
    durationSeconds: row.readNullable<int>('duration') ?? 0,
  );

  String _lastTenDigits(String phone) {
    final digits = phone.replaceAll(RegExp(r'\D'), '');
    return digits.length >= 10 ? digits.substring(digits.length - 10) : digits;
  }
}
