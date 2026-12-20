import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../features/onboarding/number_rules.dart';

class StoredVoxoraSession {
  const StoredVoxoraSession({
    required this.number,
    required this.accessToken,
    required this.refreshToken,
  });

  final String number;
  final String accessToken;
  final String refreshToken;
}

String deriveVoxoraAccountId(String number) {
  final digits = extractVoxoraDigits(number);
  final normalized = digits.length >= 10
      ? digits.substring(digits.length - 10)
      : digits.isEmpty
      ? number.trim()
      : digits;
  return sha256.convert(utf8.encode(normalized)).toString().substring(0, 16);
}

class SecureSessionStore {
  SecureSessionStore({FlutterSecureStorage? storage})
    : _storage = storage ?? const FlutterSecureStorage();

  static const _accountsIndexKey = 'vox_accounts_index';
  final FlutterSecureStorage _storage;

  Future<String?> lastActiveNumber() async {
    final raw = await _storage.read(key: _accountsIndexKey);
    if (raw == null) return null;
    try {
      final data = jsonDecode(raw);
      if (data is Map<String, dynamic> && data['lastActiveNumber'] is String) {
        return data['lastActiveNumber'] as String;
      }
      return null;
    } on FormatException {
      return null;
    }
  }

  Future<StoredVoxoraSession?> readSession() async {
    final number = await lastActiveNumber();
    if (number == null) return null;
    final accountId = deriveVoxoraAccountId(number);
    final accessToken = await _storage.read(
      key: 'session.$accountId.access_token',
    );
    final refreshToken = await _storage.read(
      key: 'session.$accountId.refresh_token',
    );
    if (accessToken == null || refreshToken == null) return null;
    return StoredVoxoraSession(
      number: number,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
  }

  Future<void> clearTokens(String number) async {
    final accountId = deriveVoxoraAccountId(number);
    await _storage.delete(key: 'session.$accountId.access_token');
    await _storage.delete(key: 'session.$accountId.refresh_token');
  }

  Future<void> saveSession({
    required String number,
    required String accessToken,
    required String refreshToken,
  }) async {
    final accountId = deriveVoxoraAccountId(number);
    final accessKey = 'session.$accountId.access_token';
    final refreshKey = 'session.$accountId.refresh_token';

    await _storage.write(key: accessKey, value: accessToken);
    await _storage.write(key: refreshKey, value: refreshToken);
    await _storage.write(
      key: _accountsIndexKey,
      value: jsonEncode({'lastActiveNumber': number}),
    );
  }
}
