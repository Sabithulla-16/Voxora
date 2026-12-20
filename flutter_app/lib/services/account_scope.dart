import 'secure_session_store.dart';

class VoxoraAccountScope {
  VoxoraAccountScope._({
    required this.number,
    required this.accountId,
    required this.databaseName,
  });

  static VoxoraAccountScope? _active;

  final String number;
  final String accountId;
  final String databaseName;

  static VoxoraAccountScope? get active => _active;

  static VoxoraAccountScope forNumber(String number) {
    final accountId = deriveVoxoraAccountId(number);
    return VoxoraAccountScope._(
      number: number,
      accountId: accountId,
      databaseName: 'voxora_$accountId.db',
    );
  }

  static void activate(VoxoraAccountScope scope) {
    _active = scope;
  }

  static void clear() {
    _active = null;
  }
}
