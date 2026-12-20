import 'dart:async';
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/audio/voice_player_service.dart';
import 'package:voxora/services/audio/voice_recorder_service.dart';
import 'package:voxora/services/audio/waveform_utils.dart';

void main() {
  group('waveform utils', () {
    test('normalizes decibels and resamples to 48 bars', () {
      expect(normalizeMetering(null), 15);
      expect(normalizeMetering(double.nan), 15);
      expect(normalizeMetering(-120), 12);
      expect(normalizeMetering(0), 255);

      final baseline = resampleWaveform(const []);
      expect(baseline, hasLength(waveformBarsCount));
      expect(baseline.every((bar) => bar >= 10 && bar <= 255), isTrue);

      final resampled = resampleWaveform([20, 120, 240]);
      expect(resampled, hasLength(waveformBarsCount));
      expect(resampled.first, 20);
      expect(resampled.last, 240);
    });

    test('formats durations as m:ss', () {
      expect(formatAudioDurationMs(0), '0:00');
      expect(formatAudioDurationMs(9500), '0:09');
      expect(formatAudioDurationMs(65000), '1:05');
      expect(formatAudioDurationMs(300000), '5:00');
    });
  });

  group('VoiceRecorderService', () {
    test(
      'handles denied and permanently denied microphone permissions',
      () async {
        final permissionClient = _FakePermissionClient(
          MicrophonePermissionResult.denied,
        );
        final backend = _FakeRecorderBackend();
        final service = VoiceRecorderService(
          permissionClient: permissionClient,
          backend: backend,
        );

        final denied = await service.startRecording();
        expect(denied.status, VoiceRecordStartStatus.permissionDenied);
        expect(service.progress.state, VoiceRecorderState.idle);
        expect(backend.startedPaths, isEmpty);

        permissionClient.nextResult =
            MicrophonePermissionResult.permanentlyDenied;
        final permanent = await service.startRecording();
        expect(
          permanent.status,
          VoiceRecordStartStatus.permissionPermanentlyDenied,
        );
        expect(await service.openAppSettings(), isTrue);
        expect(permissionClient.openedSettings, isTrue);

        service.dispose();
      },
    );

    test('cleans up when recorder backend fails to start', () async {
      final tempDir = await Directory.systemTemp.createTemp('voxora-rec-fail-');
      final backend = _FakeRecorderBackend()..throwOnStart = true;
      final service = VoiceRecorderService(
        permissionClient: _FakePermissionClient(
          MicrophonePermissionResult.granted,
        ),
        backend: backend,
        tempDirectoryProvider: () async => tempDir,
      );

      try {
        final result = await service.startRecording();
        expect(result.status, VoiceRecordStartStatus.failed);
        expect(result.errorMessage, contains('Could not start'));
        expect(service.progress.state, VoiceRecorderState.idle);
      } finally {
        service.dispose();
        await tempDir.delete(recursive: true);
      }
    });

    test('discards recordings shorter than 1 second', () async {
      final tempDir = await Directory.systemTemp.createTemp(
        'voxora-rec-short-',
      );
      var clock = DateTime.utc(2026, 12, 19, 10, 0, 0);
      final backend = _FakeRecorderBackend(writeBytesOnStart: true);
      final service = VoiceRecorderService(
        permissionClient: _FakePermissionClient(
          MicrophonePermissionResult.granted,
        ),
        backend: backend,
        tempDirectoryProvider: () async => tempDir,
        now: () => clock,
      );

      try {
        final started = await service.startRecording();
        expect(started.isStarted, isTrue);
        final path = backend.startedPaths.single;
        expect(await File(path).exists(), isTrue);

        clock = clock.add(const Duration(milliseconds: 600));
        final finalized = await service.stopAndFinalize();
        expect(finalized, isNull);
        expect(await File(path).exists(), isFalse);
      } finally {
        service.dispose();
        await tempDir.delete(recursive: true);
      }
    });

    test('tracks pause/resume duration and returns 48-bar waveform', () async {
      final tempDir = await Directory.systemTemp.createTemp('voxora-rec-ok-');
      var clock = DateTime.utc(2026, 12, 19, 10, 0, 0);
      final backend = _FakeRecorderBackend(writeBytesOnStart: true);
      final service = VoiceRecorderService(
        permissionClient: _FakePermissionClient(
          MicrophonePermissionResult.granted,
        ),
        backend: backend,
        tempDirectoryProvider: () async => tempDir,
        now: () => clock,
      );

      try {
        final started = await service.startRecording();
        expect(started.isStarted, isTrue);

        clock = clock.add(const Duration(milliseconds: 1200));
        await service.handleAppBackgrounded();
        expect(service.progress.state, VoiceRecorderState.paused);

        clock = clock.add(const Duration(seconds: 5));
        await service.resumeRecording();
        expect(service.progress.state, VoiceRecorderState.recording);

        clock = clock.add(const Duration(milliseconds: 800));
        final finalized = await service.stopAndFinalize();
        expect(finalized, isNotNull);
        expect(finalized!.durationMs, 2000);
        expect(finalized.waveform, hasLength(waveformBarsCount));
        expect(finalized.sizeBytes, greaterThan(0));
      } finally {
        service.dispose();
        await tempDir.delete(recursive: true);
      }
    });
  });

  group('VoicePlayerService', () {
    test(
      'plays, marks listened, pauses, seeks, cycles speed, and handles errors',
      () async {
        final database = VoxoraDatabase(NativeDatabase.memory());
        await database.customSelect('SELECT id FROM migrations').get();
        final attachments = SqliteAttachmentsRepository(() => database);
        final tempDir = await Directory.systemTemp.createTemp('voxora-play-');
        final audioFile = File(
          '${tempDir.path}${Platform.pathSeparator}v1.m4a',
        );
        await audioFile.writeAsBytes([1, 2, 3, 4]);

        final attachment = LocalAttachment(
          id: 'att-voice-1',
          messageId: 'msg-voice-1',
          conversationId: 'conv_1234567890',
          kind: 'voice',
          mime: 'audio/m4a',
          fileName: 'VOICE_1.m4a',
          sizeBytes: 4,
          durationMs: 10000,
          localPath: audioFile.path,
          status: 'downloaded',
          createdAt: DateTime.now().toUtc().toIso8601String(),
        );
        await attachments.saveAttachment(attachment);

        final backend = _FakePlayerBackend();
        final player = VoicePlayerService(
          backend: backend,
          attachmentsRepository: attachments,
        );

        try {
          await player.togglePlay(attachment);
          expect(player.state.currentAttachmentId, 'att-voice-1');
          expect(player.state.isPlaying, isTrue);
          final saved = await attachments.getAttachmentById('att-voice-1');
          expect(saved?.isListened, isTrue);

          expect(await player.cycleSpeed(), PlaybackSpeed.x15);
          expect(backend.lastSpeed, 1.5);
          expect(await player.cycleSpeed(), PlaybackSpeed.x2);
          expect(await player.cycleSpeed(), PlaybackSpeed.x1);

          await player.seekToRatio(0.5);
          expect(backend.lastSeekPosition, const Duration(milliseconds: 5000));

          await player.handleAppBackgrounded();
          expect(player.state.isPlaying, isFalse);
          expect(player.state.isPaused, isTrue);

          backend.stateController.add(
            const AudioPlayerBackendState(playing: false, completed: true),
          );
          await Future<void>.delayed(Duration.zero);
          expect(player.state.isPlaying, isFalse);
          expect(player.state.position, Duration.zero);

          await player.play(
            attachment.copyWith(localPath: '${tempDir.path}/missing.m4a'),
          );
          expect(player.state.errorMessage, contains('unavailable'));

          backend.throwOnPlay = true;
          await player.play(attachment);
          expect(player.state.errorMessage, contains('Could not play'));
          expect(player.state.currentAttachmentId, isNull);
        } finally {
          player.dispose();
          await database.close();
          await tempDir.delete(recursive: true);
        }
      },
    );
  });
}

class _FakePermissionClient implements AudioPermissionClient {
  _FakePermissionClient(this.nextResult);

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

class _FakeRecorderBackend implements AudioRecorderBackend {
  _FakeRecorderBackend({this.writeBytesOnStart = false});

  final bool writeBytesOnStart;
  bool throwOnStart = false;
  final List<String> startedPaths = [];
  String? _currentPath;

  @override
  Future<void> start(String outputPath) async {
    if (throwOnStart) {
      throw StateError('mic busy');
    }
    _currentPath = outputPath;
    startedPaths.add(outputPath);
    if (writeBytesOnStart) {
      await File(outputPath).writeAsBytes([1, 2, 3, 4, 5]);
    }
  }

  @override
  Future<void> pause() async {}

  @override
  Future<void> resume() async {}

  @override
  Future<String?> stop() async => _currentPath;

  @override
  Future<void> cancel() async {
    _currentPath = null;
  }

  @override
  Future<double?> getAmplitudeDb() async => -20;

  @override
  Future<void> dispose() async {}
}

class _FakePlayerBackend implements AudioPlayerBackend {
  final positionController = StreamController<Duration>.broadcast();
  final durationController = StreamController<Duration?>.broadcast();
  final stateController = StreamController<AudioPlayerBackendState>.broadcast();

  double? lastSpeed;
  Duration? lastSeekPosition;
  bool throwOnPlay = false;

  @override
  Stream<Duration> get positionStream => positionController.stream;

  @override
  Stream<Duration?> get durationStream => durationController.stream;

  @override
  Stream<AudioPlayerBackendState> get stateStream => stateController.stream;

  @override
  Future<Duration?> setFilePath(String path) async =>
      const Duration(milliseconds: 10000);

  @override
  Future<void> setSpeed(double speed) async {
    lastSpeed = speed;
  }

  @override
  Future<void> play() async {
    if (throwOnPlay) {
      throw StateError('codec error');
    }
    stateController.add(
      const AudioPlayerBackendState(playing: true, completed: false),
    );
  }

  @override
  Future<void> pause() async {
    stateController.add(
      const AudioPlayerBackendState(playing: false, completed: false),
    );
  }

  @override
  Future<void> stop() async {
    stateController.add(
      const AudioPlayerBackendState(playing: false, completed: false),
    );
  }

  @override
  Future<void> seek(Duration position) async {
    lastSeekPosition = position;
    positionController.add(position);
  }

  @override
  Future<void> dispose() async {
    await positionController.close();
    await durationController.close();
    await stateController.close();
  }
}
