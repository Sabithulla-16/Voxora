import 'dart:io';

import 'package:path_provider/path_provider.dart';

import 'account_database.dart';
import 'account_scope.dart';
import 'voxora_api.dart';

class AccountBootstrapResult {
  const AccountBootstrapResult({required this.number, required this.offline});

  final String number;
  final bool offline;
}

class AccountBootstrap {
  const AccountBootstrap({
    required this.api,
    required this.database,
    Future<Directory> Function()? documentsDirectory,
    Future<Directory> Function()? supportDirectory,
  }) : _documentsDirectory =
           documentsDirectory ?? getApplicationDocumentsDirectory,
       _supportDirectory = supportDirectory ?? getApplicationSupportDirectory;

  final VoxoraApi api;
  final AccountDatabase database;
  final Future<Directory> Function() _documentsDirectory;
  final Future<Directory> Function() _supportDirectory;

  Future<void> openAccount(String number) async {
    final scope = VoxoraAccountScope.forNumber(number);
    VoxoraAccountScope.activate(scope);
    try {
      await database.openFor(scope);
    } catch (_) {
      VoxoraAccountScope.clear();
      rethrow;
    }
  }

  Future<AccountBootstrapResult?> restoreSession() async {
    final session = await api.readSession();
    if (session == null) return null;

    final scope = VoxoraAccountScope.forNumber(session.number);
    VoxoraAccountScope.activate(scope);
    var keepScopeOpen = false;
    try {
      await database.openFor(scope);
      try {
        await api.refreshSession(session);
      } on VoxoraApiFailure catch (failure) {
        if (failure.code == 'NETWORK_ERROR' || failure.code == 'TIMEOUT') {
          keepScopeOpen = true;
          return AccountBootstrapResult(number: session.number, offline: true);
        }

        await api.clearSession(session.number);
        await database.close();
        return null;
      }

      keepScopeOpen = true;
      return AccountBootstrapResult(number: session.number, offline: false);
    } finally {
      if (!keepScopeOpen) VoxoraAccountScope.clear();
    }
  }

  Future<void> logout({bool eraseData = false}) async {
    final session = await api.readSession();
    final scope =
        VoxoraAccountScope.active ??
        (session != null ? VoxoraAccountScope.forNumber(session.number) : null);

    try {
      await api.logoutServer(refreshToken: session?.refreshToken);
    } catch (_) {
      // Offline or expired session still completes local logout.
    }

    if (session != null) {
      await api.clearSession(session.number);
    }
    await database.close();
    if (eraseData && scope != null) {
      await _deleteLocalAccountData(scope);
    }
    VoxoraAccountScope.clear();
  }

  Future<void> deleteAccount() async {
    final session = await api.readSession();
    final scope =
        VoxoraAccountScope.active ??
        (session != null ? VoxoraAccountScope.forNumber(session.number) : null);

    await api.deleteAccount();
    if (session != null) {
      await api.clearSession(session.number);
    }
    await database.close();
    if (scope != null) {
      await _deleteLocalAccountData(scope);
    }
    VoxoraAccountScope.clear();
  }

  Future<void> _deleteLocalAccountData(VoxoraAccountScope scope) async {
    try {
      final documents = await _documentsDirectory();
      final sep = Platform.pathSeparator;
      final baseDbPath =
          '${documents.path}${sep}SQLite$sep${scope.databaseName}';
      for (final suffix in const ['', '-wal', '-shm']) {
        final dbFile = File('$baseDbPath$suffix');
        if (await dbFile.exists()) {
          await dbFile.delete();
        }
      }
    } catch (_) {}

    try {
      final support = await _supportDirectory();
      final sep = Platform.pathSeparator;
      final mediaDir = Directory(
        '${support.path}${sep}voxora$sep${scope.accountId}',
      );
      if (await mediaDir.exists()) {
        await mediaDir.delete(recursive: true);
      }
    } catch (_) {}
  }
}
