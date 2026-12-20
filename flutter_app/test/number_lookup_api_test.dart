import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/services/secure_session_store.dart';
import 'package:voxora/services/voxora_api.dart';

void main() {
  test('looks up one number with the current bearer token', () async {
    final dio = Dio(BaseOptions(baseUrl: 'https://api.example.test'));
    RequestOptions? request;
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          request = options;
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              data: {
                'exists': true,
                'number': '+91 8400 222 222',
                'profile': {
                  'displayName': 'Kavya Menon',
                  'about': 'Designing quiet interfaces',
                  'avatar': {'kind': 'initial', 'value': '#D97757'},
                },
              },
            ),
          );
        },
      ),
    );
    final api = HttpVoxoraApi(dio: dio, sessionStore: _SessionStore());

    final result = await api.lookupNumber('+91 8400 222222');

    expect(request?.path, '/v1/numbers/%2B91%208400%20222222');
    expect(request?.headers['Authorization'], 'Bearer access-token');
    expect(result.exists, isTrue);
    expect(result.profile?.displayName, 'Kavya Menon');
    expect(result.profile?.about, 'Designing quiet interfaces');
    expect(result.profile?.avatarKind, 'initial');
    expect(result.profile?.avatarValue, '#D97757');
  });

  test('does not make unauthenticated number lookup requests', () async {
    final api = HttpVoxoraApi(sessionStore: _SessionStore(signedIn: false));

    await expectLater(
      api.lookupNumber('+91 8400 222222'),
      throwsA(
        isA<VoxoraApiFailure>().having(
          (failure) => failure.code,
          'code',
          'AUTH_REQUIRED',
        ),
      ),
    );
  });
}

class _SessionStore extends SecureSessionStore {
  _SessionStore({this.signedIn = true});

  final bool signedIn;

  @override
  Future<StoredVoxoraSession?> readSession() async => signedIn
      ? const StoredVoxoraSession(
          number: '+91 8400 111 111',
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
        )
      : null;
}
