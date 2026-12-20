import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'secure_session_store.dart';
import 'voxora_api.dart';

class MediaUploadReservation {
  const MediaUploadReservation({
    required this.mediaId,
    required this.signedUploadUrl,
  });

  final String mediaId;
  final String signedUploadUrl;
}

class MediaDownloadGrant {
  const MediaDownloadGrant({
    required this.downloadUrl,
    required this.ciphertextSha256,
  });

  final String downloadUrl;
  final String ciphertextSha256;
}

abstract interface class MediaTransferApi {
  Future<MediaUploadReservation> beginUpload({
    required String recipient,
    required int ciphertextSize,
    required String mime,
    required String kind,
  });

  Future<void> uploadCiphertext(
    String signedUrl,
    Uint8List bytes, {
    void Function(int sent, int total)? onProgress,
  });

  Future<void> completeUpload(String mediaId, String ciphertextSha256);

  Future<MediaDownloadGrant> getDownloadGrant(String mediaId);

  Future<Uint8List> downloadCiphertext(
    String signedUrl, {
    void Function(int received, int total)? onProgress,
  });

  Future<void> acknowledgeDownload(String mediaId);
}

class HttpMediaTransferApi implements MediaTransferApi {
  HttpMediaTransferApi({
    Dio? apiDio,
    Dio? storageDio,
    SecureSessionStore? sessionStore,
    String? baseUrl,
  }) : _apiDio =
           apiDio ??
           Dio(
             BaseOptions(
               baseUrl:
                   baseUrl ??
                   const String.fromEnvironment(
                     'VOXORA_API_URL',
                     defaultValue: 'https://voxora.valtry.dev',
                   ),
               connectTimeout: const Duration(seconds: 10),
               receiveTimeout: const Duration(seconds: 75),
               headers: const {'Accept': 'application/json'},
             ),
           ),
       _storageDio =
           storageDio ??
           Dio(
             BaseOptions(
               connectTimeout: const Duration(seconds: 20),
               sendTimeout: const Duration(seconds: 60),
               receiveTimeout: const Duration(seconds: 60),
             ),
           ),
       _sessionStore = sessionStore ?? SecureSessionStore();

  final Dio _apiDio;
  final Dio _storageDio;
  final SecureSessionStore _sessionStore;
  late final HttpVoxoraApi _authApi = HttpVoxoraApi(
    dio: _apiDio,
    sessionStore: _sessionStore,
  );

  @override
  Future<MediaUploadReservation> beginUpload({
    required String recipient,
    required int ciphertextSize,
    required String mime,
    required String kind,
  }) async {
    try {
      final response = await _withAuthentication(
        (options) => _apiDio.post<Map<String, dynamic>>(
          '/v1/media/uploads',
          data: {
            'recipient': recipient,
            'sizeBytes': ciphertextSize,
            'mime': mime,
            'kind': kind,
          },
          options: options,
        ),
      );
      final data = response.data;
      final mediaId = data?['mediaId'];
      final signedUrl = data?['signedUploadUrl'];
      if (mediaId is! String || signedUrl is! String) {
        throw const FormatException('Media upload reservation is invalid.');
      }
      _validateSignedUrl(signedUrl);
      return MediaUploadReservation(
        mediaId: mediaId,
        signedUploadUrl: signedUrl,
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> uploadCiphertext(
    String signedUrl,
    Uint8List bytes, {
    void Function(int sent, int total)? onProgress,
  }) async {
    _validateSignedUrl(signedUrl);
    try {
      await _storageDio.put<void>(
        signedUrl,
        data: Stream.fromIterable([bytes]),
        options: Options(
          contentType: 'application/octet-stream',
          headers: {Headers.contentLengthHeader: bytes.length},
        ),
        onSendProgress: onProgress,
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> completeUpload(String mediaId, String ciphertextSha256) async {
    try {
      await _withAuthentication(
        (options) => _apiDio.post<void>(
          '/v1/media/${Uri.encodeComponent(mediaId)}/complete',
          data: {'ciphertextSha256': ciphertextSha256},
          options: options,
        ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<MediaDownloadGrant> getDownloadGrant(String mediaId) async {
    try {
      final response = await _withAuthentication(
        (options) => _apiDio.get<Map<String, dynamic>>(
          '/v1/media/${Uri.encodeComponent(mediaId)}/download',
          options: options,
        ),
      );
      final data = response.data;
      final signedUrl = data?['downloadUrl'] ?? data?['signedDownloadUrl'];
      final hash = data?['ciphertextSha256'];
      if (signedUrl is! String || hash is! String) {
        throw const FormatException('Media download response is invalid.');
      }
      _validateSignedUrl(signedUrl);
      return MediaDownloadGrant(downloadUrl: signedUrl, ciphertextSha256: hash);
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<Uint8List> downloadCiphertext(
    String signedUrl, {
    void Function(int received, int total)? onProgress,
  }) async {
    _validateSignedUrl(signedUrl);
    try {
      final response = await _storageDio.get<List<int>>(
        signedUrl,
        options: Options(responseType: ResponseType.bytes),
        onReceiveProgress: onProgress,
      );
      final bytes = response.data;
      if (bytes == null || bytes.isEmpty) {
        throw const FormatException('Downloaded media is empty.');
      }
      return Uint8List.fromList(bytes);
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> acknowledgeDownload(String mediaId) async {
    try {
      await _withAuthentication(
        (options) => _apiDio.post<void>(
          '/v1/media/${Uri.encodeComponent(mediaId)}/ack',
          options: options,
        ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  Future<T> _withAuthentication<T>(
    Future<T> Function(Options options) request,
  ) async {
    final session = await _sessionStore.readSession();
    if (session == null) {
      throw const VoxoraApiFailure(
        message: 'Sign in to transfer media.',
        code: 'AUTH_REQUIRED',
      );
    }
    try {
      return await request(_optionsFor(session.accessToken));
    } on DioException catch (exception) {
      if (exception.response?.statusCode != 401) {
        throw VoxoraApiFailure.fromDio(exception);
      }
      final refreshed = await _authApi.refreshSession(session);
      try {
        return await request(_optionsFor(refreshed.accessToken));
      } on DioException catch (retryException) {
        throw VoxoraApiFailure.fromDio(retryException);
      }
    }
  }

  Options _optionsFor(String accessToken) =>
      Options(headers: {'Authorization': 'Bearer $accessToken'});

  void _validateSignedUrl(String value) {
    final uri = Uri.tryParse(value);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      throw const FormatException('Media server returned an invalid URL.');
    }
  }
}
