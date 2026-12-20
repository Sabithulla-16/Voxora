import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/link_preview_service.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/features/settings/privacy_settings_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/voxora_api.dart';

void main() {
  test(
    'keeps link previews disabled by default without making requests',
    () async {
      final fixture = await _createFixture();
      try {
        final result = await fixture.service.getOrFetchPreview(
          'Read this https://example.test/story',
          recipientNumber: '+91 12345 67890',
        );

        expect(result.previewJson, isNull);
        expect(fixture.adapter.requestedUris, isEmpty);
        expect(await fixture.privacyRepository.linkPreviewsEnabled(), isFalse);
      } finally {
        await fixture.database.close();
      }
    },
  );

  test('extracts, embeds, and caches safe HTTPS preview metadata', () async {
    final fixture = await _createFixture();
    try {
      await fixture.privacyRepository.setLinkPreviewsEnabled(true);
      final result = await fixture.service.getOrFetchPreview(
        'See https://example.test/story).',
        recipientNumber: '+91 12345 67890',
      );
      final preview = jsonDecode(result.previewJson!) as Map<String, dynamic>;

      expect(preview['url'], 'https://example.test/story');
      expect(preview['title'], 'A & B story');
      expect(preview['description'], 'A short description.');
      expect(preview['imageUrl'], startsWith('data:image/png;base64,'));
      expect(fixture.adapter.requestedUris, [
        'https://example.test/story',
        'https://example.test/cover.png',
      ]);

      final cachedResult = await fixture.service.getOrFetchPreview(
        'See https://example.test/story',
        recipientNumber: '+91 12345 67890',
      );
      expect(cachedResult.previewJson, result.previewJson);
      expect(fixture.adapter.requestedUris, hasLength(2));
    } finally {
      await fixture.database.close();
    }
  });

  test('does not fetch preview metadata for a blocked recipient', () async {
    final fixture = await _createFixture();
    try {
      await fixture.privacyRepository.setLinkPreviewsEnabled(true);
      await fixture.database.customStatement(
        'INSERT INTO blocked (phoneNumber, createdAt) VALUES (?, ?)',
        ['+91 12345 67890', DateTime.now().toUtc().toIso8601String()],
      );

      final result = await fixture.service.getOrFetchPreview(
        'See https://example.test/story',
        recipientNumber: '+91 12345 67890',
      );

      expect(result.previewJson, isNull);
      expect(fixture.adapter.requestedUris, isEmpty);
    } finally {
      await fixture.database.close();
    }
  });

  test('does not follow a redirect from HTTPS to HTTP', () async {
    final fixture = await _createFixture();
    try {
      await fixture.privacyRepository.setLinkPreviewsEnabled(true);
      final result = await fixture.service.getOrFetchPreview(
        'https://example.test/redirect',
        recipientNumber: '+91 12345 67890',
      );

      expect(result.previewJson, isNull);
      expect(fixture.adapter.requestedUris, ['https://example.test/redirect']);
    } finally {
      await fixture.database.close();
    }
  });
}

Future<_Fixture> _createFixture() async {
  final database = VoxoraDatabase(NativeDatabase.memory());
  await database.customSelect('SELECT id FROM migrations').get();
  final privacyRepository = PrivacySettingsRepository(() => database);
  final blockedRepository = BlockedContactsRepository(
    database: () => database,
    api: HttpVoxoraApi(),
  );
  final adapter = _LinkPreviewAdapter();
  final service = LinkPreviewService(
    database: () => database,
    privacySettingsRepository: privacyRepository,
    blockedContactsRepository: blockedRepository,
    dio: Dio(BaseOptions(baseUrl: 'https://example.test'))
      ..httpClientAdapter = adapter,
  );
  return _Fixture(database, privacyRepository, adapter, service);
}

class _Fixture {
  const _Fixture(
    this.database,
    this.privacyRepository,
    this.adapter,
    this.service,
  );

  final VoxoraDatabase database;
  final PrivacySettingsRepository privacyRepository;
  final _LinkPreviewAdapter adapter;
  final LinkPreviewService service;
}

class _LinkPreviewAdapter implements HttpClientAdapter {
  final List<String> requestedUris = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requestedUris.add(options.uri.toString());
    if (options.uri.path == '/redirect') {
      return ResponseBody.fromString(
        '',
        302,
        headers: {
          'location': ['http://unsafe.example.test/story'],
        },
      );
    }
    if (options.uri.path == '/story') {
      const html = '''
        <html><head>
        <meta name="twitter:title" content="Lower priority title">
        <meta content="A &amp; B story" property="og:title">
        <meta name="description" content="A short description.">
        <meta content="/cover.png" property="og:image">
        </head></html>
      ''';
      return ResponseBody.fromString(
        html,
        200,
        headers: {
          Headers.contentTypeHeader: ['text/html; charset=utf-8'],
        },
      );
    }
    if (options.uri.path == '/cover.png') {
      return ResponseBody.fromString(
        'PNG',
        200,
        headers: {
          Headers.contentTypeHeader: ['image/png'],
        },
      );
    }
    return ResponseBody.fromString(
      'Not found',
      404,
      headers: {
        Headers.contentTypeHeader: ['text/plain'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
