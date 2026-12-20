import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart';

import '../../services/account_database.dart';
import '../contacts/blocked_contacts_repository.dart';
import '../settings/privacy_settings_repository.dart';

class LinkPreviewResult {
  const LinkPreviewResult({this.previewJson, this.warning});

  final String? previewJson;
  final String? warning;
}

abstract interface class LinkPreviewGenerator {
  Future<LinkPreviewResult> getOrFetchPreview(
    String text, {
    required String recipientNumber,
  });
}

class LinkPreviewService implements LinkPreviewGenerator {
  LinkPreviewService({
    required this.database,
    required this.privacySettingsRepository,
    required this.blockedContactsRepository,
    Dio? dio,
  }) : _dio =
           dio ??
           Dio(
             BaseOptions(
               connectTimeout: const Duration(milliseconds: 3500),
               receiveTimeout: const Duration(milliseconds: 3500),
               sendTimeout: const Duration(milliseconds: 3500),
               followRedirects: false,
             ),
           );

  static const _htmlLimit = 64 * 1024;
  static const _imageLimit = 25000;
  static const _maxRedirects = 3;

  final VoxoraDatabase Function() database;
  final PrivacySettingsRepository privacySettingsRepository;
  final BlockedContactsRepository blockedContactsRepository;
  final Dio _dio;

  @override
  Future<LinkPreviewResult> getOrFetchPreview(
    String text, {
    required String recipientNumber,
  }) async {
    final uri = _firstHttpsUri(text);
    if (uri == null) return const LinkPreviewResult();

    if (!await privacySettingsRepository.linkPreviewsEnabled()) {
      return const LinkPreviewResult();
    }
    if (await blockedContactsRepository.isBlocked(recipientNumber)) {
      return const LinkPreviewResult();
    }

    final cached = await _readCachedPreview(uri.toString());
    final cachedPreview = _encodePreview(cached);
    if (cachedPreview != null) {
      return LinkPreviewResult(previewJson: cachedPreview);
    }

    late final Response<ResponseBody>? htmlResponse;
    try {
      htmlResponse = await _getHttpsResponse(
        uri,
        accept: 'text/html,application/xhtml+xml',
      );
    } on DioException catch (error) {
      return LinkPreviewResult(
        warning: 'Could not fetch link preview metadata: ${error.message}',
      );
    }
    if (htmlResponse?.statusCode != 200) {
      await _cancelBody(htmlResponse?.data);
      return const LinkPreviewResult();
    }
    final contentType = htmlResponse!.headers.value(Headers.contentTypeHeader);
    if (contentType == null ||
        (!contentType.toLowerCase().contains('text/html') &&
            !contentType.toLowerCase().contains('application/xhtml+xml'))) {
      await _cancelBody(htmlResponse.data);
      return const LinkPreviewResult();
    }
    final declaredLength = int.tryParse(
      htmlResponse.headers.value(Headers.contentLengthHeader) ?? '',
    );
    if (declaredLength != null && declaredLength > 120000) {
      await _cancelBody(htmlResponse.data);
      return const LinkPreviewResult();
    }
    final htmlBytes = await _readBounded(
      htmlResponse.data!,
      maximumBytes: _htmlLimit,
      allowTruncation: true,
    );
    if (htmlBytes == null || htmlBytes.isEmpty) {
      return const LinkPreviewResult();
    }

    final html = utf8.decode(htmlBytes, allowMalformed: true);
    final title =
        _firstMetaContent(html, [
          ('property', 'og:title'),
          ('name', 'twitter:title'),
          ('name', 'title'),
        ]) ??
        _documentTitle(html);
    final description = _firstMetaContent(html, [
      ('property', 'og:description'),
      ('name', 'twitter:description'),
      ('name', 'description'),
    ]);
    final rawImage = _firstMetaContent(html, [
      ('property', 'og:image'),
      ('name', 'twitter:image'),
      ('name', 'thumbnail'),
    ]);

    final imageUrl = _resolveHttpsImageUri(rawImage, uri);
    String? embeddedImage;
    if (imageUrl != null) {
      try {
        final response = await _getHttpsResponse(imageUrl, accept: 'image/*');
        final responseType = response?.headers.value(Headers.contentTypeHeader);
        final imageMime = responseType?.split(';').first.trim().toLowerCase();
        final imageBody = response?.data;
        if (response?.statusCode == 200 &&
            imageMime != null &&
            const {
              'image/jpeg',
              'image/png',
              'image/webp',
            }.contains(imageMime) &&
            imageBody != null) {
          final imageBytes = await _readBounded(
            imageBody,
            maximumBytes: _imageLimit,
          );
          if (imageBytes != null && imageBytes.isNotEmpty) {
            embeddedImage =
                'data:$imageMime;base64,'
                '${base64Encode(imageBytes)}';
          }
        } else {
          await _cancelBody(imageBody);
        }
      } on DioException {
        embeddedImage = null;
      }
    }

    if ((title == null || title.isEmpty) &&
        (description == null || description.isEmpty) &&
        embeddedImage == null) {
      return const LinkPreviewResult();
    }

    final imageData = embeddedImage == null
        ? null
        : <String, Object?>{'imageUrl': embeddedImage};
    final preview = <String, Object?>{
      'url': uri.toString(),
      if (title case final titleText? when titleText.isNotEmpty)
        'title': _truncate(titleText, 120),
      if (description case final descriptionText?
          when descriptionText.isNotEmpty)
        'description': _truncate(descriptionText, 200),
      ...?imageData,
    };
    final previewJson = _encodePreview(preview);
    if (previewJson == null) return const LinkPreviewResult();

    await _writeCachedPreview(uri.toString(), preview);
    return LinkPreviewResult(previewJson: previewJson);
  }

  Future<Response<ResponseBody>?> _getHttpsResponse(
    Uri initialUri, {
    required String accept,
  }) async {
    var uri = initialUri;
    for (var redirects = 0; redirects <= _maxRedirects; redirects++) {
      if (uri.scheme != 'https' ||
          uri.host.isEmpty ||
          uri.userInfo.isNotEmpty) {
        return null;
      }
      final response = await _dio.getUri<ResponseBody>(
        uri,
        options: Options(
          responseType: ResponseType.stream,
          followRedirects: false,
          maxRedirects: 0,
          validateStatus: (status) => status != null,
          headers: {
            'Accept': accept,
            'User-Agent': 'Mozilla/5.0 (Mobile; Voxora/1.0)',
          },
        ),
      );
      final status = response.statusCode ?? 0;
      if (status < 300 || status > 399) return response;
      final location = response.headers.value('location');
      if (location == null || redirects == _maxRedirects) {
        await _cancelBody(response.data);
        return null;
      }
      final redirectUri = Uri.tryParse(location);
      if (redirectUri == null) {
        await _cancelBody(response.data);
        return null;
      }
      try {
        uri = uri.resolveUri(redirectUri);
      } on FormatException {
        await _cancelBody(response.data);
        return null;
      }
      await _cancelBody(response.data);
    }
    return null;
  }

  Future<Uint8List?> _readBounded(
    ResponseBody body, {
    required int maximumBytes,
    bool allowTruncation = false,
  }) async {
    final chunks = BytesBuilder(copy: false);
    final iterator = StreamIterator<List<int>>(body.stream);
    try {
      while (await iterator.moveNext()) {
        final chunk = iterator.current;
        final remaining = maximumBytes - chunks.length;
        if (chunk.length > remaining) {
          if (!allowTruncation) return null;
          if (remaining > 0) chunks.add(chunk.sublist(0, remaining));
          return chunks.takeBytes();
        }
        chunks.add(chunk);
      }
    } finally {
      await iterator.cancel();
    }
    return chunks.takeBytes();
  }

  Future<void> _cancelBody(ResponseBody? body) async {
    if (body == null) return;
    await StreamIterator<List<int>>(body.stream).cancel();
  }

  Future<Map<String, Object?>?> _readCachedPreview(String url) async {
    final rows = await database()
        .customSelect(
          'SELECT url, title, description, imageUrl '
          'FROM link_previews WHERE url = ? LIMIT 1',
          variables: [Variable.withString(url)],
        )
        .get();
    if (rows.isEmpty) return null;
    final row = rows.first;
    return {
      'url': row.read<String>('url'),
      'title': row.readNullable<String>('title'),
      'description': row.readNullable<String>('description'),
      'imageUrl': row.readNullable<String>('imageUrl'),
    };
  }

  Future<void> _writeCachedPreview(
    String url,
    Map<String, Object?> preview,
  ) async {
    await database().customStatement(
      '''
      INSERT OR REPLACE INTO link_previews (
        url, title, description, imageUrl, fetchedAt
      ) VALUES (?, ?, ?, ?, ?)
      ''',
      [
        url,
        preview['title'],
        preview['description'],
        preview['imageUrl'],
        DateTime.now().toUtc().toIso8601String(),
      ],
    );
  }

  static String? _encodePreview(Map<String, Object?>? preview) {
    if (preview == null) return null;
    final url = preview['url'];
    if (url is! String || url.length > 2048) return null;
    final uri = Uri.tryParse(url);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      return null;
    }
    final title = preview['title'];
    final description = preview['description'];
    final imageUrl = preview['imageUrl'];
    final safePreview = <String, Object?>{
      'url': uri.toString(),
      if (title is String && title.isNotEmpty) 'title': _truncate(title, 120),
      if (description is String && description.isNotEmpty)
        'description': _truncate(description, 200),
      if (imageUrl is String &&
          imageUrl.length <= 35000 &&
          RegExp(
            r'^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$',
            caseSensitive: false,
          ).hasMatch(imageUrl))
        'imageUrl': imageUrl,
    };
    if (safePreview.length == 1) return null;
    return jsonEncode(safePreview);
  }

  static Uri? _firstHttpsUri(String text) {
    final match = RegExp(
      r'https://[^\s<>"{}|\\^`]+',
      caseSensitive: false,
    ).firstMatch(text);
    if (match == null) return null;
    final rawUrl = match.group(0)!.replaceFirst(RegExp(r'[.,;:?!)\]]+$'), '');
    if (rawUrl.isEmpty || rawUrl.length > 2048) return null;
    final uri = Uri.tryParse(rawUrl);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      return null;
    }
    return uri;
  }

  static Uri? _resolveHttpsImageUri(String? rawImage, Uri baseUri) {
    if (rawImage == null || rawImage.isEmpty) return null;
    final uri = Uri.tryParse(rawImage);
    if (uri == null) return null;
    final resolved = baseUri.resolveUri(uri);
    if (resolved.scheme != 'https' ||
        resolved.host.isEmpty ||
        resolved.userInfo.isNotEmpty) {
      return null;
    }
    return resolved;
  }

  static String? _firstMetaContent(
    String html,
    List<(String, String)> candidates,
  ) {
    final tags = RegExp(
      r'<meta\b[^>]*>',
      caseSensitive: false,
    ).allMatches(html);
    for (final (attribute, expectedValue) in candidates) {
      for (final tag in tags) {
        final attributes = _attributes(tag.group(0)!);
        final content = attributes['content'];
        if (content == null || content.isEmpty) continue;
        if (attributes[attribute]?.toLowerCase() == expectedValue) {
          final cleaned = _cleanHtmlText(content);
          if (cleaned.isNotEmpty) return cleaned;
        }
      }
    }
    return null;
  }

  static Map<String, String> _attributes(String tag) {
    final attributes = <String, String>{};
    final pattern = RegExp(
      r"""([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""",
    );
    for (final match in pattern.allMatches(tag)) {
      final value = match.group(2) ?? match.group(3) ?? match.group(4);
      if (value != null) {
        attributes[match.group(1)!.toLowerCase()] = value;
      }
    }
    return attributes;
  }

  static String? _documentTitle(String html) {
    final match = RegExp(
      r'<title\b[^>]*>(.*?)</title\s*>',
      caseSensitive: false,
      dotAll: true,
    ).firstMatch(html);
    if (match == null) return null;
    return _cleanHtmlText(match.group(1)!.replaceAll(RegExp(r'<[^>]+>'), ''));
  }

  static String _cleanHtmlText(String value) => _decodeHtmlEntities(
    value.replaceAll(RegExp(r'<[^>]+>'), '').replaceAll(RegExp(r'\s+'), ' '),
  ).trim();

  static String _decodeHtmlEntities(String value) {
    const namedEntities = {
      'amp': '&',
      'lt': '<',
      'gt': '>',
      'quot': '"',
      'apos': "'",
      '#39': "'",
    };
    return value.replaceAllMapped(
      RegExp(
        r'&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|#39);',
        caseSensitive: false,
      ),
      (match) {
        final entity = match.group(1)!;
        final named = namedEntities[entity.toLowerCase()];
        if (named != null) return named;
        final isHex = entity.toLowerCase().startsWith('#x');
        final codePoint = int.tryParse(
          entity.substring(isHex ? 2 : 1),
          radix: isHex ? 16 : 10,
        );
        if (codePoint == null ||
            codePoint <= 0 ||
            codePoint > 0x10ffff ||
            (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
          return '';
        }
        return String.fromCharCode(codePoint);
      },
    );
  }

  static String _truncate(String value, int maximumLength) {
    if (value.length <= maximumLength) return value;
    return '${value.substring(0, maximumLength - 3)}...';
  }
}
