import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../features/calls/active_call_screen.dart';
import 'call_signaling_client.dart';

/// Manages live WebRTC audio & video calls over [CallSignalingClient].
class WebRtcCallController extends ChangeNotifier {
  WebRtcCallController({
    required CallSignalingClient signaling,
    List<Map<String, Object?>>? defaultIceServers,
  }) : _signaling = signaling,
       _defaultIceServers =
           defaultIceServers ??
           const [
             {
               'urls': [
                 'stun:stun.l.google.com:19302',
                 'stun:stun1.l.google.com:19302',
               ],
             },
           ] {
    _signaling.setHandler(
      CallSignalingHandler(
        onIncoming: _handleIncoming,
        onRinging: _handleRinging,
        onAccepted: _handleAccepted,
        onDeclined: _handleRemoteEnded,
        onCancelled: _handleRemoteEnded,
        onEnded: _handleRemoteEnded,
        onFailed: _handleRemoteFailed,
        onSignal: _handleSignal,
      ),
    );
  }

  final CallSignalingClient _signaling;
  final List<Map<String, Object?>> _defaultIceServers;

  final RTCVideoRenderer localRenderer = RTCVideoRenderer();
  final RTCVideoRenderer remoteRenderer = RTCVideoRenderer();

  RTCPeerConnection? _peerConnection;
  MediaStream? _localStream;
  MediaStream? _remoteStream;
  Timer? _durationTimer;

  bool _renderersInitialized = false;
  bool _remoteDescriptionSet = false;
  bool _isCaller = false;
  final List<RTCIceCandidate> _pendingCandidates = [];

  String? _callId;
  String _remoteNumber = '';
  String _kind = 'voice';
  CallUiStatus _status = CallUiStatus.ended;
  bool _isMuted = false;
  bool _isCameraOff = false;
  bool _isSpeakerOn = false;
  int _durationSeconds = 0;
  String? _statusNote;

  /// Fired when an incoming call invite arrives while idle.
  void Function(CallIncomingEvent event)? onIncomingCall;

  String? get callId => _callId;
  String get remoteNumber => _remoteNumber;
  String get kind => _kind;
  bool get isVideo => _kind == 'video';
  CallUiStatus get status => _status;
  bool get isMuted => _isMuted;
  bool get isCameraOff => _isCameraOff;
  bool get isSpeakerOn => _isSpeakerOn;
  int get durationSeconds => _durationSeconds;
  String? get statusNote => _statusNote;
  bool get hasLocalVideo =>
      _renderersInitialized &&
      _localStream != null &&
      _localStream!.getVideoTracks().isNotEmpty &&
      !_isCameraOff;
  bool get hasRemoteVideo =>
      _renderersInitialized &&
      _remoteStream != null &&
      _remoteStream!.getVideoTracks().isNotEmpty;

  Future<void> _ensureRenderers() async {
    if (_renderersInitialized) return;
    await localRenderer.initialize();
    await remoteRenderer.initialize();
    _renderersInitialized = true;
  }

  Future<bool> _requestMediaPermissions({required bool video}) async {
    final mic = await Permission.microphone.request();
    if (!mic.isGranted) {
      _statusNote = 'Microphone permission is required for calls.';
      notifyListeners();
      return false;
    }
    if (video) {
      final cam = await Permission.camera.request();
      if (!cam.isGranted) {
        _statusNote = 'Camera permission is required for video calls.';
        notifyListeners();
        return false;
      }
    }
    return true;
  }

  Future<void> startOutgoingCall({
    required String callId,
    required String remoteNumber,
    required String kind,
  }) async {
    await _resetMediaState();
    _callId = callId;
    _remoteNumber = remoteNumber;
    _kind = kind;
    _isCaller = true;
    _isSpeakerOn = kind == 'video';
    _isCameraOff = false;
    _isMuted = false;
    _status = CallUiStatus.calling;
    _statusNote = null;
    _durationSeconds = 0;
    notifyListeners();

    final ok = await _requestMediaPermissions(video: kind == 'video');
    if (!ok) {
      _signaling.sendCancel(callId);
      _status = CallUiStatus.ended;
      notifyListeners();
      return;
    }

    _signaling.sendInvite(callId: callId, to: remoteNumber, kind: kind);
    await _preparePeerConnection(video: kind == 'video');
    await Helper.setSpeakerphoneOn(_isSpeakerOn);
  }

  Future<void> acceptIncomingCall() async {
    final activeId = _callId;
    if (activeId == null) return;

    _isCaller = false;
    _isSpeakerOn = isVideo;
    _status = CallUiStatus.connecting;
    _statusNote = null;
    notifyListeners();

    final ok = await _requestMediaPermissions(video: isVideo);
    if (!ok) {
      declineIncomingCall();
      return;
    }

    await _preparePeerConnection(video: isVideo);
    await Helper.setSpeakerphoneOn(_isSpeakerOn);
    _signaling.sendAccept(activeId);

    for (final buffered in _signaling.drainBufferedSignals(activeId)) {
      _handleSignal(buffered);
    }
  }

  void declineIncomingCall() {
    final activeId = _callId;
    if (activeId != null) {
      _signaling.sendDecline(activeId);
    }
    unawaited(endCall(sendSignal: false));
  }

  Future<void> endCall({bool sendSignal = true}) async {
    final activeId = _callId;
    if (sendSignal && activeId != null) {
      if (_status == CallUiStatus.calling || _status == CallUiStatus.ringing) {
        _signaling.sendCancel(activeId);
      } else {
        _signaling.sendEnd(activeId);
      }
    }
    _status = CallUiStatus.ended;
    _callId = null;
    await _resetMediaState();
    notifyListeners();
  }

  void toggleMute() {
    _isMuted = !_isMuted;
    final tracks = _localStream?.getAudioTracks() ?? const [];
    for (final track in tracks) {
      track.enabled = !_isMuted;
    }
    notifyListeners();
  }

  Future<void> toggleSpeaker() async {
    _isSpeakerOn = !_isSpeakerOn;
    await Helper.setSpeakerphoneOn(_isSpeakerOn);
    notifyListeners();
  }

  void toggleCamera() {
    _isCameraOff = !_isCameraOff;
    final tracks = _localStream?.getVideoTracks() ?? const [];
    for (final track in tracks) {
      track.enabled = !_isCameraOff;
    }
    notifyListeners();
  }

  Future<void> switchCamera() async {
    final tracks = _localStream?.getVideoTracks() ?? const [];
    if (tracks.isEmpty) return;
    await Helper.switchCamera(tracks.first);
    notifyListeners();
  }

  Future<void> _preparePeerConnection({required bool video}) async {
    await _ensureRenderers();

    final pc = await createPeerConnection({
      'iceServers': _defaultIceServers,
      'sdpSemantics': 'unified-plan',
    });
    _peerConnection = pc;
    _remoteDescriptionSet = false;
    _pendingCandidates.clear();

    final localStream = await navigator.mediaDevices.getUserMedia({
      'audio': true,
      'video': video
          ? {
              'facingMode': 'user',
              'width': {'ideal': 640},
              'height': {'ideal': 480},
            }
          : false,
    });
    _localStream = localStream;
    localRenderer.srcObject = localStream;

    for (final track in localStream.getTracks()) {
      await pc.addTrack(track, localStream);
    }

    pc.onIceCandidate = (RTCIceCandidate candidate) {
      final activeId = _callId;
      if (activeId == null || candidate.candidate == null) return;
      _signaling.sendSignal(
        callId: activeId,
        signalType: 'candidate',
        payload: {
          'candidate': candidate.candidate,
          'sdpMid': candidate.sdpMid,
          'sdpMLineIndex': candidate.sdpMLineIndex,
        },
      );
    };

    pc.onTrack = (RTCTrackEvent event) {
      if (event.streams.isNotEmpty) {
        _remoteStream = event.streams.first;
        remoteRenderer.srcObject = _remoteStream;
        notifyListeners();
      }
    };

    pc.onConnectionState = (RTCPeerConnectionState state) {
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        _status = CallUiStatus.connected;
        _statusNote = null;
        _startTimer();
        notifyListeners();
      } else if (state ==
              RTCPeerConnectionState.RTCPeerConnectionStateFailed ||
          state == RTCPeerConnectionState.RTCPeerConnectionStateDisconnected) {
        _statusNote = 'Connection unstable…';
        notifyListeners();
      }
    };

    notifyListeners();
  }

  void _handleIncoming(CallIncomingEvent event) {
    if (_callId != null && _status != CallUiStatus.ended) {
      _signaling.sendDecline(event.callId);
      return;
    }
    _callId = event.callId;
    _remoteNumber = event.from;
    _kind = event.kind;
    _isCaller = false;
    _status = CallUiStatus.ringing;
    _statusNote = null;
    _durationSeconds = 0;
    notifyListeners();
    onIncomingCall?.call(event);
  }

  void _handleRinging(String callId) {
    if (_callId != callId) return;
    _status = CallUiStatus.ringing;
    notifyListeners();
  }

  void _handleAccepted(String callId) {
    if (_callId != callId) return;
    _status = CallUiStatus.connecting;
    notifyListeners();
    if (_isCaller) {
      unawaited(_createAndSendOffer(callId));
    }
  }

  Future<void> _createAndSendOffer(String callId) async {
    final pc = _peerConnection;
    if (pc == null) return;
    final offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    _signaling.sendSignal(
      callId: callId,
      signalType: 'offer',
      payload: {'type': offer.type, 'sdp': offer.sdp},
    );
  }

  void _handleSignal(CallSignalEvent event) {
    if (_callId != event.callId) return;
    unawaited(_processSignal(event));
  }

  Future<void> _processSignal(CallSignalEvent event) async {
    final pc = _peerConnection;
    final payload = event.payload;
    if (pc == null || payload is! Map) return;

    if (event.signalType == 'offer') {
      final sdp = payload['sdp'];
      if (sdp is! String) return;
      await pc.setRemoteDescription(RTCSessionDescription(sdp, 'offer'));
      _remoteDescriptionSet = true;
      await _flushPendingCandidates();

      final answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      _signaling.sendSignal(
        callId: event.callId,
        signalType: 'answer',
        payload: {'type': answer.type, 'sdp': answer.sdp},
      );
    } else if (event.signalType == 'answer') {
      final sdp = payload['sdp'];
      if (sdp is! String) return;
      await pc.setRemoteDescription(RTCSessionDescription(sdp, 'answer'));
      _remoteDescriptionSet = true;
      await _flushPendingCandidates();
    } else if (event.signalType == 'candidate') {
      final candidateStr = payload['candidate'];
      if (candidateStr is! String || candidateStr.isEmpty) return;
      final candidate = RTCIceCandidate(
        candidateStr,
        payload['sdpMid'] as String?,
        payload['sdpMLineIndex'] is int ? payload['sdpMLineIndex'] as int : null,
      );
      if (_remoteDescriptionSet) {
        await pc.addCandidate(candidate);
      } else {
        _pendingCandidates.add(candidate);
      }
    }
  }

  Future<void> _flushPendingCandidates() async {
    final pc = _peerConnection;
    if (pc == null) return;
    for (final c in _pendingCandidates) {
      await pc.addCandidate(c);
    }
    _pendingCandidates.clear();
  }

  void _handleRemoteEnded(String callId, String? reason) {
    if (_callId != callId) return;
    _statusNote = reason;
    unawaited(endCall(sendSignal: false));
  }

  void _handleRemoteFailed(String callId, String? reason) {
    if (_callId != callId) return;
    _statusNote = reason ?? 'Call failed';
    unawaited(endCall(sendSignal: false));
  }

  void _startTimer() {
    _durationTimer?.cancel();
    _durationTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      _durationSeconds += 1;
      notifyListeners();
    });
  }

  Future<void> _resetMediaState() async {
    _durationTimer?.cancel();
    _durationTimer = null;
    _remoteDescriptionSet = false;
    _pendingCandidates.clear();

    try {
      for (final track in _localStream?.getTracks() ?? const []) {
        await track.stop();
      }
      await _localStream?.dispose();
    } catch (_) {}
    _localStream = null;
    _remoteStream = null;

    if (_renderersInitialized) {
      localRenderer.srcObject = null;
      remoteRenderer.srcObject = null;
    }

    try {
      await _peerConnection?.close();
    } catch (_) {}
    _peerConnection = null;
  }

  @override
  void dispose() {
    unawaited(_resetMediaState());
    if (_renderersInitialized) {
      localRenderer.dispose();
      remoteRenderer.dispose();
    }
    _signaling.dispose();
    super.dispose();
  }
}
