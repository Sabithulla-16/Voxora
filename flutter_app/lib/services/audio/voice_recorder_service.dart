import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';

import 'waveform_utils.dart';

const int maxVoiceDurationSeconds = 300;
const int minVoiceDurationMs = 1000;
const int voiceCountdownThresholdSeconds = 30;

enum VoiceRecorderState { idle, recording, paused }

enum MicrophonePermissionResult { granted, denied, permanentlyDenied, error }

enum VoiceRecordStartStatus {
  started,
  permissionDenied,
  permissionPermanentlyDenied,
  failed,
}

class VoiceRecordStartResult {
  const VoiceRecordStartResult._(this.status, [this.errorMessage]);

  const VoiceRecordStartResult.started()
    : this._(VoiceRecordStartStatus.started);

  const VoiceRecordStartResult.permissionDenied()
    : this._(VoiceRecordStartStatus.permissionDenied);

  const VoiceRecordStartResult.permissionPermanentlyDenied()
    : this._(VoiceRecordStartStatus.permissionPermanentlyDenied);

  const VoiceRecordStartResult.failed(String message)
    : this._(VoiceRecordStartStatus.failed, message);

  final VoiceRecordStartStatus status;
  final String? errorMessage;

  bool get isStarted => status == VoiceRecordStartStatus.started;
}

class VoiceRecordingResult {
  const VoiceRecordingResult({
    required this.filePath,
    required this.durationMs,
    required this.waveform,
    required this.sizeBytes,
  });

  final String filePath;
  final int durationMs;
  final List<double> waveform;
  final int sizeBytes;
}

class VoiceRecorderProgress {
  const VoiceRecorderProgress({
    this.state = VoiceRecorderState.idle,
    this.durationMs = 0,
    this.currentMetering = 15,
    this.isNearCap = false,
    this.remainingSeconds = maxVoiceDurationSeconds,
  });

  final VoiceRecorderState state;
  final int durationMs;
  final int currentMetering;
  final bool isNearCap;
  final int remainingSeconds;
}

abstract interface class AudioPermissionClient {
  Future<MicrophonePermissionResult> ensureMicrophonePermission();

  Future<bool> openSettings();
}

class PermissionHandlerAudioPermissionClient implements AudioPermissionClient {
  const PermissionHandlerAudioPermissionClient();

  @override
  Future<MicrophonePermissionResult> ensureMicrophonePermission() async {
    try {
      final current = await Permission.microphone.status;
      if (current.isGranted) {
        return MicrophonePermissionResult.granted;
      }
      if (current.isPermanentlyDenied || current.isRestricted) {
        return MicrophonePermissionResult.permanentlyDenied;
      }
      final requested = await Permission.microphone.request();
      if (requested.isGranted) {
        return MicrophonePermissionResult.granted;
      }
      if (requested.isPermanentlyDenied || requested.isRestricted) {
        return MicrophonePermissionResult.permanentlyDenied;
      }
      return MicrophonePermissionResult.denied;
    } catch (_) {
      return MicrophonePermissionResult.error;
    }
  }

  @override
  Future<bool> openSettings() => openAppSettings();
}

abstract interface class AudioRecorderBackend {
  Future<void> start(String outputPath);

  Future<void> pause();

  Future<void> resume();

  Future<String?> stop();

  Future<void> cancel();

  Future<double?> getAmplitudeDb();

  Future<void> dispose();
}

class RecordAudioRecorderBackend implements AudioRecorderBackend {
  RecordAudioRecorderBackend({AudioRecorder? recorder})
    : _recorder = recorder ?? AudioRecorder();

  final AudioRecorder _recorder;

  @override
  Future<void> start(String outputPath) {
    return _recorder.start(
      const RecordConfig(
        encoder: AudioEncoder.aacLc,
        bitRate: 32000,
        sampleRate: 44100,
        numChannels: 1,
      ),
      path: outputPath,
    );
  }

  @override
  Future<void> pause() => _recorder.pause();

  @override
  Future<void> resume() => _recorder.resume();

  @override
  Future<String?> stop() => _recorder.stop();

  @override
  Future<void> cancel() => _recorder.cancel();

  @override
  Future<double?> getAmplitudeDb() async {
    final amplitude = await _recorder.getAmplitude();
    return amplitude.current;
  }

  @override
  Future<void> dispose() => _recorder.dispose();
}

class VoiceRecorderService extends ChangeNotifier {
  VoiceRecorderService({
    AudioPermissionClient? permissionClient,
    AudioRecorderBackend? backend,
    Future<Directory> Function()? tempDirectoryProvider,
    DateTime Function()? now,
  }) : _permissionClient =
           permissionClient ?? const PermissionHandlerAudioPermissionClient(),
       _backend = backend ?? RecordAudioRecorderBackend(),
       _tempDirectoryProvider = tempDirectoryProvider ?? getTemporaryDirectory,
       _now = now ?? DateTime.now;

  final AudioPermissionClient _permissionClient;
  final AudioRecorderBackend _backend;
  final Future<Directory> Function() _tempDirectoryProvider;
  final DateTime Function() _now;

  VoiceRecorderState _state = VoiceRecorderState.idle;
  DateTime? _startTime;
  int _pausedDurationMs = 0;
  DateTime? _lastPauseStart;
  final List<int> _meteringSamples = [];
  Timer? _pollTimer;
  String? _activeFilePath;
  int _lastMetering = 15;
  VoidCallback? onHardCapReached;
  bool _disposed = false;

  VoiceRecorderProgress get progress {
    final durationMs = _calculateDurationMs();
    final remainingSeconds = _remainingSeconds(durationMs);
    return VoiceRecorderProgress(
      state: _state,
      durationMs: durationMs,
      currentMetering: _state == VoiceRecorderState.paused ? 15 : _lastMetering,
      isNearCap:
          _state != VoiceRecorderState.idle &&
          remainingSeconds <= voiceCountdownThresholdSeconds,
      remainingSeconds: remainingSeconds,
    );
  }

  Future<bool> openAppSettings() => _permissionClient.openSettings();

  Future<VoiceRecordStartResult> startRecording() async {
    final permission = await _permissionClient.ensureMicrophonePermission();
    switch (permission) {
      case MicrophonePermissionResult.granted:
        break;
      case MicrophonePermissionResult.denied:
        return const VoiceRecordStartResult.permissionDenied();
      case MicrophonePermissionResult.permanentlyDenied:
        return const VoiceRecordStartResult.permissionPermanentlyDenied();
      case MicrophonePermissionResult.error:
        return const VoiceRecordStartResult.failed(
          'Could not check microphone permission.',
        );
    }

    await cancelRecording();

    try {
      final dir = await _tempDirectoryProvider();
      await dir.create(recursive: true);
      final outputPath =
          '${dir.path}${Platform.pathSeparator}'
          'VOICE_${_now().millisecondsSinceEpoch}.m4a';
      await _backend.start(outputPath);

      _activeFilePath = outputPath;
      _state = VoiceRecorderState.recording;
      _startTime = _now();
      _pausedDurationMs = 0;
      _lastPauseStart = null;
      _meteringSamples.clear();
      _lastMetering = 15;
      _startPolling();
      _notify();
      return const VoiceRecordStartResult.started();
    } catch (error) {
      await _resetAfterFailure();
      return VoiceRecordStartResult.failed(
        'Could not start voice recording: $error',
      );
    }
  }

  Future<void> pauseRecording() async {
    if (_state != VoiceRecorderState.recording) return;
    try {
      await _backend.pause();
    } catch (_) {
      // Preserve local pause state even if platform recorder ignores pause.
    }
    _lastPauseStart = _now();
    _state = VoiceRecorderState.paused;
    _notify();
  }

  Future<void> resumeRecording() async {
    if (_state != VoiceRecorderState.paused) return;
    final pauseStart = _lastPauseStart;
    if (pauseStart != null) {
      _pausedDurationMs += _now().difference(pauseStart).inMilliseconds;
      _lastPauseStart = null;
    }
    try {
      await _backend.resume();
    } catch (_) {
      // Preserve state transition; stop/cancel will handle cleanup.
    }
    _state = VoiceRecorderState.recording;
    _notify();
  }

  Future<void> handleAppBackgrounded() async {
    if (_state == VoiceRecorderState.recording) {
      await pauseRecording();
    }
  }

  Future<VoiceRecordingResult?> stopAndFinalize() async {
    if (_state == VoiceRecorderState.idle) {
      _cleanupState();
      return null;
    }

    final totalDurationMs = _calculateDurationMs();
    final samplesSnapshot = List<int>.from(_meteringSamples);
    final fallbackPath = _activeFilePath;
    _stopPolling();

    String? stoppedPath;
    try {
      stoppedPath = await _backend.stop();
    } catch (_) {
      stoppedPath = null;
    }

    final resolvedPath = stoppedPath ?? fallbackPath;
    _cleanupState();

    if (totalDurationMs < minVoiceDurationMs || resolvedPath == null) {
      await _deleteFileQuietly(resolvedPath);
      return null;
    }

    try {
      final file = File(resolvedPath);
      if (!await file.exists()) {
        return null;
      }
      final sizeBytes = await file.length();
      if (sizeBytes <= 0) {
        await _deleteFileQuietly(resolvedPath);
        return null;
      }
      final waveform = resampleWaveform(samplesSnapshot);
      return VoiceRecordingResult(
        filePath: resolvedPath,
        durationMs: totalDurationMs,
        waveform: waveform,
        sizeBytes: sizeBytes,
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> cancelRecording() async {
    if (_state == VoiceRecorderState.idle && _activeFilePath == null) {
      return;
    }
    final pathToDelete = _activeFilePath;
    _stopPolling();
    try {
      await _backend.cancel();
    } catch (_) {}
    _cleanupState();
    await _deleteFileQuietly(pathToDelete);
  }

  int _calculateDurationMs() {
    final start = _startTime;
    if (start == null || _state == VoiceRecorderState.idle) {
      return 0;
    }
    final effectiveNow =
        _state == VoiceRecorderState.paused && _lastPauseStart != null
        ? _lastPauseStart!
        : _now();
    final elapsed =
        effectiveNow.difference(start).inMilliseconds - _pausedDurationMs;
    return elapsed < 0 ? 0 : elapsed;
  }

  int _remainingSeconds(int durationMs) {
    final remaining = maxVoiceDurationSeconds - (durationMs / 1000);
    return remaining <= 0 ? 0 : remaining.ceil();
  }

  void _startPolling() {
    _stopPolling();
    _pollTimer = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (_state != VoiceRecorderState.recording || _disposed) return;
      final durationMs = _calculateDurationMs();
      if (durationMs >= maxVoiceDurationSeconds * 1000) {
        _stopPolling();
        onHardCapReached?.call();
        return;
      }
      _sampleAmplitude();
      _notify();
    });
  }

  Future<void> _sampleAmplitude() async {
    try {
      final db = await _backend.getAmplitudeDb();
      if (_state != VoiceRecorderState.recording || _disposed) return;
      final normalized = normalizeMetering(db);
      _lastMetering = normalized;
      _meteringSamples.add(normalized);
    } catch (_) {}
  }

  void _stopPolling() {
    _pollTimer?.cancel();
    _pollTimer = null;
  }

  Future<void> _resetAfterFailure() async {
    final pathToDelete = _activeFilePath;
    _stopPolling();
    try {
      await _backend.cancel();
    } catch (_) {}
    _cleanupState();
    await _deleteFileQuietly(pathToDelete);
  }

  void _cleanupState() {
    _stopPolling();
    _state = VoiceRecorderState.idle;
    _startTime = null;
    _pausedDurationMs = 0;
    _lastPauseStart = null;
    _meteringSamples.clear();
    _activeFilePath = null;
    _lastMetering = 15;
    _notify();
  }

  Future<void> _deleteFileQuietly(String? path) async {
    if (path == null || path.isEmpty) return;
    try {
      final file = File(path);
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {}
  }

  void _notify() {
    if (!_disposed) {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _stopPolling();
    unawaited(_backend.cancel().catchError((_) {}));
    unawaited(_backend.dispose().catchError((_) {}));
    super.dispose();
  }
}
