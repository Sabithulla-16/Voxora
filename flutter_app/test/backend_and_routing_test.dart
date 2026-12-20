import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/services/calling/call_signaling_client.dart';
import 'package:voxora/services/voxora_api.dart';

import 'support/fake_message_transport.dart';

void main() {
  test(
    'CallSignalingClient bridges live transport callEvents and sendRawEvent',
    () async {
      final transport = FakeMessageTransport();
      final signaling = CallSignalingClient(send: transport.sendRawEvent);
      final sub = transport.callEvents.listen(signaling.handleServerEvent);

      String? acceptedCallId;
      signaling.setHandler(
        CallSignalingHandler(onAccepted: (callId) => acceptedCallId = callId),
      );

      try {
        expect(
          signaling.sendInvite(callId: 'c1', to: '+91 99999 11111'),
          isTrue,
        );
        expect(transport.sentRawEvents.single['type'], 'call.invite');

        transport.callEventsController.add({
          'type': 'call.accepted',
          'callId': 'c1',
        });
        await Future<void>.delayed(Duration.zero);
        expect(acceptedCallId, 'c1');
      } finally {
        await sub.cancel();
        signaling.dispose();
        await transport.dispose();
      }
    },
  );

  test(
    'HttpVoxoraApi.checkHealth verifies /health ok and handles 429',
    () async {
      final dio = Dio(BaseOptions(baseUrl: 'https://voxora.test'));
      var statusCode = 200;
      dio.httpClientAdapter = _StubHttpAdapter(
        () => ResponseBody.fromString(
          jsonEncode({'status': statusCode == 200 ? 'ok' : 'rate_limited'}),
          statusCode,
          headers: {
            Headers.contentTypeHeader: ['application/json'],
          },
        ),
      );

      final api = HttpVoxoraApi(dio: dio);
      expect(await api.checkHealth(), isTrue);

      statusCode = 429;
      expect(await api.checkHealth(), isFalse);
    },
  );
}

class _StubHttpAdapter implements HttpClientAdapter {
  _StubHttpAdapter(this._handler);

  final ResponseBody Function() _handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => _handler();

  @override
  void close({bool force = false}) {}
}
