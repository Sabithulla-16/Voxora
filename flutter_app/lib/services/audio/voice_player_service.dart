import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';

import '../../features/chats/attachments_repository.dart';

enum PlaybackSpeed {
  x1(1.0, '1x'),
  x15(1.5, '1.5x'),
  x2(2.0, '2x');

  const PlaybackSpeed(this.value, this.label);

  final double value;
  final String label;

  PlaybackSpeed get next => switch (this) {
    PlaybackSpeed.x1 => PlaybackSpeed.x15,
    PlaybackSpeed.x15 => PlaybackSpeed.x2,
    PlaybackSpeed.x2 => PlaybackSpeed.x1,
  };
}

class VoicePlayerState {
  const VoicePlayerState({
    this.currentAttachmentId,
    this.isPlaying = false,
    this.isPaused = false,
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.speed = PlaybackSpeed.x1,
    this.errorMessage,
  });

  final String? currentAttachmentId;
  final bool isPlaying;
  final bool isPaused;
  final Duration position;
  final Duration duration;
  final PlaybackSpeed speed;
  final String? errorMessage;

  double get progress {
    final totalMs = duration.inMilliseconds;
    if (totalMs <= 0) return 0;
    return (position.inMilliseconds / totalMs).clamp(0.0, 1.0);
  }
}

class AudioPlayerBackendState {
  const AudioPlayerBackendState({
    required this.playing,
    required this.completed,
  });

  final bool playing;
  final bool completed;
}

abstract interface class AudioPlayerBackend {
  Stream<Duration> get positionStream;

  Stream<Duration?> get durationStream;

  Stream<AudioPlayerBackendState> get stateStream;

  Future<Duration?> setFilePath(String path);

  Future<void> setSpeed(double speed);

  Future<void> play();

  Future<void> pause();

  Future<void> stop();

  Future<void> seek(Duration position);

  Future<void> dispose();
}

class JustAudioPlayerBackend implements AudioPlayerBackend {
  JustAudioPlayerBackend({AudioPlayer? player})
    : _player = player ?? AudioPlayer();

  final AudioPlayer _player;

  @override
  Stream<Duration> get positionStream => _player.positionStream;

  @override
  Stream<Duration?> get durationStream => _player.durationStream;

  @override
  Stream<AudioPlayerBackendState> get stateStream =>
      _player.playerStateStream.map(
        (state) => AudioPlayerBackendState(
          playing: state.playing,
          completed: state.processingState == ProcessingState.completed,
        ),
      );

  @override
  Future<Duration?> setFilePath(String path) => _player.setFilePath(path);

  @override
  Future<void> setSpeed(double speed) => _player.setSpeed(speed);

  @override
  Future<void> play() => _player.play();

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> stop() => _player.stop();

  @override
  Future<void> seek(Duration position) => _player.seek(position);

  @override
  Future<void> dispose() => _player.dispose();
}

class VoicePlayerService extends ChangeNotifier {
  VoicePlayerService({
    AudioPlayerBackend? backend,
    AttachmentsRepository? attachmentsRepository,
  }) : _backend = backend ?? JustAudioPlayerBackend(),
       _attachments = attachmentsRepository {
    _positionSubscription = _backend.positionStream.listen((position) {
      _position = position;
      _notify();
    });
    _durationSubscription = _backend.durationStream.listen((duration) {
      if (duration != null) {
        _duration = duration;
        _notify();
      }
    });
    _stateSubscription = _backend.stateStream.listen((backendState) {
      if (backendState.completed) {
        unawaited(_handleCompleted());
      } else {
        _isPlaying = backendState.playing;
        if (backendState.playing) {
          _isPaused = false;
        }
        _notify();
      }
    });
  }

  final AudioPlayerBackend _backend;
  final AttachmentsRepository? _attachments;

  StreamSubscription<Duration>? _positionSubscription;
  StreamSubscription<Duration?>? _durationSubscription;
  StreamSubscription<AudioPlayerBackendState>? _stateSubscription;

  String? _currentAttachmentId;
  bool _isPlaying = false;
  bool _isPaused = false;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  PlaybackSpeed _speed = PlaybackSpeed.x1;
  String? _errorMessage;
  bool _disposed = false;

  VoicePlayerState get state => VoicePlayerState(
    currentAttachmentId: _currentAttachmentId,
    isPlaying: _isPlaying,
    isPaused: _isPaused,
    position: _position,
    duration: _duration,
    speed: _speed,
    errorMessage: _errorMessage,
  );

  Future<void> togglePlay(LocalAttachment attachment) async {
    if (_currentAttachmentId == attachment.id) {
      if (_isPlaying) {
        await pause();
      } else {
        await resume();
      }
      return;
    }
    await play(attachment);
  }

  Future<void> play(LocalAttachment attachment) async {
    final path = attachment.localPath;
    if (path == null || path.isEmpty || !await File(path).exists()) {
      _errorMessage = 'Voice message file is unavailable.';
      _notify();
      return;
    }

    await stop();
    _errorMessage = null;
    _currentAttachmentId = attachment.id;
    _position = Duration.zero;
    _duration = attachment.durationMs != null
        ? Duration(milliseconds: attachment.durationMs!)
        : Duration.zero;
    _notify();

    try {
      final loadedDuration = await _backend.setFilePath(path);
      if (_disposed || _currentAttachmentId != attachment.id) return;
      if (loadedDuration != null) {
        _duration = loadedDuration;
      }
      await _backend.setSpeed(_speed.value);
      _isPlaying = true;
      _isPaused = false;
      _notify();

      if (!attachment.isListened) {
        unawaited(
          _attachments
              ?.saveAttachment(attachment.copyWith(isListened: true))
              .catchError((_) {}),
        );
      }

      await _backend.play();
    } catch (error) {
      await _resetOnError('Could not play voice message: $error');
    }
  }

  Future<void> pause() async {
    if (!_isPlaying) return;
    try {
      await _backend.pause();
      _isPlaying = false;
      _isPaused = true;
      _notify();
    } catch (error) {
      await _resetOnError('Could not pause voice message: $error');
    }
  }

  Future<void> resume() async {
    if (_currentAttachmentId == null) return;
    try {
      _isPlaying = true;
      _isPaused = false;
      _errorMessage = null;
      _notify();
      await _backend.play();
    } catch (error) {
      await _resetOnError('Could not resume voice message: $error');
    }
  }

  Future<void> seekToRatio(double ratio) async {
    if (_currentAttachmentId == null) return;
    final totalMs = _duration.inMilliseconds;
    if (totalMs <= 0) return;
    final clamped = ratio.clamp(0.0, 1.0);
    final target = Duration(milliseconds: (totalMs * clamped).round());
    try {
      await _backend.seek(target);
      _position = target;
      _notify();
    } catch (error) {
      await _resetOnError('Could not seek voice message: $error');
    }
  }

  Future<PlaybackSpeed> cycleSpeed() async {
    _speed = _speed.next;
    try {
      if (_currentAttachmentId != null) {
        await _backend.setSpeed(_speed.value);
      }
    } catch (_) {}
    _notify();
    return _speed;
  }

  Future<void> handleAppBackgrounded() async {
    if (_isPlaying) {
      await pause();
    }
  }

  Future<void> stop() async {
    if (_currentAttachmentId == null && !_isPlaying && !_isPaused) {
      return;
    }
    try {
      await _backend.stop();
    } catch (_) {}
    _currentAttachmentId = null;
    _isPlaying = false;
    _isPaused = false;
    _position = Duration.zero;
    _duration = Duration.zero;
    _notify();
  }

  Future<void> _handleCompleted() async {
    try {
      await _backend.pause();
      await _backend.seek(Duration.zero);
    } catch (_) {}
    _isPlaying = false;
    _isPaused = false;
    _position = Duration.zero;
    _notify();
  }

  Future<void> _resetOnError(String message) async {
    try {
      await _backend.stop();
    } catch (_) {}
    _currentAttachmentId = null;
    _isPlaying = false;
    _isPaused = false;
    _position = Duration.zero;
    _duration = Duration.zero;
    _errorMessage = message;
    _notify();
  }

  void _notify() {
    if (!_disposed) {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    unawaited(_positionSubscription?.cancel());
    unawaited(_durationSubscription?.cancel());
    unawaited(_stateSubscription?.cancel());
    unawaited(_backend.dispose().catchError((_) {}));
    super.dispose();
  }
}
