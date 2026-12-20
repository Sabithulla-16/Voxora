import 'package:drift/drift.dart';

import '../../services/account_database.dart';
import '../../services/voxora_api.dart';

class PrivacySettingsRepository {
  const PrivacySettingsRepository(this._database, {this.api});

  final VoxoraDatabase Function() _database;
  final VoxoraApi? api;

  static const _readReceiptsKey = 'privacy.readReceipts';
  static const _linkPreviewsKey = 'privacy.linkPreviews';
  static const _typingIndicatorsKey = 'privacy.typingIndicators';
  static const _typingPendingSyncKey = 'privacy.typingIndicators.pendingSync';
  static const _typingSyncErrorKey = 'privacy.typingIndicators.syncError';

  Future<bool> readReceiptsEnabled() async {
    final rows = await _database()
        .customSelect(
          'SELECT value FROM local_settings WHERE key = ? LIMIT 1',
          variables: [Variable.withString(_readReceiptsKey)],
        )
        .get();
    if (rows.isEmpty) return true;
    return rows.first.read<String>('value') != 'false';
  }

  Future<void> setReadReceiptsEnabled(bool enabled) async {
    await _database().customStatement(
      '''
      INSERT INTO local_settings (key, value, updatedAt)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updatedAt = excluded.updatedAt
      ''',
      [
        _readReceiptsKey,
        enabled ? 'true' : 'false',
        DateTime.now().toUtc().toIso8601String(),
      ],
    );
  }

  Future<bool> linkPreviewsEnabled() async =>
      await _readSetting(_linkPreviewsKey) == 'true';

  Future<void> setLinkPreviewsEnabled(bool enabled) async =>
      _writeSetting(_database(), _linkPreviewsKey, _settingValue(enabled));

  Future<bool> typingIndicatorsEnabled() async {
    final rows = await _database()
        .customSelect(
          'SELECT value FROM local_settings WHERE key = ? LIMIT 1',
          variables: [Variable.withString(_typingIndicatorsKey)],
        )
        .get();
    if (rows.isEmpty) return true;
    return rows.first.read<String>('value') != 'false';
  }

  Future<void> setTypingIndicatorsEnabled(bool enabled) async {
    final database = _database();
    await database.transaction(() async {
      await _writeSetting(
        database,
        _typingIndicatorsKey,
        _settingValue(enabled),
      );
      await _writeSetting(database, _typingPendingSyncKey, 'true');
      await database.customStatement(
        'DELETE FROM local_settings WHERE key = ?',
        [_typingSyncErrorKey],
      );
    });
  }

  Future<bool> typingIndicatorsPendingSync() async =>
      await _readSetting(_typingPendingSyncKey) == 'true';

  Future<String?> typingIndicatorsSyncError() =>
      _readSetting(_typingSyncErrorKey);

  Future<void> syncTypingIndicators() async {
    final api = this.api;
    if (api == null) {
      throw StateError('The privacy API is not configured.');
    }

    try {
      if (await typingIndicatorsPendingSync()) {
        await api.updateTypingIndicatorsEnabled(
          await typingIndicatorsEnabled(),
        );
        final database = _database();
        await database.transaction(() async {
          await _writeSetting(database, _typingPendingSyncKey, 'false');
          await database.customStatement(
            'DELETE FROM local_settings WHERE key = ?',
            [_typingSyncErrorKey],
          );
        });
        return;
      }

      final serverValue = await api.getTypingIndicatorsEnabled();
      final database = _database();
      await database.transaction(() async {
        if (serverValue != null) {
          await _writeSetting(
            database,
            _typingIndicatorsKey,
            _settingValue(serverValue),
          );
        }
        await database.customStatement(
          'DELETE FROM local_settings WHERE key = ?',
          [_typingSyncErrorKey],
        );
      });
    } on VoxoraApiFailure catch (error) {
      await _writeSetting(_database(), _typingSyncErrorKey, error.message);
      rethrow;
    } on FormatException catch (error) {
      await _writeSetting(_database(), _typingSyncErrorKey, error.message);
      rethrow;
    }
  }

  Future<String?> _readSetting(String key) async {
    final rows = await _database()
        .customSelect(
          'SELECT value FROM local_settings WHERE key = ? LIMIT 1',
          variables: [Variable.withString(key)],
        )
        .get();
    return rows.isEmpty ? null : rows.first.read<String>('value');
  }

  Future<void> _writeSetting(
    VoxoraDatabase database,
    String key,
    String value,
  ) async {
    await database.customStatement(
      '''
      INSERT INTO local_settings (key, value, updatedAt)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updatedAt = excluded.updatedAt
      ''',
      [key, value, DateTime.now().toUtc().toIso8601String()],
    );
  }
}

String _settingValue(bool value) => value ? 'true' : 'false';
