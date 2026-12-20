import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/features/contacts/contact_profile_screen.dart';
import 'package:voxora/features/contacts/contacts_repository.dart';
import 'package:voxora/features/settings/account_screen.dart';
import 'package:voxora/features/settings/edit_profile_screen.dart';
import 'package:voxora/features/settings/my_profile_screen.dart';
import 'package:voxora/features/settings/profile_repository.dart';
import 'package:voxora/services/account_bootstrap.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/account_scope.dart';
import 'package:voxora/services/secure_session_store.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  test(
    'ProfileRepository syncs and updates profile locally and on server',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final api = _ProfileFakeApi();
      final repo = ProfileRepository(database: () => database, api: api);

      try {
        final synced = await repo.syncFromServer();
        expect(synced.displayName, 'Ada Lovelace');
        expect(synced.about, 'Mathematician');
        expect(synced.avatarKind, 'preset');
        expect(synced.avatarValue, 'preset_2');

        await expectLater(
          () => repo.updateProfile(
            displayName: '   ',
            about: 'hi',
            avatarKind: 'initial',
            avatarValue: 'teal',
          ),
          throwsArgumentError,
        );

        final updated = await repo.updateProfile(
          displayName: 'Ada King',
          about: 'Analytical Engine',
          avatarKind: 'initial',
          avatarValue: 'coral',
        );
        expect(updated.displayName, 'Ada King');
        expect(updated.about, 'Analytical Engine');
        expect(updated.avatarKind, 'initial');
        expect(updated.avatarValue, 'coral');
        expect(api.updateCalls, 1);
      } finally {
        await database.close();
      }
    },
  );

  test('AccountBootstrap logout and deleteAccount manage local data', () async {
    final docsDir = await Directory.systemTemp.createTemp('voxora-docs-');
    final supportDir = await Directory.systemTemp.createTemp('voxora-sup-');
    final api = _ProfileFakeApi();
    final db = _FakeAccountDb();
    final scope = VoxoraAccountScope.forNumber('8400 123 456');
    final sqliteDir = Directory(
      '${docsDir.path}${Platform.pathSeparator}SQLite',
    )..createSync(recursive: true);
    final dbFile = File(
      '${sqliteDir.path}${Platform.pathSeparator}${scope.databaseName}',
    )..writeAsBytesSync([1, 2, 3]);
    final mediaDir = Directory(
      '${supportDir.path}${Platform.pathSeparator}voxora'
      '${Platform.pathSeparator}${scope.accountId}',
    )..createSync(recursive: true);

    final bootstrap = AccountBootstrap(
      api: api,
      database: db,
      documentsDirectory: () async => docsDir,
      supportDirectory: () async => supportDir,
    );

    try {
      // Logout keeping local data.
      await bootstrap.logout(eraseData: false);
      expect(api.logoutCalls, 1);
      expect(api.clearedNumbers, ['8400 123 456']);
      expect(dbFile.existsSync(), isTrue);
      expect(mediaDir.existsSync(), isTrue);

      // Logout erasing local data.
      api.session = const StoredVoxoraSession(
        number: '8400 123 456',
        accessToken: 'acc',
        refreshToken: 'ref',
      );
      await bootstrap.logout(eraseData: true);
      expect(dbFile.existsSync(), isFalse);
      expect(mediaDir.existsSync(), isFalse);

      // Delete account wipes server and local data.
      api.session = const StoredVoxoraSession(
        number: '8400 123 456',
        accessToken: 'acc',
        refreshToken: 'ref',
      );
      sqliteDir.createSync(recursive: true);
      dbFile.writeAsBytesSync([1, 2, 3]);
      await bootstrap.deleteAccount();
      expect(api.deleteCalls, 1);
      expect(dbFile.existsSync(), isFalse);
    } finally {
      VoxoraAccountScope.clear();
      if (docsDir.existsSync()) docsDir.deleteSync(recursive: true);
      if (supportDir.existsSync()) supportDir.deleteSync(recursive: true);
    }
  });

  testWidgets(
    'ContactProfileScreen refreshes server profile while keeping local nickname',
    (tester) async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final contactsRepo = SqliteContactsRepository(() => database);
      final blockedRepo = BlockedContactsRepository(
        database: () => database,
        api: _ProfileFakeApi(),
      );
      final api = _ProfileFakeApi();
      final contact = await contactsRepo.addContact(
        const VoxoraContact(
          id: 'c1',
          name: 'My Nickname',
          phoneNumber: '+91 99999 11111',
          about: 'Old about',
        ),
      );

      try {
        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: ContactProfileScreen(
              contact: contact,
              repository: contactsRepo,
              blockedContactsRepository: blockedRepo,
              api: api,
              onBack: () {},
              onRemoved: () {},
              onMessage: (_) {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('My Nickname'), findsOneWidget);
        expect(find.text('Updated from server'), findsOneWidget);
        final saved = await contactsRepo.getContactByNumber('+91 99999 11111');
        expect(saved?.name, 'My Nickname');
        expect(saved?.about, 'Updated from server');
        expect(saved?.avatarKind, 'preset');
        expect(saved?.avatarValue, 'preset_3');
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await database.close();
      }
    },
  );

  testWidgets('MyProfileScreen, EditProfileScreen, and AccountScreen flows', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final api = _ProfileFakeApi();
    final profileRepo = ProfileRepository(database: () => database, api: api);
    var savedCalled = false;
    bool? loggedOutErase;
    var deletedCalled = false;

    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: MyProfileScreen(repository: profileRepo, onEditProfile: () {}),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Ada Lovelace'), findsOneWidget);
      expect(find.text('8400 123 456'), findsOneWidget);

      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: EditProfileScreen(
            repository: profileRepo,
            onSaved: () => savedCalled = true,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('editProfile.displayName')),
        'Ada Updated',
      );
      await tester.enterText(
        find.byKey(const ValueKey('editProfile.about')),
        'Building engines',
      );
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(savedCalled, isTrue);

      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: AccountScreen(
            api: api,
            onLogout: (erase) async => loggedOutErase = erase,
            onDeleteAccount: () async => deletedCalled = true,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('8400 123 456'), findsOneWidget);

      await tester.tap(find.text('Log Out'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Keep Local Data'));
      await tester.pumpAndSettle();
      expect(loggedOutErase, isFalse);

      await tester.tap(find.text('Delete Account'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete Permanently'));
      await tester.pumpAndSettle();
      expect(deletedCalled, isTrue);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await database.close();
    }
  });
}

class _FakeAccountDb implements AccountDatabase {
  @override
  VoxoraDatabase? get activeDatabase => null;

  @override
  Future<void> openFor(VoxoraAccountScope scope) async {}

  @override
  Future<void> close() async {}
}

class _ProfileFakeApi implements VoxoraApi {
  StoredVoxoraSession? session = const StoredVoxoraSession(
    number: '8400 123 456',
    accessToken: 'acc',
    refreshToken: 'ref',
  );
  int updateCalls = 0;
  int logoutCalls = 0;
  int deleteCalls = 0;
  final List<String> clearedNumbers = [];

  @override
  Future<String?> lastActiveNumber() async => session?.number;

  @override
  Future<StoredVoxoraSession?> readSession() async => session;

  @override
  Future<void> clearSession(String number) async {
    clearedNumbers.add(number);
    session = null;
  }

  @override
  Future<StoredVoxoraSession> refreshSession(
    StoredVoxoraSession session,
  ) async => session;

  @override
  Future<List<NumberSuggestion>> suggestNumbers({int count = 6}) async =>
      const [];

  @override
  Future<NumberReservation> reserveNumber(String number) async =>
      throw UnimplementedError();

  @override
  Future<void> releaseReservation(NumberReservation reservation) async {}

  @override
  Future<NumberLookupResult> lookupNumber(String number) async =>
      NumberLookupResult(
        exists: true,
        number: number,
        profile: const VoxoraNumberProfile(
          displayName: 'Server Name',
          about: 'Updated from server',
          avatarKind: 'preset',
          avatarValue: 'preset_3',
        ),
      );

  @override
  Future<bool?> getTypingIndicatorsEnabled() async => true;

  @override
  Future<void> updateTypingIndicatorsEnabled(bool enabled) async {}

  @override
  Future<List<String>> getBlockedNumbers() async => const [];

  @override
  Future<void> blockNumber(String number) async {}

  @override
  Future<void> unblockNumber(String number) async {}

  @override
  Future<VoxoraUserProfile> getMyProfile() async => const VoxoraUserProfile(
    displayName: 'Ada Lovelace',
    about: 'Mathematician',
    avatarKind: 'preset',
    avatarValue: 'preset_2',
    updatedAt: '2026-12-19T00:00:00.000Z',
  );

  @override
  Future<VoxoraUserProfile> updateMyProfile({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
  }) async {
    updateCalls++;
    return VoxoraUserProfile(
      displayName: displayName,
      about: about,
      avatarKind: avatarKind,
      avatarValue: avatarValue,
      updatedAt: '2026-12-19T01:00:00.000Z',
    );
  }

  @override
  Future<VoxoraAccountDetails> getAccountDetails() async =>
      const VoxoraAccountDetails(
        number: '8400 123 456',
        registeredAt: '2026-01-15T00:00:00.000Z',
        discoverable: true,
      );

  @override
  Future<void> logoutServer({String? refreshToken}) async {
    logoutCalls++;
  }

  @override
  Future<void> deleteAccount() async {
    deleteCalls++;
  }

  @override
  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {}

  @override
  Future<bool> hasPushToken() async => false;

  @override
  Future<void> updatePushToken(String fcmToken) async {}

  @override
  Future<void> deletePushToken() async {}

  @override
  Future<bool> checkHealth() async => true;

  @override
  Future<String> login({
    required String number,
    required String password,
  }) async => number;

  @override
  Future<String> register({
    required String number,
    required String password,
    required String reservationToken,
    required String displayName,
    required String avatarColor,
    String? about,
  }) async => number;
}
