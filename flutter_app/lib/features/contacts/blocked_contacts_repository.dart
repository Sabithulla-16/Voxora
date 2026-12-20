import '../../services/account_database.dart';
import '../../services/voxora_api.dart';

class BlockedContactsRepository {
  BlockedContactsRepository({required this.database, required this.api});

  final VoxoraDatabase Function() database;
  final VoxoraApi api;
  Future<void>? _syncing;

  Future<bool> isBlocked(String phoneNumber) async {
    final normalized = _normalizeNumber(phoneNumber);
    if (normalized.isEmpty) return false;
    final rows = await database()
        .customSelect('SELECT phoneNumber FROM blocked')
        .get();
    return rows.any(
      (row) => _numbersMatch(row.read<String>('phoneNumber'), phoneNumber),
    );
  }

  Future<List<String>> getBlockedNumbers() async {
    final rows = await database()
        .customSelect('SELECT phoneNumber FROM blocked ORDER BY createdAt DESC')
        .get();
    return rows.map((row) => row.read<String>('phoneNumber')).toList();
  }

  Future<bool> block(String phoneNumber) async {
    _validateNumber(phoneNumber);
    final storedNumber = phoneNumber.trim();
    await database().customStatement(
      'INSERT OR IGNORE INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
      [storedNumber, DateTime.now().toUtc().toIso8601String()],
    );
    try {
      await api.blockNumber(storedNumber);
      return true;
    } on VoxoraApiFailure {
      return false;
    }
  }

  Future<void> unblock(String phoneNumber) async {
    _validateNumber(phoneNumber);
    await api.unblockNumber(phoneNumber.trim());
    final rows = await database()
        .customSelect('SELECT phoneNumber FROM blocked')
        .get();
    for (final row in rows) {
      final storedNumber = row.read<String>('phoneNumber');
      if (_numbersMatch(storedNumber, phoneNumber)) {
        await database().customStatement(
          'DELETE FROM blocked WHERE phoneNumber = ?',
          [storedNumber],
        );
      }
    }
  }

  Future<void> syncWithServer() async {
    final activeSync = _syncing;
    if (activeSync != null) return activeSync;
    final sync = _syncFromServer();
    _syncing = sync;
    try {
      await sync;
    } finally {
      if (identical(_syncing, sync)) _syncing = null;
    }
  }

  Future<void> _syncFromServer() async {
    final serverNumbers = await api.getBlockedNumbers();
    final serverNormalized = serverNumbers.map(_normalizeNumber).toSet();
    final existingLocalNumbers = await getBlockedNumbers();
    final db = database();
    await db.transaction(() async {
      for (final number in serverNumbers) {
        _validateNumber(number);
        if (existingLocalNumbers.any(
          (existing) => _numbersMatch(existing, number),
        )) {
          continue;
        }
        await db.customStatement(
          'INSERT OR IGNORE INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
          [number, DateTime.now().toUtc().toIso8601String()],
        );
      }
    });

    final localNumbers = await getBlockedNumbers();
    for (final number in localNumbers) {
      if (!_containsNumber(serverNormalized, number)) {
        await api.blockNumber(number);
      }
    }
  }
}

void _validateNumber(String number) {
  if (_normalizeNumber(number).length < 7) {
    throw ArgumentError.value(
      number,
      'phoneNumber',
      'A valid Voxora number is required.',
    );
  }
}

String _normalizeNumber(String number) {
  final digits = number.replaceAll(RegExp(r'\D'), '');
  return digits.length > 10 ? digits.substring(digits.length - 10) : digits;
}

bool _numbersMatch(String first, String second) {
  final normalizedFirst = _normalizeNumber(first);
  final normalizedSecond = _normalizeNumber(second);
  return normalizedFirst.isNotEmpty && normalizedFirst == normalizedSecond;
}

bool _containsNumber(Set<String> normalizedNumbers, String number) {
  return normalizedNumbers.contains(_normalizeNumber(number));
}
