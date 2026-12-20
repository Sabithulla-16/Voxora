import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:drift/native.dart';
import 'package:voxora/app/voxora_app.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/services/account_bootstrap.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/account_scope.dart';
import 'package:voxora/features/onboarding/login_screen.dart';
import 'package:voxora/features/onboarding/number_rules.dart';
import 'package:voxora/features/onboarding/number_selection_screen.dart';
import 'package:voxora/features/onboarding/profile_setup_screen.dart';
import 'package:voxora/features/onboarding/welcome_screen.dart';
import 'package:voxora/services/secure_session_store.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';
import 'support/fake_message_transport.dart';

void main() {
  testWidgets('renders Voxora welcome screen', (tester) async {
    await _pumpAppToWelcome(tester);

    expect(find.byType(WelcomeScreen), findsOneWidget);
    expect(find.text('Create a number'), findsOneWidget);
    expect(find.byType(TextButton), findsOneWidget);
  });

  testWidgets('opens the number selection route from welcome', (tester) async {
    await _pumpAppToWelcome(tester);
    await tester.tap(find.text('Create a number'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.byType(NumberSelectionScreen), findsOneWidget);
    expect(find.text('Use your number.'), findsOneWidget);
    expect(find.text('Your Phone Number'), findsOneWidget);
  });

  testWidgets('opens the sign-in route from welcome', (tester) async {
    await _pumpAppToWelcome(tester);
    await tester.tap(find.byType(TextButton));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.byType(LoginScreen), findsOneWidget);
    expect(find.text('Welcome Back'), findsOneWidget);
  });

  testWidgets('authenticated users can enter the Chats tab shell', (
    tester,
  ) async {
    final api = _FakeVoxoraApi();
    final database = _FakeAccountDatabase();
    await tester.pumpWidget(
      VoxoraApp(
        api: api,
        accountDatabase: database,
        conversationsRepository: _EmptyConversationsRepository(),
        messageTransport: FakeMessageTransport(),
      ),
    );
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    await tester.tap(find.byType(TextButton));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await tester.enterText(
      find.byKey(const ValueKey('login.number')),
      '8400123456',
    );
    await tester.enterText(
      find.byKey(const ValueKey('login.password')),
      'correct horse battery staple',
    );
    await tester.tap(find.text('Log In'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    await tester.tap(find.text('Continue to Chats'));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(database.openedScope?.accountId, '2374b9b21577477a');
    expect(find.text('Messages'), findsOneWidget);
    expect(find.text('Chats'), findsOneWidget);
    expect(find.text('Calls'), findsOneWidget);
    expect(find.text('Your conversations '), findsNothing);
    expect(find.text('Your conversations start here.'), findsOneWidget);
  });

  testWidgets('submits canonical number and password to sign-in API', (
    tester,
  ) async {
    final api = _FakeVoxoraApi();
    String? signedInNumber;
    await tester.pumpWidget(
      MaterialApp(
        home: LoginScreen(
          api: api,
          onSignedIn: (number) => signedInNumber = number,
        ),
      ),
    );
    await tester.pump();
    await tester.enterText(
      find.byKey(const ValueKey('login.number')),
      '8400 123 456',
    );
    await tester.enterText(
      find.byKey(const ValueKey('login.password')),
      'correct horse battery staple',
    );
    await tester.tap(find.text('Log In'));
    await tester.pump();

    expect(api.loginCalls, 1);
    expect(api.loginNumber, '+91 8400 123456');
    expect(signedInNumber, '+91 8400 123456');
  });

  testWidgets('enforces the server lockout countdown after HTTP 429', (
    tester,
  ) async {
    final api = _FakeVoxoraApi()
      ..loginFailure = const VoxoraApiFailure(
        message: 'Too many attempts',
        status: 429,
        details: {'retryAfter': 2},
      );
    await tester.pumpWidget(
      MaterialApp(
        home: LoginScreen(api: api, onSignedIn: (_) {}),
      ),
    );
    await tester.enterText(
      find.byKey(const ValueKey('login.number')),
      '8400123456',
    );
    await tester.enterText(
      find.byKey(const ValueKey('login.password')),
      'incorrect-password',
    );
    await tester.tap(find.text('Log In'));
    await tester.pump();

    expect(find.textContaining('0:02'), findsNWidgets(2));
    expect(
      find.text('Locked (0:02)'),
      findsOneWidget,
    );
    expect(
      tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed,
      isNull,
    );
    await tester.pump(const Duration(seconds: 1));
    expect(find.textContaining('0:01'), findsNWidgets(2));
    await tester.pump(const Duration(seconds: 1));
    expect(find.textContaining('Too many failed attempts'), findsNothing);
  });

  testWidgets('continues with the selected reserved number', (tester) async {
    NumberReservation? selected;
    await tester.pumpWidget(
      MaterialApp(
        home: NumberSelectionScreen(
          api: _FakeVoxoraApi(),
          onContinue: (reservation) => selected = reservation,
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 10));

    await tester.enterText(find.byType(TextField), '8400123456');
    await tester.pump();
    await tester.tap(find.text('Continue'));
    await tester.pump();

    expect(selected?.number, '+91 8400 123456');
    expect(selected?.reservationToken, '');
  });

  testWidgets('registers only after profile and password requirements pass', (
    tester,
  ) async {
    final api = _FakeVoxoraApi();
    String? registeredNumber;
    await tester.pumpWidget(
      MaterialApp(
        home: ProfileSetupScreen(
          api: api,
          reservation: NumberReservation(
            number: '+91 8400 123456',
            reservationToken: 'reservation-token',
            expiresAt: DateTime.now().add(const Duration(minutes: 10)),
          ),
          onRegistered: (number) => registeredNumber = number,
        ),
      ),
    );
    await tester.enterText(
      find.byKey(const ValueKey('profile.password')),
      'unique-passphrase-42',
    );
    await tester.enterText(
      find.byKey(const ValueKey('profile.confirmPassword')),
      'unique-passphrase-42',
    );
    await tester.scrollUntilVisible(
      find.text('Display Name *'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(
      find.byKey(const ValueKey('profile.displayName')),
      'Alex',
    );
    await tester.pump();
    await tester.scrollUntilVisible(
      find.text('Create Account'),
      300,
      scrollable: find.byType(Scrollable).first,
    );

    expect(
      tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed,
      isNotNull,
    );
    await tester.tap(find.text('Create Account'));
    await tester.pump();

    expect(api.registrationCalls, 1);
    expect(registeredNumber, '+91 8400 123456');
  });

  test('applies the existing Voxora number rules', () {
    expect(formatVoxoraNumber('8400123456'), '8400 123 456');
    expect(canonicalVoxoraNumber('8400123456'), '+91 8400 123456');
    expect(validateVoxoraNumber('8400123456'), isNull);
    expect(validateVoxoraNumber('9112345678'), contains('reserved prefix'));
    expect(validateVoxoraNumber('1111111111'), contains('identical digits'));
  });

  test('matches the existing per-account session key derivation', () {
    expect(deriveVoxoraAccountId('+91 8400 123456'), '2374b9b21577477a');
  });

  test('applies the nine account database migrations in order', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    try {
      final tables = await database
          .customSelect("SELECT name FROM sqlite_master WHERE type = 'table'")
          .get();
      expect(
        tables.map((row) => row.read<String>('name')),
        containsAll([
          'migrations',
          'contacts',
          'blocked',
          'conversations',
          'messages',
          'pending_messages',
          'local_settings',
          'link_previews',
          'attachments',
          'calls',
        ]),
      );
      final migrations = await database
          .customSelect('SELECT id, name FROM migrations ORDER BY id')
          .get();
      expect(migrations.map((row) => row.read<int>('id')).toList(), [
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
      ]);
      expect(migrations.last.read<String>('name'), '009_calls_history');
      final attachmentColumns = await database
          .customSelect('PRAGMA table_info(attachments)')
          .get();
      expect(
        attachmentColumns.map((row) => row.read<String>('name')),
        containsAll(['errorReason', 'durationMs', 'waveform', 'isListened']),
      );
    } finally {
      await database.close();
    }
  });

  test(
    'restores a local account when the refresh endpoint is offline',
    () async {
      final api = _FakeVoxoraApi()
        ..session = const StoredVoxoraSession(
          number: '+91 8400 123456',
          accessToken: 'access',
          refreshToken: 'refresh',
        )
        ..refreshFailure = const VoxoraApiFailure(
          message: 'Network unavailable',
          code: 'NETWORK_ERROR',
        );
      final database = _FakeAccountDatabase();
      final bootstrap = AccountBootstrap(api: api, database: database);

      final result = await bootstrap.restoreSession();

      expect(result?.number, '+91 8400 123456');
      expect(result?.offline, isTrue);
      expect(database.openedScope?.databaseName, 'voxora_2374b9b21577477a.db');
      expect(VoxoraAccountScope.active?.number, '+91 8400 123456');
    },
  );

  test(
    'refreshes tokens before completing online session restoration',
    () async {
      final api = _FakeVoxoraApi()
        ..session = const StoredVoxoraSession(
          number: '+91 8400 123456',
          accessToken: 'access',
          refreshToken: 'refresh',
        );
      final database = _FakeAccountDatabase();
      final bootstrap = AccountBootstrap(api: api, database: database);

      final result = await bootstrap.restoreSession();

      expect(result?.offline, isFalse);
      expect(api.refreshCalls, 1);
      expect(database.openedScope?.accountId, '2374b9b21577477a');
    },
  );

  test('opens the account database after authentication', () async {
    final database = _FakeAccountDatabase();
    final bootstrap = AccountBootstrap(
      api: _FakeVoxoraApi(),
      database: database,
    );

    await bootstrap.openAccount('+91 8400 123456');

    expect(database.openedScope?.accountId, '2374b9b21577477a');
    expect(VoxoraAccountScope.active?.number, '+91 8400 123456');
    VoxoraAccountScope.clear();
  });

  test('clears invalid credentials but preserves the local database', () async {
    final api = _FakeVoxoraApi()
      ..session = const StoredVoxoraSession(
        number: '+91 8400 123456',
        accessToken: 'access',
        refreshToken: 'revoked',
      )
      ..refreshFailure = const VoxoraApiFailure(
        message: 'Session revoked',
        status: 401,
        code: 'UNAUTHORIZED',
      );
    final database = _FakeAccountDatabase();
    final bootstrap = AccountBootstrap(api: api, database: database);

    final result = await bootstrap.restoreSession();

    expect(result, isNull);
    expect(api.clearedNumber, '+91 8400 123456');
    expect(database.closeCalls, 1);
    expect(VoxoraAccountScope.active, isNull);
  });

  test('keeps the existing Voxora light and dark brand colors', () {
    expect(VoxoraTheme.light.scaffoldBackgroundColor, const Color(0xFFF6F5F1));
    expect(VoxoraTheme.light.colorScheme.primary, const Color(0xFFD97757));
    expect(VoxoraTheme.dark.scaffoldBackgroundColor, const Color(0xFF101114));
    expect(VoxoraTheme.dark.colorScheme.primary, const Color(0xFFE58B6D));
  });
}

Future<void> _pumpAppToWelcome(WidgetTester tester) async {
  await tester.pumpWidget(VoxoraApp(api: _FakeVoxoraApi()));
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

class _FakeVoxoraApi implements VoxoraApi {
  int registrationCalls = 0;
  int loginCalls = 0;
  String? loginNumber;
  VoxoraApiFailure? loginFailure;
  VoxoraApiFailure? refreshFailure;
  StoredVoxoraSession? session;
  String? clearedNumber;
  int refreshCalls = 0;
  bool? serverTypingIndicatorsEnabled;
  int typingPreferenceUpdates = 0;

  final _suggestion = NumberSuggestion(
    number: '+91 8400 123456',
    reservationToken: 'reservation-token',
    expiresAt: DateTime.now().add(const Duration(minutes: 10)),
  );

  @override
  Future<String?> lastActiveNumber() async => null;

  @override
  Future<StoredVoxoraSession?> readSession() async => session;

  @override
  Future<void> clearSession(String number) async {
    clearedNumber = number;
  }

  @override
  Future<StoredVoxoraSession> refreshSession(
    StoredVoxoraSession session,
  ) async {
    refreshCalls++;
    if (refreshFailure != null) throw refreshFailure!;
    return session;
  }

  @override
  Future<String> login({
    required String number,
    required String password,
  }) async {
    loginCalls++;
    loginNumber = number;
    if (loginFailure != null) throw loginFailure!;
    return number;
  }

  @override
  Future<String> register({
    required String number,
    required String password,
    required String reservationToken,
    required String displayName,
    required String avatarColor,
    String? about,
  }) async {
    registrationCalls++;
    return number;
  }

  @override
  Future<NumberReservation> reserveNumber(String number) async {
    return NumberReservation(
      number: number,
      reservationToken: 'reservation-token',
      expiresAt: DateTime.now().add(const Duration(minutes: 10)),
    );
  }

  @override
  Future<void> releaseReservation(NumberReservation reservation) async {}

  @override
  Future<NumberLookupResult> lookupNumber(String number) async =>
      const NumberLookupResult(exists: false);

  @override
  Future<bool?> getTypingIndicatorsEnabled() async =>
      serverTypingIndicatorsEnabled;

  @override
  Future<void> updateTypingIndicatorsEnabled(bool enabled) async {
    typingPreferenceUpdates++;
    serverTypingIndicatorsEnabled = enabled;
  }

  @override
  Future<List<String>> getBlockedNumbers() async => const [];

  @override
  Future<void> blockNumber(String number) async {}

  @override
  Future<void> unblockNumber(String number) async {}

  @override
  Future<VoxoraUserProfile> getMyProfile() async => const VoxoraUserProfile(
    displayName: 'Voxora User',
    about: 'Available on Voxora',
    avatarKind: 'initial',
    avatarValue: 'teal',
  );

  @override
  Future<VoxoraUserProfile> updateMyProfile({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
  }) async => VoxoraUserProfile(
    displayName: displayName,
    about: about,
    avatarKind: avatarKind,
    avatarValue: avatarValue,
  );

  @override
  Future<VoxoraAccountDetails> getAccountDetails() async =>
      const VoxoraAccountDetails(
        number: '+91 8400 123456',
        registeredAt: '2026-01-01T00:00:00.000Z',
        discoverable: true,
      );

  @override
  Future<void> logoutServer({String? refreshToken}) async {}

  @override
  Future<void> deleteAccount() async {}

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
  Future<List<NumberSuggestion>> suggestNumbers({int count = 6}) async {
    return [_suggestion];
  }
}

class _FakeAccountDatabase implements AccountDatabase {
  VoxoraAccountScope? openedScope;
  int closeCalls = 0;

  @override
  VoxoraDatabase? get activeDatabase => null;

  @override
  Future<void> openFor(VoxoraAccountScope scope) async {
    openedScope = scope;
  }

  @override
  Future<void> close() async {
    closeCalls++;
  }
}

class _EmptyConversationsRepository implements ConversationsRepository {
  @override
  Future<List<ConversationSummary>> getConversations() async => const [];

  @override
  Future<List<ConversationSummary>> searchConversations(String query) async =>
      const [];

  @override
  Future<ConversationSummary?> findByPhoneNumber(String phoneNumber) async =>
      null;

  @override
  Future<void> markAsRead(String conversationId) async {}

  @override
  Future<void> updateLastMessage({
    required String conversationId,
    required String name,
    required String phoneNumber,
    required String message,
    required String status,
    required int timestamp,
    required bool isOutgoing,
    required bool incrementUnread,
  }) async {}

  @override
  Future<void> updateDeliveryStatus(
    String conversationId,
    String status,
  ) async {}
}
