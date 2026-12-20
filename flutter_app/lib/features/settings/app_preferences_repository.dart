import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:drift/drift.dart';
import 'package:flutter/material.dart';

import '../../services/account_database.dart';

class NotificationPreferences {
  const NotificationPreferences({
    this.enabled = true,
    this.sound = true,
    this.vibrate = true,
    this.previewMode = 'show_all',
  });

  final bool enabled;
  final bool sound;
  final bool vibrate;
  final String previewMode; // 'show_all' | 'name_only' | 'hide_all'

  NotificationPreferences copyWith({
    bool? enabled,
    bool? sound,
    bool? vibrate,
    String? previewMode,
  }) => NotificationPreferences(
    enabled: enabled ?? this.enabled,
    sound: sound ?? this.sound,
    vibrate: vibrate ?? this.vibrate,
    previewMode: previewMode ?? this.previewMode,
  );
}

class MediaDownloadPreferences {
  const MediaDownloadPreferences({
    this.autoDownloadMode = 'never',
    this.autoDownloadVoice = 'wifi',
    this.saveToGallery = false,
  });

  final String autoDownloadMode; // 'never' | 'wifi' | 'always'
  final String autoDownloadVoice; // 'never' | 'wifi' | 'always'
  final bool saveToGallery;

  MediaDownloadPreferences copyWith({
    String? autoDownloadMode,
    String? autoDownloadVoice,
    bool? saveToGallery,
  }) => MediaDownloadPreferences(
    autoDownloadMode: autoDownloadMode ?? this.autoDownloadMode,
    autoDownloadVoice: autoDownloadVoice ?? this.autoDownloadVoice,
    saveToGallery: saveToGallery ?? this.saveToGallery,
  );
}

class CallingPreferences {
  const CallingPreferences({
    this.useLessDataForCalls = false,
    this.alwaysRelayCalls = false,
    this.speakerDefaultVideo = true,
  });

  final bool useLessDataForCalls;
  final bool alwaysRelayCalls;
  final bool speakerDefaultVideo;

  CallingPreferences copyWith({
    bool? useLessDataForCalls,
    bool? alwaysRelayCalls,
    bool? speakerDefaultVideo,
  }) => CallingPreferences(
    useLessDataForCalls: useLessDataForCalls ?? this.useLessDataForCalls,
    alwaysRelayCalls: alwaysRelayCalls ?? this.alwaysRelayCalls,
    speakerDefaultVideo: speakerDefaultVideo ?? this.speakerDefaultVideo,
  );
}

class SecurityPreferences {
  const SecurityPreferences({
    this.appLockEnabled = false,
    this.autoLockTimeout = 'immediately',
    this.screenSecurity = false,
    this.incognitoKeyboard = false,
    this.hasPin = false,
  });

  final bool appLockEnabled;
  final String autoLockTimeout; // immediately | 1_min | 5_min | 15_min | 1_hour
  final bool screenSecurity;
  final bool incognitoKeyboard;
  final bool hasPin;

  SecurityPreferences copyWith({
    bool? appLockEnabled,
    String? autoLockTimeout,
    bool? screenSecurity,
    bool? incognitoKeyboard,
    bool? hasPin,
  }) => SecurityPreferences(
    appLockEnabled: appLockEnabled ?? this.appLockEnabled,
    autoLockTimeout: autoLockTimeout ?? this.autoLockTimeout,
    screenSecurity: screenSecurity ?? this.screenSecurity,
    incognitoKeyboard: incognitoKeyboard ?? this.incognitoKeyboard,
    hasPin: hasPin ?? this.hasPin,
  );
}

class AppPreferencesRepository {
  const AppPreferencesRepository(this._database);

  final VoxoraDatabase Function() _database;

  static const _themeModeKey = 'appearance.themeMode';
  static const _notifEnabledKey = 'notifications.enabled';
  static const _notifSoundKey = 'notifications.sound';
  static const _notifVibrateKey = 'notifications.vibrate';
  static const _notifPreviewModeKey = 'notifications.previewMode';
  static const _mediaAutoDownloadKey = 'storage.autoDownloadMode';
  static const _mediaAutoVoiceKey = 'storage.autoDownloadVoice';
  static const _mediaSaveGalleryKey = 'storage.saveToGallery';
  static const _callLessDataKey = 'calling.useLessDataForCalls';
  static const _callAlwaysRelayKey = 'calling.alwaysRelayCalls';
  static const _callSpeakerVideoKey = 'calling.speakerDefaultVideo';
  static const _secAppLockKey = 'security.appLockEnabled';
  static const _secAutoLockKey = 'security.autoLockTimeout';
  static const _secScreenSecurityKey = 'security.screenSecurity';
  static const _secIncognitoKeyboardKey = 'security.incognitoKeyboard';
  static const _secPinHashKey = 'security.pinHash';

  Future<ThemeMode> getThemeMode() async {
    final raw = await _read(_themeModeKey);
    return switch (raw) {
      'light' => ThemeMode.light,
      'dark' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
  }

  Future<void> setThemeMode(ThemeMode mode) {
    final value = switch (mode) {
      ThemeMode.light => 'light',
      ThemeMode.dark => 'dark',
      ThemeMode.system => 'system',
    };
    return _write(_themeModeKey, value);
  }

  Future<NotificationPreferences> getNotificationPreferences() async {
    final map = await _readMany(const [
      _notifEnabledKey,
      _notifSoundKey,
      _notifVibrateKey,
      _notifPreviewModeKey,
    ]);
    final preview = map[_notifPreviewModeKey];
    return NotificationPreferences(
      enabled: map[_notifEnabledKey] != 'false',
      sound: map[_notifSoundKey] != 'false',
      vibrate: map[_notifVibrateKey] != 'false',
      previewMode: const {'show_all', 'name_only', 'hide_all'}.contains(preview)
          ? preview!
          : 'show_all',
    );
  }

  Future<void> saveNotificationPreferences(
    NotificationPreferences prefs,
  ) async {
    final db = _database();
    await db.transaction(() async {
      await _writeWith(db, _notifEnabledKey, prefs.enabled ? 'true' : 'false');
      await _writeWith(db, _notifSoundKey, prefs.sound ? 'true' : 'false');
      await _writeWith(db, _notifVibrateKey, prefs.vibrate ? 'true' : 'false');
      await _writeWith(db, _notifPreviewModeKey, prefs.previewMode);
    });
  }

  Future<MediaDownloadPreferences> getMediaDownloadPreferences() async {
    final map = await _readMany(const [
      _mediaAutoDownloadKey,
      _mediaAutoVoiceKey,
      _mediaSaveGalleryKey,
    ]);
    final mode = map[_mediaAutoDownloadKey];
    final voice = map[_mediaAutoVoiceKey];
    return MediaDownloadPreferences(
      autoDownloadMode: const {'never', 'wifi', 'always'}.contains(mode)
          ? mode!
          : 'never',
      autoDownloadVoice: const {'never', 'wifi', 'always'}.contains(voice)
          ? voice!
          : 'wifi',
      saveToGallery: map[_mediaSaveGalleryKey] == 'true',
    );
  }

  Future<void> saveMediaDownloadPreferences(
    MediaDownloadPreferences prefs,
  ) async {
    final db = _database();
    await db.transaction(() async {
      await _writeWith(db, _mediaAutoDownloadKey, prefs.autoDownloadMode);
      await _writeWith(db, _mediaAutoVoiceKey, prefs.autoDownloadVoice);
      await _writeWith(
        db,
        _mediaSaveGalleryKey,
        prefs.saveToGallery ? 'true' : 'false',
      );
    });
  }

  Future<CallingPreferences> getCallingPreferences() async {
    final map = await _readMany(const [
      _callLessDataKey,
      _callAlwaysRelayKey,
      _callSpeakerVideoKey,
    ]);
    return CallingPreferences(
      useLessDataForCalls: map[_callLessDataKey] == 'true',
      alwaysRelayCalls: map[_callAlwaysRelayKey] == 'true',
      speakerDefaultVideo: map[_callSpeakerVideoKey] != 'false',
    );
  }

  Future<void> saveCallingPreferences(CallingPreferences prefs) async {
    final db = _database();
    await db.transaction(() async {
      await _writeWith(
        db,
        _callLessDataKey,
        prefs.useLessDataForCalls ? 'true' : 'false',
      );
      await _writeWith(
        db,
        _callAlwaysRelayKey,
        prefs.alwaysRelayCalls ? 'true' : 'false',
      );
      await _writeWith(
        db,
        _callSpeakerVideoKey,
        prefs.speakerDefaultVideo ? 'true' : 'false',
      );
    });
  }

  Future<SecurityPreferences> getSecurityPreferences() async {
    final map = await _readMany(const [
      _secAppLockKey,
      _secAutoLockKey,
      _secScreenSecurityKey,
      _secIncognitoKeyboardKey,
      _secPinHashKey,
    ]);
    final timeout = map[_secAutoLockKey];
    final validTimeouts = const {
      'immediately',
      '1_min',
      '5_min',
      '15_min',
      '1_hour',
    };
    return SecurityPreferences(
      appLockEnabled: map[_secAppLockKey] == 'true',
      autoLockTimeout: validTimeouts.contains(timeout)
          ? timeout!
          : 'immediately',
      screenSecurity: map[_secScreenSecurityKey] == 'true',
      incognitoKeyboard: map[_secIncognitoKeyboardKey] == 'true',
      hasPin: (map[_secPinHashKey] ?? '').isNotEmpty,
    );
  }

  Future<void> saveSecurityPreferences(SecurityPreferences prefs) async {
    final db = _database();
    await db.transaction(() async {
      await _writeWith(
        db,
        _secAppLockKey,
        prefs.appLockEnabled ? 'true' : 'false',
      );
      await _writeWith(db, _secAutoLockKey, prefs.autoLockTimeout);
      await _writeWith(
        db,
        _secScreenSecurityKey,
        prefs.screenSecurity ? 'true' : 'false',
      );
      await _writeWith(
        db,
        _secIncognitoKeyboardKey,
        prefs.incognitoKeyboard ? 'true' : 'false',
      );
    });
  }

  Future<void> setAppLockPin(String pin) async {
    if (!RegExp(r'^\d{4}$').hasMatch(pin)) {
      throw ArgumentError.value(pin, 'pin', 'PIN must be exactly 4 digits.');
    }
    final hash = sha256.convert(utf8.encode('voxora-pin:$pin')).toString();
    await _write(_secPinHashKey, hash);
  }

  Future<bool> verifyAppLockPin(String pin) async {
    final stored = await _read(_secPinHashKey);
    if (stored == null || stored.isEmpty) return false;
    final hash = sha256.convert(utf8.encode('voxora-pin:$pin')).toString();
    return stored == hash;
  }

  Future<void> clearAppLockPin() => _write(_secPinHashKey, '');

  Future<String?> _read(String key) async {
    final rows = await _database()
        .customSelect(
          'SELECT value FROM local_settings WHERE key = ? LIMIT 1',
          variables: [Variable.withString(key)],
        )
        .get();
    return rows.isEmpty ? null : rows.first.read<String>('value');
  }

  Future<Map<String, String>> _readMany(List<String> keys) async {
    final placeholders = List.filled(keys.length, '?').join(', ');
    final rows = await _database()
        .customSelect(
          'SELECT key, value FROM local_settings WHERE key IN ($placeholders)',
          variables: keys.map(Variable.withString).toList(),
        )
        .get();
    return {
      for (final row in rows)
        row.read<String>('key'): row.read<String>('value'),
    };
  }

  Future<void> _write(String key, String value) =>
      _writeWith(_database(), key, value);

  Future<void> _writeWith(VoxoraDatabase db, String key, String value) async {
    await db.customStatement(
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
