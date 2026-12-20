class CallSignalEvent {
  const CallSignalEvent({
    required this.callId,
    required this.from,
    required this.signalType,
    this.payload,
  });

  final String callId;
  final String from;
  final String signalType; // 'offer' | 'answer' | 'candidate'
  final Object? payload;
}

class CallIncomingEvent {
  const CallIncomingEvent({
    required this.callId,
    required this.from,
    required this.kind,
    required this.createdAt,
  });

  final String callId;
  final String from;
  final String kind; // 'voice' | 'video'
  final String createdAt;
}

class CallSignalingHandler {
  const CallSignalingHandler({
    this.onIncoming,
    this.onRinging,
    this.onAccepted,
    this.onDeclined,
    this.onCancelled,
    this.onEnded,
    this.onSignal,
    this.onFailed,
    this.onState,
  });

  final void Function(CallIncomingEvent event)? onIncoming;
  final void Function(String callId)? onRinging;
  final void Function(String callId)? onAccepted;
  final void Function(String callId, String? reason)? onDeclined;
  final void Function(String callId, String? reason)? onCancelled;
  final void Function(String callId, String? reason)? onEnded;
  final void Function(CallSignalEvent event)? onSignal;
  final void Function(String callId, String? reason)? onFailed;
  final void Function(String callId, String? from, Object? state)? onState;
}

/// Dart port of `src/services/calling/signalingClient.ts` preserving exact
/// `call.*` WebSocket event names and payload shapes.
class CallSignalingClient {
  CallSignalingClient({required bool Function(Map<String, Object?>) send})
    : _send = send;

  static const int maxBufferedSignalsPerCall = 30;

  final bool Function(Map<String, Object?> payload) _send;
  final Map<String, List<CallSignalEvent>> _signalBuffer = {};
  CallSignalingHandler? _handler;

  void setHandler(CallSignalingHandler? handler) {
    _handler = handler;
    final onSignal = handler?.onSignal;
    if (onSignal != null && _signalBuffer.isNotEmpty) {
      for (final signals in _signalBuffer.values) {
        for (final signal in signals) {
          onSignal(signal);
        }
      }
      _signalBuffer.clear();
    }
  }

  void handleServerEvent(Map<String, Object?> event) {
    final type = event['type'];
    if (type is! String || !type.startsWith('call.')) return;
    final callId = event['callId'];
    if (callId is! String || callId.isEmpty) return;

    switch (type) {
      case 'call.incoming':
        _handler?.onIncoming?.call(
          CallIncomingEvent(
            callId: callId,
            from: event['from'] as String? ?? '',
            kind: event['kind'] as String? ?? 'voice',
            createdAt:
                event['createdAt'] as String? ??
                DateTime.now().toUtc().toIso8601String(),
          ),
        );
      case 'call.ringing':
        _handler?.onRinging?.call(callId);
      case 'call.accepted':
        _handler?.onAccepted?.call(callId);
      case 'call.declined':
        _handler?.onDeclined?.call(callId, event['reason'] as String?);
      case 'call.cancelled':
        _handler?.onCancelled?.call(callId, event['reason'] as String?);
      case 'call.ended':
        _handler?.onEnded?.call(callId, event['reason'] as String?);
      case 'call.failed':
        _handler?.onFailed?.call(callId, event['reason'] as String?);
      case 'call.state':
        _handler?.onState?.call(
          callId,
          event['from'] as String?,
          event['state'],
        );
      case 'call.signal':
        final payload = event['payload'];
        final rawType =
            event['signalType'] ??
            event['signal'] ??
            (payload is Map && payload.containsKey('candidate')
                ? 'candidate'
                : (payload is Map ? payload['type'] : null));
        if (rawType is! String) return;
        final signal = CallSignalEvent(
          callId: callId,
          from: event['from'] as String? ?? '',
          signalType: rawType,
          payload: payload,
        );
        final onSignal = _handler?.onSignal;
        if (onSignal != null) {
          onSignal(signal);
        } else {
          final list = _signalBuffer.putIfAbsent(callId, () => []);
          if (list.length < maxBufferedSignalsPerCall) {
            list.add(signal);
          }
        }
    }
  }

  List<CallSignalEvent> drainBufferedSignals(String callId) {
    final buffered = _signalBuffer.remove(callId);
    return buffered ?? const [];
  }

  void clearBuffer(String callId) {
    _signalBuffer.remove(callId);
  }

  bool sendInvite({
    required String callId,
    required String to,
    String kind = 'voice',
  }) =>
      _send({'type': 'call.invite', 'callId': callId, 'to': to, 'kind': kind});

  bool sendAccept(String callId) =>
      _send({'type': 'call.accept', 'callId': callId});

  bool sendDecline(String callId) =>
      _send({'type': 'call.decline', 'callId': callId});

  bool sendCancel(String callId) =>
      _send({'type': 'call.cancel', 'callId': callId});

  bool sendEnd(String callId) => _send({'type': 'call.end', 'callId': callId});

  bool sendSignal({
    required String callId,
    required String signalType,
    required Object? payload,
  }) => _send({
    'type': 'call.signal',
    'callId': callId,
    'signalType': signalType,
    'payload': payload,
  });

  bool sendState({required String callId, required Object? state}) =>
      _send({'type': 'call.state', 'callId': callId, 'state': state});

  void dispose() {
    _signalBuffer.clear();
    _handler = null;
  }
}
