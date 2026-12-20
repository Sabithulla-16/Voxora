import 'package:drift/drift.dart';
import 'package:flutter/foundation.dart';

import '../../services/account_database.dart';
import '../../services/voxora_api.dart';

class LocalUserProfile {
  const LocalUserProfile({
    required this.displayName,
    required this.about,
    required this.avatarKind,
    required this.avatarValue,
    required this.phoneNumber,
    this.updatedAt,
  });

  final String displayName;
  final String about;
  final String avatarKind;
  final String avatarValue;
  final String phoneNumber;
  final String? updatedAt;
}

class ProfileRepository extends ChangeNotifier {
  ProfileRepository({
    required VoxoraDatabase Function() database,
    required VoxoraApi api,
  }) : _database = database,
       _api = api;

  static const _displayNameKey = 'profile_display_name';
  static const _aboutKey = 'profile_about';
  static const _avatarKindKey = 'profile_avatar_kind';
  static const _avatarValueKey = 'profile_avatar_value';
  static const _updatedAtKey = 'profile_updated_at';

  final VoxoraDatabase Function() _database;
  final VoxoraApi _api;

  Future<LocalUserProfile> getLocalProfile() async {
    final session = await _api.readSession();
    final rows = await _database().customSelect(
      '''
          SELECT key, value FROM local_settings
          WHERE key IN (?, ?, ?, ?, ?)
          ''',
      variables: [
        _displayNameKey,
        _aboutKey,
        _avatarKindKey,
        _avatarValueKey,
        _updatedAtKey,
      ].map(Variable.withString).toList(),
    ).get();
    final values = <String, String>{
      for (final row in rows)
        row.read<String>('key'): row.read<String>('value'),
    };
    return LocalUserProfile(
      displayName: values[_displayNameKey]?.isNotEmpty == true
          ? values[_displayNameKey]!
          : 'Voxora User',
      about: values[_aboutKey] ?? 'Available on Voxora',
      avatarKind: values[_avatarKindKey] ?? 'initial',
      avatarValue: values[_avatarValueKey] ?? 'teal',
      phoneNumber: session?.number ?? '',
      updatedAt: values[_updatedAtKey],
    );
  }

  Future<LocalUserProfile> syncFromServer() async {
    final remote = await _api.getMyProfile();
    await _saveLocal(
      displayName: remote.displayName,
      about: remote.about,
      avatarKind: remote.avatarKind,
      avatarValue: remote.avatarValue,
      updatedAt: remote.updatedAt,
    );
    return getLocalProfile();
  }

  Future<LocalUserProfile> updateProfile({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
  }) async {
    final trimmedName = displayName.trim();
    final trimmedAbout = about.trim();
    if (trimmedName.isEmpty) {
      throw ArgumentError.value(
        displayName,
        'displayName',
        'Display name is required.',
      );
    }
    if (trimmedAbout.length > 140) {
      throw ArgumentError.value(
        about,
        'about',
        'About text cannot exceed 140 characters.',
      );
    }
    final updated = await _api.updateMyProfile(
      displayName: trimmedName,
      about: trimmedAbout,
      avatarKind: avatarKind,
      avatarValue: avatarValue,
    );
    await _saveLocal(
      displayName: updated.displayName,
      about: updated.about,
      avatarKind: updated.avatarKind,
      avatarValue: updated.avatarValue,
      updatedAt: updated.updatedAt,
    );
    return getLocalProfile();
  }

  Future<void> _saveLocal({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
    String? updatedAt,
  }) async {
    final database = _database();
    await database.transaction(() async {
      await _upsertSetting(database, _displayNameKey, displayName);
      await _upsertSetting(database, _aboutKey, about);
      await _upsertSetting(database, _avatarKindKey, avatarKind);
      await _upsertSetting(database, _avatarValueKey, avatarValue);
      if (updatedAt != null) {
        await _upsertSetting(database, _updatedAtKey, updatedAt);
      }
    });
    notifyListeners();
  }

  Future<void> _upsertSetting(
    VoxoraDatabase database,
    String key,
    String value,
  ) async {
    await database.customStatement(
      '''
      INSERT INTO local_settings (key, value, updatedAt) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updatedAt = excluded.updatedAt
      ''',
      [key, value, DateTime.now().toUtc().toIso8601String()],
    );
  }
}
