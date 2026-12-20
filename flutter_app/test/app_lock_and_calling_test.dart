import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/app/app_lock_gate.dart';
import 'package:voxora/features/calls/active_call_screen.dart';
import 'package:voxora/features/calls/incoming_call_screen.dart';
import 'package:voxora/features/calls/video_call_screen.dart';
import 'package:voxora/features/settings/app_preferences_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/calling/call_signaling_client.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  test(
    'CallSignalingClient matches Expo call.* protocol and buffers signals',
    () {
      final sent = <Map<String, Object?>>[];
      final client = CallSignalingClient(
        send: (payload) {
          sent.add(payload);
          return true;
        },
      );

      // Signal arriving before handler attaches is buffered.
      client.handleServerEvent({
        'type': 'call.signal',
        'callId': 'call-1',
        'from': '+91 99999 11111',
        'signalType': 'offer',
        'payload': {'sdp': 'v=0'},
      });

      final receivedSignals = <CallSignalEvent>[];
      CallIncomingEvent? incoming;
      String? endedReason;
      client.setHandler(
        CallSignalingHandler(
          onIncoming: (event) => incoming = event,
          onSignal: receivedSignals.add,
          onEnded: (_, reason) => endedReason = reason,
        ),
      );

      expect(receivedSignals, hasLength(1));
      expect(receivedSignals.single.signalType, 'offer');

      client.handleServerEvent({
        'type': 'call.incoming',
        'callId': 'call-2',
        'from': '+91 88888 22222',
        'kind': 'video',
      });
      expect(incoming?.kind, 'video');
      expect(incoming?.from, '+91 88888 22222');

      client.handleServerEvent({
        'type': 'call.ended',
        'callId': 'call-2',
        'reason': 'remote_hangup',
      });
      expect(endedReason, 'remote_hangup');

      expect(
        client.sendInvite(
          callId: 'call-3',
          to: '+91 77777 33333',
          kind: 'video',
        ),
        isTrue,
      );
      expect(client.sendAccept('call-3'), isTrue);
      expect(client.sendDecline('call-3'), isTrue);
      expect(client.sendCancel('call-3'), isTrue);
      expect(client.sendEnd('call-3'), isTrue);
      expect(
        client.sendSignal(
          callId: 'call-3',
          signalType: 'candidate',
          payload: {'candidate': 'abc'},
        ),
        isTrue,
      );
      expect(
        client.sendState(callId: 'call-3', state: {'muted': true}),
        isTrue,
      );

      expect(sent.map((e) => e['type']), [
        'call.invite',
        'call.accept',
        'call.decline',
        'call.cancel',
        'call.end',
        'call.signal',
        'call.state',
      ]);
      client.dispose();
    },
  );

  testWidgets('AppLockGate locks with PIN on launch and after resume timeout', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repo = AppPreferencesRepository(() => database);
    await repo.setAppLockPin('2468');
    await repo.saveSecurityPreferences(
      const SecurityPreferences(
        appLockEnabled: true,
        autoLockTimeout: '1_min',
        hasPin: true,
      ),
    );
    var clock = DateTime.utc(2026, 12, 19, 12, 0, 0);

    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: AppLockGate(
            preferencesRepository: repo,
            now: () => clock,
            child: const Scaffold(body: Text('Unlocked Content')),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Voxora is locked'), findsOneWidget);

      await tester.enterText(
        find.byKey(const ValueKey('appLock.pinInput')),
        '0000',
      );
      await tester.tap(find.text('Unlock'));
      await tester.pumpAndSettle();
      expect(find.text('Incorrect PIN. Try again.'), findsOneWidget);

      await tester.enterText(
        find.byKey(const ValueKey('appLock.pinInput')),
        '2468',
      );
      await tester.tap(find.text('Unlock'));
      await tester.pumpAndSettle();
      expect(find.text('Unlocked Content'), findsOneWidget);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      clock = clock.add(const Duration(minutes: 2));
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.text('Voxora is locked'), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await database.close();
    }
  });

  testWidgets(
    'ActiveCallScreen, IncomingCallScreen, and VideoCallScreen controls',
    (tester) async {
      var muted = false;
      var ended = false;
      var accepted = false;
      var declined = false;
      var cameraToggled = false;
      var switched = false;

      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: ActiveCallScreen(
            remoteNumber: '+91 99999 11111',
            remoteName: 'Ada Lovelace',
            status: CallUiStatus.connected,
            durationSeconds: 75,
            onToggleMute: () => muted = true,
            onToggleSpeaker: () {},
            onEndCall: () => ended = true,
          ),
        ),
      );
      expect(find.text('01:15'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.mic_rounded));
      await tester.tap(find.byIcon(Icons.call_end_rounded));
      expect(muted, isTrue);
      expect(ended, isTrue);

      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: IncomingCallScreen(
            callerNumber: '+91 99999 11111',
            callerName: 'Ada Lovelace',
            kind: 'video',
            onAccept: () => accepted = true,
            onDecline: () => declined = true,
          ),
        ),
      );
      expect(find.text('Incoming Voxora video call'), findsOneWidget);
      await tester.tap(find.byType(FloatingActionButton).last);
      await tester.tap(find.byType(FloatingActionButton).first);
      expect(accepted, isTrue);
      expect(declined, isTrue);

      await tester.pumpWidget(
        MaterialApp(
          theme: VoxoraTheme.light,
          home: VideoCallScreen(
            remoteNumber: '+91 99999 11111',
            remoteName: 'Ada Lovelace',
            status: CallUiStatus.connected,
            durationSeconds: 10,
            onToggleMute: () {},
            onToggleCamera: () => cameraToggled = true,
            onSwitchCamera: () => switched = true,
            onToggleSpeaker: () {},
            onEndCall: () {},
          ),
        ),
      );
      await tester.tap(find.byTooltip('Turn camera off'));
      await tester.tap(find.byTooltip('Switch camera'));
      expect(cameraToggled, isTrue);
      expect(switched, isTrue);
    },
  );
}
