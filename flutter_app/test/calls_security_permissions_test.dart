import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/app/chat_tab_shell.dart';
import 'package:voxora/features/calls/call_details_screen.dart';
import 'package:voxora/features/calls/calls_repository.dart';
import 'package:voxora/features/calls/calls_screen.dart';
import 'package:voxora/features/contacts/contacts_repository.dart';
import 'package:voxora/features/onboarding/permissions_screen.dart';
import 'package:voxora/features/settings/app_preferences_repository.dart';
import 'package:voxora/features/settings/security_settings_screen.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/messaging/message_transport.dart';
import 'package:voxora/theme/voxora_theme.dart';

import 'support/fake_message_transport.dart';

void main() {
  test('CallsRepository stores, filters, and deletes call logs', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repo = SqliteCallsRepository(() => database);

    try {
      await repo.saveCall(
        const CallLogEntry(
          id: 'c1',
          callId: 'call-1',
          phoneNumber: '+91 99999 11111',
          direction: 'incoming',
          kind: 'voice',
          startedAt: '2026-12-19T10:00:00.000Z',
          outcome: 'missed',
        ),
      );
      await repo.saveCall(
        const CallLogEntry(
          id: 'c2',
          callId: 'call-2',
          phoneNumber: '+91 99999 11111',
          direction: 'outgoing',
          kind: 'video',
          startedAt: '2026-12-19T11:00:00.000Z',
          outcome: 'answered',
          durationSeconds: 95,
        ),
      );

      final all = await repo.getCalls();
      expect(all.map((e) => e.id), ['c2', 'c1']);
      expect(all.last.isMissed, isTrue);
      expect(await repo.getCallById('c1'), isNotNull);

      await repo.deleteCallsForNumber('+91 99999 11111');
      expect(await repo.getCalls(), isEmpty);
    } finally {
      await database.close();
    }
  });

  testWidgets(
    'CallsScreen filters/searches and CallDetailsScreen clears history',
    (tester) async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final callsRepo = SqliteCallsRepository(() => database);
      final contactsRepo = SqliteContactsRepository(() => database);
      await contactsRepo.addContact(
        const VoxoraContact(
          id: 'ct1',
          name: 'Ada Lovelace',
          phoneNumber: '+91 99999 11111',
        ),
      );
      await callsRepo.saveCall(
        const CallLogEntry(
          id: 'c1',
          callId: 'call-1',
          phoneNumber: '+91 99999 11111',
          direction: 'incoming',
          kind: 'voice',
          startedAt: '2026-12-19T10:00:00.000Z',
          outcome: 'missed',
        ),
      );
      CallLogEntry? opened;
      String? messaged;
      var deleted = false;

      try {
        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: CallsScreen(
              callsRepository: callsRepo,
              contactsRepository: contactsRepo,
              onOpenCallDetails: (call) => opened = call,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Ada Lovelace'), findsOneWidget);

        await tester.tap(find.text('Outgoing'));
        await tester.pumpAndSettle();
        expect(find.text('No calls found'), findsOneWidget);

        await tester.tap(find.text('Missed'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Ada Lovelace'));
        expect(opened?.id, 'c1');

        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: CallDetailsScreen(
              callId: 'c1',
              callsRepository: callsRepo,
              contactsRepository: contactsRepo,
              onMessage: (number) => messaged = number,
              onDeleted: () => deleted = true,
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Message'));
        expect(messaged, '+91 99999 11111');

        await tester.tap(find.byTooltip('Clear call history'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(FilledButton, 'Clear'));
        await tester.pumpAndSettle();
        expect(deleted, isTrue);
        expect(await callsRepo.getCalls(), isEmpty);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await database.close();
      }
    },
  );

  test(
    'SecurityPreferences hashes and verifies 4-digit PIN without storing plaintext',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final repo = AppPreferencesRepository(() => database);

      try {
        await repo.setAppLockPin('4829');
        expect(await repo.verifyAppLockPin('4829'), isTrue);
        expect(await repo.verifyAppLockPin('0000'), isFalse);

        final row = await database
            .customSelect(
              "SELECT value FROM local_settings WHERE key = 'security.pinHash'",
            )
            .getSingle();
        expect(row.read<String>('value'), isNot('4829'));
        expect(row.read<String>('value'), isNotEmpty);

        await repo.clearAppLockPin();
        expect((await repo.getSecurityPreferences()).hasPin, isFalse);
      } finally {
        await database.close();
      }
    },
  );

  testWidgets('SecuritySettingsScreen enables and disables App Lock with PIN', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repo = AppPreferencesRepository(() => database);

    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: SecuritySettingsScreen(preferencesRepository: repo),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('App lock'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('security.pinInput')),
        '1234',
      );
      await tester.tap(find.text('Confirm'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('security.pinInput')),
        '1234',
      );
      await tester.tap(find.text('Confirm'));
      await tester.pumpAndSettle();

      expect((await repo.getSecurityPreferences()).appLockEnabled, isTrue);
      expect(find.text('Change PIN'), findsOneWidget);

      await tester.tap(find.text('App lock'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('security.pinInput')),
        '1234',
      );
      await tester.tap(find.text('Confirm'));
      await tester.pumpAndSettle();
      expect((await repo.getSecurityPreferences()).appLockEnabled, isFalse);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await database.close();
    }
  });

  testWidgets(
    'PermissionsScreen requests selected permissions and never blocks continue',
    (tester) async {
      var continued = false;
      bool? requestedMic;

      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: PermissionsScreen(
            onContinue: () => continued = true,
            requestPermissionsAction:
                ({
                  required notifications,
                  required microphone,
                  required camera,
                }) async {
                  requestedMic = microphone;
                  throw StateError('denied');
                },
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Microphone'));
      await tester.pump();
      await tester.tap(find.text('Allow & Continue'));
      await tester.pumpAndSettle();

      expect(requestedMic, isTrue);
      expect(continued, isTrue);
    },
  );

  testWidgets('ChatTabShell prompts and signs out locally on sessionRevoked', (
    tester,
  ) async {
    final transport = FakeMessageTransport();
    var revokedHandled = false;

    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: ChatTabShell(
            location: '/chats',
            messageTransport: transport,
            onSessionRevoked: () async => revokedHandled = true,
            child: const SizedBox.shrink(),
          ),
        ),
      );
      await tester.pump();

      transport.connectionController.add(
        const MessageConnectionStatus(
          MessageConnectionPhase.sessionRevoked,
          error: 'This account was signed in on another device.',
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Signed in elsewhere'), findsOneWidget);
      await tester.tap(find.text('Return to Welcome'));
      await tester.pumpAndSettle();
      expect(revokedHandled, isTrue);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await transport.dispose();
    }
  });
}
