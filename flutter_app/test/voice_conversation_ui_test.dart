import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/features/chats/conversation_screen.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/audio/voice_player_service.dart';
import 'package:voxora/services/audio/voice_recorder_service.dart';
import 'package:voxora/services/media_transfer_api.dart';
import 'package:voxora/services/media_transfer_service.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

import 'support/fake_message_transport.dart';

void main() {
  testWidgets(
    'records, pauses, discards, and sends voice messages with permission checks',
    (tester) async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final mediaDir = Directory.systemTemp.createTempSync('voxora-voice-ui-');
      final tempDir = Directory.systemTemp.createTempSync('voxora-voice-rec-');

      final conversations = SqliteConversationsRepository(() => database);
      final messages = SqliteMessagesRepository(() => database);
      final attachments = SqliteAttachmentsRepository(() => database);
      final transport = FakeMessageTransport(
        onMarkConversationAsRead: conversations.markAsRead,
      );
      final mediaService = MediaTransferService(
        api: _FakeMediaApi(),
        attachmentsRepository: attachments,
        messagesRepository: messages,
        conversationsRepository: conversations,
        blockedContactsRepository: BlockedContactsRepository(
          database: () => database,
          api: HttpVoxoraApi(),
        ),
        messageTransport: transport,
        mediaDirectory: (_) async => mediaDir,
      );

      final permissionClient = _WidgetFakePermissionClient(
        MicrophonePermissionResult.denied,
      );
      var clock = DateTime.utc(2026, 12, 19, 12, 0, 0);
      final recorder = VoiceRecorderService(
        permissionClient: permissionClient,
        backend: _WidgetFakeRecorderBackend(),
        tempDirectoryProvider: () async => tempDir,
        now: () => clock,
      );
      final player = VoicePlayerService(
        backend: _WidgetFakePlayerBackend(),
        attachmentsRepository: attachments,
      );

      await database.customStatement('''
      INSERT INTO conversations (
        id, name, phoneNumber, lastMessage, lastMessageTime, rawTimestamp,
        unreadCount
      ) VALUES (
        'conv_1234567890', 'Ada Lovelace', '+91 12345 67890',
        'Hi', '10:00 AM', 100, 0
      )
    ''');

      try {
        await tester.pumpWidget(
          MaterialApp(
            theme: VoxoraTheme.light,
            home: ConversationScreen(
              conversation: const ConversationSummary(
                id: 'conv_1234567890',
                name: 'Ada Lovelace',
                phoneNumber: '+91 12345 67890',
                lastMessage: 'Hi',
                lastMessageTime: '10:00 AM',
                rawTimestamp: 100,
                unreadCount: 0,
                isOutgoing: false,
                deliveryStatus: 'read',
              ),
              conversationsRepository: conversations,
              messagesRepository: messages,
              messageTransport: transport,
              attachmentsRepository: attachments,
              mediaTransferService: mediaService,
              voiceRecorderService: recorder,
              voicePlayerService: player,
              onSearch: () async => null,
              onMessageInfo: (_) {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Mic button is shown when composer is empty; switches to Send when typed.
        expect(find.byKey(const ValueKey('conversation.mic')), findsOneWidget);
        await tester.enterText(
          find.byKey(const ValueKey('conversation.composer')),
          'hello',
        );
        await tester.pump();
        expect(find.byTooltip('Send message'), findsOneWidget);
        await tester.enterText(
          find.byKey(const ValueKey('conversation.composer')),
          '',
        );
        await tester.pump();
        expect(find.byKey(const ValueKey('conversation.mic')), findsOneWidget);

        // Denied permission shows snackbar.
        await tester.tap(find.byKey(const ValueKey('conversation.mic')));
        await tester.pumpAndSettle();
        expect(
          find.text(
            'Microphone permission is required to record voice messages.',
          ),
          findsOneWidget,
        );
        ScaffoldMessenger.of(
          tester.element(find.byType(ConversationScreen)),
        ).clearSnackBars();
        await tester.pumpAndSettle();

        // Permanently denied permission shows settings dialog.
        permissionClient.nextResult =
            MicrophonePermissionResult.permanentlyDenied;
        await tester.tap(find.byKey(const ValueKey('conversation.mic')));
        await tester.pumpAndSettle();
        expect(find.text('Microphone Permission Required'), findsOneWidget);
        await tester.tap(find.text('Open Settings'));
        await tester.pumpAndSettle();
        expect(permissionClient.openedSettings, isTrue);

        // Grant permission and start recording.
        permissionClient.nextResult = MicrophonePermissionResult.granted;
        await tester.tap(find.byKey(const ValueKey('conversation.mic')));
        await tester.pump();
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 100)),
        );
        await tester.pump();
        expect(
          find.byKey(const ValueKey('conversation.recording_bar')),
          findsOneWidget,
        );

        // Pause and discard.
        await tester.tap(find.byTooltip('Pause recording'));
        await tester.pump();
        expect(find.byTooltip('Resume recording'), findsOneWidget);
        await tester.tap(find.byTooltip('Discard recording'));
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 50)),
        );
        await tester.pumpAndSettle();
        ScaffoldMessenger.of(
          tester.element(find.byType(ConversationScreen)),
        ).clearSnackBars();
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey('conversation.recording_bar')),
          findsNothing,
        );

        // Record >= 1s and send.
        await tester.tap(find.byKey(const ValueKey('conversation.mic')));
        await tester.pump();
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 100)),
        );
        await tester.pump();
        clock = clock.add(const Duration(seconds: 2));
        await tester.tap(find.byTooltip('Send voice message'));
        for (var i = 0; i < 20 && transport.sentMediaPayloads.isEmpty; i++) {
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 50)),
          );
          await tester.pump();
        }
        await tester.pumpAndSettle();

        expect(transport.sentMediaPayloads, hasLength(1));
        expect(transport.sentMediaPayloads.single['kind'], 'voice');
        expect(transport.sentMediaPayloads.single['mime'], 'audio/m4a');
        expect(transport.sentMediaPayloads.single['durationMs'], 2000);
        expect(find.text('VOICE'), findsOneWidget);
        expect(find.text('0:02'), findsOneWidget);

        // Cycle playback speed and toggle play/pause on the VoiceMessageBubble.
        await tester.tap(find.text('1x'));
        await tester.pump();
        expect(find.text('1.5x'), findsOneWidget);
        await tester.tap(find.byTooltip('Play voice message'));
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 50)),
        );
        await tester.pump();
        expect(find.byTooltip('Pause voice message'), findsOneWidget);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        recorder.dispose();
        player.dispose();
        await transport.dispose();
        await database.close();
        for (final dir in [mediaDir, tempDir]) {
          try {
            if (dir.existsSync()) dir.deleteSync(recursive: true);
          } catch (_) {}
        }
      }
    },
  );
}

class _WidgetFakePermissionClient implements AudioPermissionClient {
  _WidgetFakePermissionClient(this.nextResult);

  MicrophonePermissionResult nextResult;
  bool openedSettings = false;

  @override
  Future<MicrophonePermissionResult> ensureMicrophonePermission() async =>
      nextResult;

  @override
  Future<bool> openSettings() async {
    openedSettings = true;
    return true;
  }
}

class _WidgetFakeRecorderBackend implements AudioRecorderBackend {
  String? _path;

  @override
  Future<void> start(String outputPath) async {
    _path = outputPath;
    File(outputPath).writeAsBytesSync([1, 2, 3, 4, 5, 6]);
  }

  @override
  Future<void> pause() async {}

  @override
  Future<void> resume() async {}

  @override
  Future<String?> stop() async => _path;

  @override
  Future<void> cancel() async {
    _path = null;
  }

  @override
  Future<double?> getAmplitudeDb() async => -18;

  @override
  Future<void> dispose() async {}
}

class _WidgetFakePlayerBackend implements AudioPlayerBackend {
  final _pos = StreamController<Duration>.broadcast();
  final _dur = StreamController<Duration?>.broadcast();
  final _state = StreamController<AudioPlayerBackendState>.broadcast();

  @override
  Stream<Duration> get positionStream => _pos.stream;

  @override
  Stream<Duration?> get durationStream => _dur.stream;

  @override
  Stream<AudioPlayerBackendState> get stateStream => _state.stream;

  @override
  Future<Duration?> setFilePath(String path) async =>
      const Duration(seconds: 2);

  @override
  Future<void> setSpeed(double speed) async {}

  @override
  Future<void> play() async {
    _state.add(const AudioPlayerBackendState(playing: true, completed: false));
  }

  @override
  Future<void> pause() async {
    _state.add(const AudioPlayerBackendState(playing: false, completed: false));
  }

  @override
  Future<void> stop() async {
    _state.add(const AudioPlayerBackendState(playing: false, completed: false));
  }

  @override
  Future<void> seek(Duration position) async {}

  @override
  Future<void> dispose() async {
    await _pos.close();
    await _dur.close();
    await _state.close();
  }
}

class _FakeMediaApi implements MediaTransferApi {
  @override
  Future<MediaUploadReservation> beginUpload({
    required String recipient,
    required int ciphertextSize,
    required String mime,
    required String kind,
  }) async => const MediaUploadReservation(
    mediaId: '11111111-1111-4111-8111-111111111111',
    signedUploadUrl: 'https://uploads.example/put',
  );

  @override
  Future<void> uploadCiphertext(
    String signedUrl,
    bytes, {
    void Function(int sent, int total)? onProgress,
  }) async {}

  @override
  Future<void> completeUpload(String mediaId, String ciphertextSha256) async {}

  @override
  Future<MediaDownloadGrant> getDownloadGrant(String mediaId) async =>
      throw UnimplementedError();

  @override
  Future<Uint8List> downloadCiphertext(
    String signedUrl, {
    void Function(int received, int total)? onProgress,
  }) async => throw UnimplementedError();

  @override
  Future<void> acknowledgeDownload(String mediaId) async {}
}
