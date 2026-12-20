import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/voxora_api.dart';

void main() {
  test(
    'keeps offline blocks locally and retries them during server sync',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final api = _BlockedContactsApi();
      final repository = BlockedContactsRepository(
        database: () => database,
        api: api,
      );

      try {
        api.failNextBlock = true;
        final synced = await repository.block('+91 8400 111 222');
        expect(synced, isFalse);
        expect(await repository.isBlocked('8400111222'), isTrue);
        expect(await repository.getBlockedNumbers(), ['+91 8400 111 222']);

        await repository.syncWithServer();
        expect(api.serverNumbers, ['+91 8400 111 222']);
        expect(await repository.getBlockedNumbers(), ['+91 8400 111 222']);

        api.serverNumbers.add('+91 8400 333 444');
        await repository.syncWithServer();
        expect(await repository.isBlocked('8400333444'), isTrue);

        await repository.unblock('8400 111 222');
        expect(await repository.isBlocked('+91 8400 111 222'), isFalse);
        expect(api.serverNumbers, ['+91 8400 333 444']);
      } finally {
        await database.close();
      }
    },
  );
}

class _BlockedContactsApi extends HttpVoxoraApi {
  final List<String> serverNumbers = [];
  bool failNextBlock = false;

  @override
  Future<List<String>> getBlockedNumbers() async => [...serverNumbers];

  @override
  Future<void> blockNumber(String number) async {
    if (failNextBlock) {
      failNextBlock = false;
      throw const VoxoraApiFailure(
        message: 'Network unavailable.',
        code: 'NETWORK_ERROR',
      );
    }
    if (!serverNumbers.contains(number)) serverNumbers.add(number);
  }

  @override
  Future<void> unblockNumber(String number) async {
    final normalized = _identity(number);
    serverNumbers.removeWhere((value) => _identity(value) == normalized);
  }
}

String _identity(String value) {
  final digits = value.replaceAll(RegExp(r'\D'), '');
  return digits.length > 10 ? digits.substring(digits.length - 10) : digits;
}
