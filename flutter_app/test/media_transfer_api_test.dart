import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/services/media_transfer_api.dart';
import 'package:voxora/services/secure_session_store.dart';

void main() {
  test('refreshes an expired token and retries the media request', () async {
    final adapter = _MediaApiAdapter();
    final dio = Dio(BaseOptions(baseUrl: 'https://api.example.test'))
      ..httpClientAdapter = adapter;
    final sessionStore = _SessionStore();
    final api = HttpMediaTransferApi(apiDio: dio, sessionStore: sessionStore);

    final reservation = await api.beginUpload(
      recipient: '+91 8400 222 222',
      ciphertextSize: 64,
      mime: 'image/jpeg',
      kind: 'image',
    );

    expect(reservation.mediaId, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect(adapter.authorizationHeaders, [
      'Bearer expired-access-token',
      null,
      'Bearer fresh-access-token',
    ]);
    expect(sessionStore.savedAccessToken, 'fresh-access-token');
  });
}

class _MediaApiAdapter implements HttpClientAdapter {
  final List<String?> authorizationHeaders = [];
  int _uploadAttempts = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    authorizationHeaders.add(options.headers['Authorization'] as String?);
    if (options.path == '/v1/auth/refresh') {
      return ResponseBody.fromString(
        jsonEncode({
          'accessToken': 'fresh-access-token',
          'refreshToken': 'fresh-refresh-token',
        }),
        200,
        headers: {
          Headers.contentTypeHeader: ['application/json'],
        },
      );
    }

    _uploadAttempts++;
    if (_uploadAttempts == 1) {
      return ResponseBody.fromString(
        '{"error":"expired"}',
        401,
        headers: {
          Headers.contentTypeHeader: ['application/json'],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode({
        'mediaId': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'signedUploadUrl': 'https://storage.example.test/upload',
      }),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _SessionStore extends SecureSessionStore {
  StoredVoxoraSession _session = const StoredVoxoraSession(
    number: '+91 8400 111 111',
    accessToken: 'expired-access-token',
    refreshToken: 'refresh-token',
  );
  String? savedAccessToken;

  @override
  Future<StoredVoxoraSession?> readSession() async => _session;

  @override
  Future<void> saveSession({
    required String number,
    required String accessToken,
    required String refreshToken,
  }) async {
    savedAccessToken = accessToken;
    _session = StoredVoxoraSession(
      number: number,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
  }
}
