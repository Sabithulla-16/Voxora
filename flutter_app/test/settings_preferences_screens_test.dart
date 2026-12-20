import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/settings/account_screen.dart';
import 'package:voxora/features/settings/app_preferences_repository.dart';
import 'package:voxora/features/settings/appearance_settings_screen.dart';
import 'package:voxora/features/settings/call_troubleshoot_screen.dart';
import 'package:voxora/features/settings/calling_settings_screen.dart';
import 'package:voxora/features/settings/notification_settings_screen.dart';
import 'package:voxora/features/settings/storage_settings_screen.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/secure_session_store.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  test(
    'AppPreferencesRepository persists theme, notification, media, and calling settings',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final repo = AppPreferencesRepository(() => database);

      try {
        expect(await repo.getThemeMode(), ThemeMode.system);
        await repo.setThemeMode(ThemeMode.dark);
        expect(await repo.getThemeMode(), ThemeMode.dark);

        final notifDefaults = await repo.getNotificationPreferences();
        expect(notifDefaults.enabled, isTrue);
        await repo.saveNotificationPreferences(
          notifDefaults.copyWith(sound: false, previewMode: 'name_only'),
        );
        final notifSaved = await repo.getNotificationPreferences();
        expect(notifSaved.sound, isFalse);
        expect(notifSaved.previewMode, 'name_only');

        await repo.saveMediaDownloadPreferences(
          const MediaDownloadPreferences(
            autoDownloadMode: 'wifi',
            autoDownloadVoice: 'always',
            saveToGallery: true,
          ),
        );
        final mediaSaved = await repo.getMediaDownloadPreferences();
        expect(mediaSaved.autoDownloadMode, 'wifi');
        expect(mediaSaved.autoDownloadVoice, 'always');
        expect(mediaSaved.saveToGallery, isTrue);

        await repo.saveCallingPreferences(
          const CallingPreferences(
            useLessDataForCalls: true,
            alwaysRelayCalls: true,
            speakerDefaultVideo: false,
          ),
        );
        final callingSaved = await repo.getCallingPreferences();
        expect(callingSaved.useLessDataForCalls, isTrue);
        expect(callingSaved.alwaysRelayCalls, isTrue);
        expect(callingSaved.speakerDefaultVideo, isFalse);
      } finally {
        await database.close();
      }
    },
  );

  testWidgets('AppearanceSettingsScreen updates and persists ThemeMode', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repo = AppPreferencesRepository(() => database);
    ThemeMode? changedMode;

    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: AppearanceSettingsScreen(
            repository: repo,
            currentMode: ThemeMode.system,
            onModeChanged: (mode) => changedMode = mode,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Dark'));
      await tester.pumpAndSettle();
      expect(changedMode, ThemeMode.dark);
      expect(await repo.getThemeMode(), ThemeMode.dark);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await database.close();
    }
  });

  testWidgets(
    'StorageSettingsScreen reports and clears cache and media directories',
    (tester) async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final repo = AppPreferencesRepository(() => database);
      final cacheDir = Directory.systemTemp.createTempSync('voxora-cache-');
      final mediaDir = Directory.systemTemp.createTempSync('voxora-media-');
      File(
        '${cacheDir.path}${Platform.pathSeparator}draft.m4a',
      ).writeAsBytesSync(List<int>.filled(2048, 1));
      File(
        '${mediaDir.path}${Platform.pathSeparator}photo.jpg',
      ).writeAsBytesSync(List<int>.filled(4096, 2));

      try {
        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: StorageSettingsScreen(
              preferencesRepository: repo,
              database: () => database,
              cacheDirectoryProvider: () async => cacheDir,
              mediaDirectoryProvider: () async => mediaDir,
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('2.0 KB'), findsOneWidget);
        expect(find.text('4.0 KB'), findsOneWidget);

        await tester.tap(find.widgetWithText(OutlinedButton, 'Clear Cache'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(FilledButton, 'Clear Cache'));
        await tester.pumpAndSettle();
        expect(cacheDir.listSync(), isEmpty);

        await tester.tap(find.widgetWithText(OutlinedButton, 'Clear Media'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(FilledButton, 'Delete Media'));
        await tester.pumpAndSettle();
        expect(mediaDir.existsSync(), isFalse);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await database.close();
        if (cacheDir.existsSync()) cacheDir.deleteSync(recursive: true);
        if (mediaDir.existsSync()) mediaDir.deleteSync(recursive: true);
      }
    },
  );

  testWidgets(
    'NotificationSettingsScreen, CallingSettingsScreen, and CallTroubleshootScreen',
    (tester) async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final repo = AppPreferencesRepository(() => database);
      var troubleshootOpened = false;
      var settingsOpened = false;

      try {
        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: NotificationSettingsScreen(preferencesRepository: repo),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Sender Only'));
        await tester.pumpAndSettle();
        expect(
          (await repo.getNotificationPreferences()).previewMode,
          'name_only',
        );

        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: CallingSettingsScreen(
              preferencesRepository: repo,
              onOpenTroubleshoot: () => troubleshootOpened = true,
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Always relay calls'));
        await tester.pumpAndSettle();
        expect((await repo.getCallingPreferences()).alwaysRelayCalls, isTrue);
        await tester.tap(find.text('Call diagnostics & help'));
        expect(troubleshootOpened, isTrue);

        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: CallTroubleshootScreen(
              isWebSocketConnected: true,
              permissionChecker: () async =>
                  (micGranted: false, cameraGranted: true),
              openSettingsAction: () async {
                settingsOpened = true;
                return true;
              },
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Connected to Voxora'), findsOneWidget);
        expect(find.text('Not granted'), findsOneWidget);
        await tester.tap(find.text('Open App Settings'));
        await tester.pumpAndSettle();
        expect(settingsOpened, isTrue);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await database.close();
      }
    },
  );

  testWidgets('AccountScreen validates and submits password change', (
    tester,
  ) async {
    final api = _PasswordFakeApi();
    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: AccountScreen(
          api: api,
          onLogout: (_) async {},
          onDeleteAccount: () async {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Change Password'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey('account.currentPassword')),
      'old-pass-1',
    );
    await tester.enterText(
      find.byKey(const ValueKey('account.newPassword')),
      'new-strong-pass',
    );
    await tester.enterText(
      find.byKey(const ValueKey('account.confirmPassword')),
      'mismatch',
    );
    await tester.tap(find.text('Update'));
    await tester.pumpAndSettle();
    expect(find.text('New passwords do not match.'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('account.confirmPassword')),
      'new-strong-pass',
    );
    await tester.tap(find.text('Update'));
    await tester.pumpAndSettle();
    expect(api.changedTo, 'new-strong-pass');
    expect(find.text('Password updated successfully.'), findsOneWidget);
  });
}

class _PasswordFakeApi implements VoxoraApi {
  String? changedTo;

  @override
  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    changedTo = newPassword;
  }

  @override
  Future<VoxoraAccountDetails> getAccountDetails() async =>
      const VoxoraAccountDetails(
        number: '+91 8400 123456',
        registeredAt: '2026-01-01T00:00:00.000Z',
        discoverable: true,
      );

  @override
  Future<StoredVoxoraSession?> readSession() async => const StoredVoxoraSession(
    number: '+91 8400 123456',
    accessToken: 'acc',
    refreshToken: 'ref',
  );

  @override
  Future<void> blockNumber(String number) async {}
  @override
  Future<void> clearSession(String number) async {}
  @override
  Future<void> deleteAccount() async {}
  @override
  Future<bool> hasPushToken() async => false;
  @override
  Future<void> updatePushToken(String fcmToken) async {}
  @override
  Future<void> deletePushToken() async {}
  @override
  Future<bool> checkHealth() async => true;
  @override
  Future<List<String>> getBlockedNumbers() async => const [];
  @override
  Future<VoxoraUserProfile> getMyProfile() async => throw UnimplementedError();
  @override
  Future<bool?> getTypingIndicatorsEnabled() async => true;
  @override
  Future<String?> lastActiveNumber() async => '+91 8400 123456';
  @override
  Future<String> login({
    required String number,
    required String password,
  }) async => number;
  @override
  Future<void> logoutServer({String? refreshToken}) async {}
  @override
  Future<NumberLookupResult> lookupNumber(String number) async =>
      throw UnimplementedError();
  @override
  Future<StoredVoxoraSession> refreshSession(
    StoredVoxoraSession session,
  ) async => session;
  @override
  Future<String> register({
    required String number,
    required String password,
    required String reservationToken,
    required String displayName,
    required String avatarColor,
    String? about,
  }) async => number;
  @override
  Future<void> releaseReservation(NumberReservation reservation) async {}
  @override
  Future<NumberReservation> reserveNumber(String number) async =>
      throw UnimplementedError();
  @override
  Future<List<NumberSuggestion>> suggestNumbers({int count = 6}) async =>
      const [];
  @override
  Future<void> unblockNumber(String number) async {}
  @override
  Future<VoxoraUserProfile> updateMyProfile({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
  }) async => throw UnimplementedError();
  @override
  Future<void> updateTypingIndicatorsEnabled(bool enabled) async {}
}
