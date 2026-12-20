import 'dart:convert';

import '../../features/chats/attachments_repository.dart';

class MediaWirePayload {
  const MediaWirePayload({
    required this.mediaId,
    required this.key,
    required this.iv,
    required this.mime,
    required this.size,
    required this.fileName,
    required this.sha256,
    required this.kind,
    this.width,
    this.height,
    this.durationMs,
    this.waveform,
    this.thumb,
  });

  final String mediaId;
  final String key;
  final String iv;
  final String mime;
  final int size;
  final String fileName;
  final String sha256;
  final String kind;
  final int? width;
  final int? height;
  final int? durationMs;
  final List<double>? waveform;
  final String? thumb;

  Map<String, Object?> toJson() => {
    'mediaId': mediaId,
    'key': key,
    'iv': iv,
    'mime': mime,
    'size': size,
    'fileName': fileName,
    'sha256': sha256,
    'kind': kind,
    if (width != null) 'width': width,
    if (height != null) 'height': height,
    if (durationMs != null) 'durationMs': durationMs,
    if (waveform != null) 'waveform': waveform,
    if (thumb != null) 'thumb': thumb,
  };
}

abstract final class MediaPayloadCodec {
  static const _uuidPattern =
      r'^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
  static const _hashPattern = r'^[0-9a-f]{64}$';
  static final _safeThumbnailPattern = RegExp(
    r'^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$',
    caseSensitive: false,
  );

  static MediaWirePayload parse(Object? value) {
    if (value is! Map) {
      throw const FormatException('Media payload must be an object.');
    }

    final mediaId = _string(value, 'mediaId');
    final key = _string(value, 'key');
    final iv = _string(value, 'iv');
    final mime = _string(value, 'mime');
    final fileName = _string(value, 'fileName');
    final sha256 = _string(value, 'sha256').toLowerCase();
    final size = _positiveInt(value['size'], 'size');
    final kind = _validatedKind(value['kind'], mime, fileName);
    final sizeLimit = switch (kind) {
      'image' => 1536 * 1024,
      'document' => 10 * 1024 * 1024,
      'voice' => 2 * 1024 * 1024,
      _ => 0,
    };

    if (!RegExp(_uuidPattern, caseSensitive: false).hasMatch(mediaId)) {
      throw const FormatException('Media ID is invalid.');
    }
    if (mime.startsWith('video/') || size > sizeLimit) {
      throw const FormatException('Media size or file type is not supported.');
    }
    if (base64.decode(key).length != 32 || base64.decode(iv).length != 12) {
      throw const FormatException('Media encryption metadata is invalid.');
    }
    if (!RegExp(_hashPattern).hasMatch(sha256)) {
      throw const FormatException('Media checksum is invalid.');
    }
    if (fileName.length > 255 || safeFileName(fileName) != fileName) {
      throw const FormatException('Media file name is invalid.');
    }
    if (mime.length > 128 || !mime.contains('/')) {
      throw const FormatException('Media MIME type is invalid.');
    }

    final width = _optionalPositiveInt(value['width'], 'width');
    final height = _optionalPositiveInt(value['height'], 'height');
    final durationMs = _optionalPositiveInt(value['durationMs'], 'durationMs');
    final waveform = _waveform(value['waveform']);
    final thumb = value['thumb'];
    if (thumb != null &&
        (thumb is! String ||
            thumb.length > 32000 ||
            !_safeThumbnailPattern.hasMatch(thumb))) {
      throw const FormatException('Media thumbnail is invalid.');
    }

    return MediaWirePayload(
      mediaId: mediaId,
      key: key,
      iv: iv,
      mime: mime,
      size: size,
      fileName: fileName,
      sha256: sha256,
      kind: kind,
      width: width,
      height: height,
      durationMs: durationMs,
      waveform: waveform,
      thumb: thumb as String?,
    );
  }

  static MediaWirePayload fromAttachment(LocalAttachment attachment) {
    final keyRef = attachment.keyRef;
    if (keyRef == null) {
      throw const FormatException('Media encryption key is unavailable.');
    }
    final decoded = jsonDecode(keyRef);
    if (decoded is! Map) {
      throw const FormatException(
        'Stored media encryption metadata is invalid.',
      );
    }
    final mediaId = attachment.remoteId;
    if (mediaId == null) {
      throw const FormatException('Media upload identifier is missing.');
    }
    return parse({
      'mediaId': mediaId,
      'key': decoded['key'],
      'iv': decoded['iv'],
      'mime': attachment.mime,
      'size': attachment.sizeBytes,
      'width': attachment.width,
      'height': attachment.height,
      'durationMs': attachment.durationMs,
      'waveform': attachment.waveform,
      'fileName': attachment.fileName,
      'sha256': decoded['sha256'],
      'thumb': attachment.thumbBase64,
      'kind': attachment.kind,
    });
  }

  static String encodeKeyReference(MediaWirePayload payload) => jsonEncode({
    'key': payload.key,
    'iv': payload.iv,
    'sha256': payload.sha256,
  });

  static String _string(Map value, String key) {
    final result = value[key];
    if (result is! String || result.isEmpty) {
      throw FormatException('Media field "$key" is invalid.');
    }
    return result;
  }

  static int _positiveInt(Object? value, String field) {
    if (value is! num || value <= 0 || value % 1 != 0) {
      throw FormatException('Media field "$field" is invalid.');
    }
    return value.toInt();
  }

  static int? _optionalPositiveInt(Object? value, String field) {
    if (value == null) return null;
    return _positiveInt(value, field);
  }

  static String _validatedKind(Object? rawKind, String mime, String fileName) {
    if (rawKind == 'image' || rawKind == 'document' || rawKind == 'voice') {
      return rawKind as String;
    }
    if (rawKind != null) {
      throw const FormatException('Media kind is invalid.');
    }
    if (mime.startsWith('audio/') ||
        RegExp(
          r'\.(m4a|aac|mp3|ogg|wav)$',
          caseSensitive: false,
        ).hasMatch(fileName)) {
      return 'voice';
    }
    if (mime.startsWith('image/') ||
        RegExp(
          r'\.(jpg|jpeg|png|webp|gif|bmp|heic)$',
          caseSensitive: false,
        ).hasMatch(fileName)) {
      return 'image';
    }
    return 'document';
  }

  static List<double>? _waveform(Object? value) {
    if (value == null) return null;
    if (value is! List ||
        value.length > 256 ||
        value.any((item) => item is! num)) {
      throw const FormatException('Media waveform is invalid.');
    }
    return value.cast<num>().map((item) => item.toDouble()).toList();
  }

  static String safeFileName(String fileName) =>
      fileName.replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '_');
}
