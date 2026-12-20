import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart';

import 'secure_session_store.dart';

class NumberSuggestion {
  const NumberSuggestion({
    required this.number,
    required this.reservationToken,
    required this.expiresAt,
  });

  final String number;
  final String reservationToken;
  final DateTime expiresAt;
}

class NumberReservation {
  const NumberReservation({
    required this.number,
    required this.reservationToken,
    required this.expiresAt,
  });

  final String number;
  final String reservationToken;
  final DateTime expiresAt;
}

class VoxoraNumberProfile {
  const VoxoraNumberProfile({
    this.displayName,
    this.about,
    this.avatarKind,
    this.avatarValue,
  });

  final String? displayName;
  final String? about;
  final String? avatarKind;
  final String? avatarValue;
}

class NumberLookupResult {
  const NumberLookupResult({required this.exists, this.number, this.profile});

  final bool exists;
  final String? number;
  final VoxoraNumberProfile? profile;
}

class VoxoraUserProfile {
  const VoxoraUserProfile({
    required this.displayName,
    required this.about,
    required this.avatarKind,
    required this.avatarValue,
    this.updatedAt,
  });

  final String displayName;
  final String about;
  final String avatarKind;
  final String avatarValue;
  final String? updatedAt;
}

class VoxoraAccountDetails {
  const VoxoraAccountDetails({
    required this.number,
    required this.registeredAt,
    required this.discoverable,
  });

  final String number;
  final String registeredAt;
  final bool discoverable;
}

class VoxoraApiFailure implements Exception {
  const VoxoraApiFailure({
    required this.message,
    this.status,
    this.code,
    this.details,
  });

  final String message;
  final int? status;
  final String? code;
  final Object? details;

  factory VoxoraApiFailure.fromDio(DioException exception) {
    final response = exception.response;
    final data = response?.data;
    if (data is Map<String, dynamic>) {
      final nested = data['error'];
      final payload = nested is Map<String, dynamic> ? nested : data;
      final message = payload['message'] ?? data['message'];
      final code = payload['code'] ?? data['code'];
      return VoxoraApiFailure(
        message: message is String && message.isNotEmpty
            ? message
            : exception.message ?? 'Request failed. Please try again.',
        status: response?.statusCode,
        code: code is String ? code : null,
        details: payload['details'] ?? data['details'],
      );
    }
    return VoxoraApiFailure(
      message: exception.message ?? 'Network connection failed.',
      status: response?.statusCode,
      code:
          exception.type == DioExceptionType.connectionTimeout ||
              exception.type == DioExceptionType.receiveTimeout
          ? 'TIMEOUT'
          : 'NETWORK_ERROR',
    );
  }

  @override
  String toString() => message;
}

abstract interface class VoxoraApi {
  Future<String?> lastActiveNumber();

  Future<StoredVoxoraSession?> readSession();

  Future<void> clearSession(String number);

  Future<StoredVoxoraSession> refreshSession(StoredVoxoraSession session);

  Future<List<NumberSuggestion>> suggestNumbers({int count = 6});

  Future<NumberReservation> reserveNumber(String number);

  Future<void> releaseReservation(NumberReservation reservation);

  Future<NumberLookupResult> lookupNumber(String number);

  Future<bool?> getTypingIndicatorsEnabled();

  Future<void> updateTypingIndicatorsEnabled(bool enabled);

  Future<List<String>> getBlockedNumbers();

  Future<void> blockNumber(String number);

  Future<void> unblockNumber(String number);

  Future<VoxoraUserProfile> getMyProfile();

  Future<VoxoraUserProfile> updateMyProfile({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
  });

  Future<VoxoraAccountDetails> getAccountDetails();

  Future<void> logoutServer({String? refreshToken});

  Future<void> deleteAccount();

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  });

  Future<bool> hasPushToken();

  Future<void> updatePushToken(String fcmToken);

  Future<void> deletePushToken();

  Future<bool> checkHealth();

  Future<String> login({required String number, required String password});

  Future<String> register({
    required String number,
    required String password,
    required String reservationToken,
    required String displayName,
    required String avatarColor,
    String? about,
  });
}

class HttpVoxoraApi implements VoxoraApi {
  HttpVoxoraApi({Dio? dio, SecureSessionStore? sessionStore, String? baseUrl})
    : _dio =
          dio ??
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
      _sessionStore = sessionStore ?? SecureSessionStore();

  final Dio _dio;
  final SecureSessionStore _sessionStore;

  @override
  Future<String?> lastActiveNumber() => _sessionStore.lastActiveNumber();

  @override
  Future<StoredVoxoraSession?> readSession() => _sessionStore.readSession();

  @override
  Future<void> clearSession(String number) => _sessionStore.clearTokens(number);

  @override
  Future<List<NumberSuggestion>> suggestNumbers({int count = 6}) async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/v1/numbers/suggest',
        queryParameters: {'count': count},
      );
      final items = response.data?['items'];
      if (items is! List) return const [];
      return items
          .whereType<Map<String, dynamic>>()
          .map((item) {
            return NumberSuggestion(
              number: item['number'] as String,
              reservationToken: item['reservationToken'] as String,
              expiresAt: DateTime.parse(item['reservedUntil'] as String),
            );
          })
          .toList(growable: false);
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<NumberReservation> reserveNumber(String number) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/v1/numbers/reserve',
        data: {'number': number},
      );
      final data = response.data!;
      return NumberReservation(
        number: data['number'] as String,
        reservationToken: data['reservationToken'] as String,
        expiresAt: DateTime.parse(data['expiresAt'] as String),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> releaseReservation(NumberReservation reservation) async {
    try {
      await _dio.delete<void>(
        '/v1/numbers/reservation',
        data: {
          'number': reservation.number,
          'reservationToken': reservation.reservationToken,
        },
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<NumberLookupResult> lookupNumber(String number) async {
    try {
      final session = await _sessionStore.readSession();
      if (session == null) {
        throw const VoxoraApiFailure(
          message: 'Sign in before looking up a Voxora number.',
          code: 'AUTH_REQUIRED',
        );
      }
      final response = await _dio.get<Map<String, dynamic>>(
        '/v1/numbers/${Uri.encodeComponent(number)}',
        options: Options(
          headers: {'Authorization': 'Bearer ${session.accessToken}'},
        ),
      );
      final data = response.data;
      if (data == null || data['exists'] is! bool) {
        throw const FormatException('Number lookup response is invalid.');
      }
      final rawProfile = data['profile'];
      VoxoraNumberProfile? profile;
      if (rawProfile is Map<String, dynamic>) {
        final avatar = rawProfile['avatar'];
        profile = VoxoraNumberProfile(
          displayName: rawProfile['displayName'] is String
              ? rawProfile['displayName'] as String
              : null,
          about: rawProfile['about'] is String
              ? rawProfile['about'] as String
              : null,
          avatarKind: avatar is Map<String, dynamic> && avatar['kind'] is String
              ? avatar['kind'] as String
              : null,
          avatarValue:
              avatar is Map<String, dynamic> && avatar['value'] is String
              ? avatar['value'] as String
              : null,
        );
      }
      return NumberLookupResult(
        exists: data['exists'] as bool,
        number: data['number'] is String ? data['number'] as String : null,
        profile: profile,
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<bool?> getTypingIndicatorsEnabled() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/v1/privacy',
        options: await _authenticatedOptions(),
      );
      final enabled = response.data?['typing_enabled'];
      if (enabled == null) return null;
      if (enabled is! bool) {
        throw const FormatException(
          'Privacy settings response has an invalid typing_enabled value.',
        );
      }
      return enabled;
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> updateTypingIndicatorsEnabled(bool enabled) async {
    try {
      await _dio.put<void>(
        '/v1/privacy',
        data: {'typing_enabled': enabled},
        options: await _authenticatedOptions(),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<List<String>> getBlockedNumbers() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/v1/blocks',
        options: await _authenticatedOptions(),
      );
      final blockedNumbers =
          response.data?['blocks'] ?? response.data?['blockedNumbers'];
      if (blockedNumbers is! List ||
          blockedNumbers.any((number) => number is! String)) {
        throw const FormatException('Blocked contacts response is invalid.');
      }
      return blockedNumbers.cast<String>();
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> blockNumber(String number) async {
    try {
      await _dio.put<void>(
        '/v1/blocks/${Uri.encodeComponent(number)}',
        options: await _authenticatedOptions(),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> unblockNumber(String number) async {
    try {
      await _dio.delete<void>(
        '/v1/blocks/${Uri.encodeComponent(number)}',
        options: await _authenticatedOptions(),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<String> login({
    required String number,
    required String password,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/v1/auth/login',
        data: {
          'number': number,
          'password': password,
          'device': {'platform': Platform.isIOS ? 'ios' : 'android'},
        },
      );
      final data = response.data!;
      final accountNumber = data['number'] as String;
      try {
        await _sessionStore.saveSession(
          number: accountNumber,
          accessToken: data['accessToken'] as String,
          refreshToken: data['refreshToken'] as String,
        );
      } on PlatformException catch (exception) {
        throw VoxoraApiFailure(
          message: 'Unable to securely save your session. Please try again.',
          code: 'SECURE_STORAGE_ERROR',
          details: exception.message,
        );
      }
      return accountNumber;
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<StoredVoxoraSession> refreshSession(
    StoredVoxoraSession session,
  ) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/v1/auth/refresh',
        data: {'refreshToken': session.refreshToken},
      );
      final data = response.data!;
      final refreshedSession = StoredVoxoraSession(
        number: session.number,
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      try {
        await _sessionStore.saveSession(
          number: refreshedSession.number,
          accessToken: refreshedSession.accessToken,
          refreshToken: refreshedSession.refreshToken,
        );
      } on PlatformException catch (exception) {
        throw VoxoraApiFailure(
          message: 'Unable to securely update your session.',
          code: 'SECURE_STORAGE_ERROR',
          details: exception.message,
        );
      }
      return refreshedSession;
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<String> register({
    required String number,
    required String password,
    required String reservationToken,
    required String displayName,
    required String avatarColor,
    String? about,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/v1/auth/register',
        data: {
          'number': number,
          'password': password,
          if (reservationToken.isNotEmpty)
            'reservationToken': reservationToken,
          'displayName': displayName,
          if (about != null && about.isNotEmpty) 'about': about,
          'avatar': {'kind': 'initial', 'value': avatarColor},
          'device': {'platform': Platform.isIOS ? 'ios' : 'android'},
        },
      );
      final data = response.data!;
      final registeredNumber = data['number'] as String;
      try {
        await _sessionStore.saveSession(
          number: registeredNumber,
          accessToken: data['accessToken'] as String,
          refreshToken: data['refreshToken'] as String,
        );
      } on PlatformException catch (exception) {
        throw VoxoraApiFailure(
          message: 'Unable to securely save your session. Please try again.',
          code: 'SECURE_STORAGE_ERROR',
          details: exception.message,
        );
      }
      return registeredNumber;
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<VoxoraUserProfile> getMyProfile() async {
    try {
      final response = await _withAuthentication(
        (options) =>
            _dio.get<Map<String, dynamic>>('/v1/profile/me', options: options),
      );
      return _parseUserProfile(response.data ?? const {});
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<VoxoraUserProfile> updateMyProfile({
    required String displayName,
    required String about,
    required String avatarKind,
    required String avatarValue,
  }) async {
    try {
      final response = await _withAuthentication(
        (options) => _dio.put<Map<String, dynamic>>(
          '/v1/profile',
          data: {
            'displayName': displayName,
            'about': about,
            'avatar': {'kind': avatarKind, 'value': avatarValue},
          },
          options: options,
        ),
      );
      return _parseUserProfile(response.data ?? const {});
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<VoxoraAccountDetails> getAccountDetails() async {
    try {
      final response = await _withAuthentication(
        (options) =>
            _dio.get<Map<String, dynamic>>('/v1/accounts/me', options: options),
      );
      final data = response.data ?? const {};
      return VoxoraAccountDetails(
        number: data['number'] as String? ?? '',
        registeredAt: data['registeredAt'] as String? ?? '',
        discoverable: data['discoverable'] as bool? ?? true,
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> logoutServer({String? refreshToken}) async {
    try {
      final session = await _sessionStore.readSession();
      final token = refreshToken ?? session?.refreshToken;
      await _dio.post<void>(
        '/v1/auth/logout',
        data: {
          if (token != null && token.isNotEmpty) 'refreshToken': token,
          if (session != null) 'number': session.number,
        },
        options: session == null
            ? null
            : Options(
                headers: {'Authorization': 'Bearer ${session.accessToken}'},
              ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> deleteAccount() async {
    try {
      await _withAuthentication(
        (options) => _dio.delete<Map<String, dynamic>>(
          '/v1/accounts/me',
          options: options,
        ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    try {
      await _withAuthentication(
        (options) => _dio.put<Map<String, dynamic>>(
          '/v1/auth/password',
          data: {
            'currentPassword': currentPassword,
            'newPassword': newPassword,
          },
          options: options,
        ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<bool> hasPushToken() async {
    try {
      final response = await _withAuthentication(
        (options) => _dio.get<Map<String, dynamic>>(
          '/v1/devices/push-token',
          options: options,
        ),
      );
      return response.data?['hasToken'] == true;
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> updatePushToken(String fcmToken) async {
    try {
      await _withAuthentication(
        (options) => _dio.put<Map<String, dynamic>>(
          '/v1/devices/push-token',
          data: {'fcmToken': fcmToken},
          options: options,
        ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<void> deletePushToken() async {
    try {
      await _withAuthentication(
        (options) => _dio.delete<Map<String, dynamic>>(
          '/v1/devices/push-token',
          options: options,
        ),
      );
    } on DioException catch (exception) {
      throw VoxoraApiFailure.fromDio(exception);
    }
  }

  @override
  Future<bool> checkHealth() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>('/health');
      return response.statusCode == 200 && response.data?['status'] == 'ok';
    } on DioException {
      return false;
    }
  }

  VoxoraUserProfile _parseUserProfile(Map<String, dynamic> data) {
    final avatar = data['avatar'];
    final avatarMap = avatar is Map ? avatar : const {};
    return VoxoraUserProfile(
      displayName: data['displayName'] as String? ?? 'Voxora User',
      about: data['about'] as String? ?? '',
      avatarKind: avatarMap['kind'] as String? ?? 'initial',
      avatarValue: avatarMap['value'] as String? ?? 'teal',
      updatedAt: data['updatedAt'] as String?,
    );
  }

  Future<Response<T>> _withAuthentication<T>(
    Future<Response<T>> Function(Options options) send,
  ) async {
    final session = await _sessionStore.readSession();
    if (session == null) {
      throw const VoxoraApiFailure(
        message: 'Sign in to access your account.',
        code: 'AUTH_REQUIRED',
      );
    }
    try {
      return await send(
        Options(headers: {'Authorization': 'Bearer ${session.accessToken}'}),
      );
    } on DioException catch (exception) {
      if (exception.response?.statusCode == 401 &&
          session.refreshToken.isNotEmpty) {
        final refreshed = await refreshSession(session);
        return await send(
          Options(
            headers: {'Authorization': 'Bearer ${refreshed.accessToken}'},
          ),
        );
      }
      rethrow;
    }
  }

  Future<Options> _authenticatedOptions() async {
    final session = await _sessionStore.readSession();
    if (session == null) {
      throw const VoxoraApiFailure(
        message: 'Sign in to update privacy and blocked-contact settings.',
        code: 'AUTH_REQUIRED',
      );
    }
    return Options(headers: {'Authorization': 'Bearer ${session.accessToken}'});
  }
}
