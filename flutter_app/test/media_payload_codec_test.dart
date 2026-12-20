import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/services/messaging/media_payload_codec.dart';
import 'package:voxora/services/messaging/message_payload_codec.dart';

void main() {
  test('round-trips an existing Voxora media message payload', () {
    final media = {
      'mediaId': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'key': base64Encode(List<int>.filled(32, 1)),
      'iv': base64Encode(List<int>.filled(12, 2)),
      'mime': 'image/jpeg',
      'size': 25,
      'fileName': 'photo.jpg',
      'sha256': List<String>.filled(64, 'a').join(),
      'kind': 'image',
    };

    final encoded = MessagePayloadCodec.encodeMedia('caption', media);
    final decoded = MessagePayloadCodec.decode(encoded);
    final parsed = MediaPayloadCodec.parse(decoded.mediaPayload);

    expect(decoded.type, 'media');
    expect(decoded.text, 'caption');
    expect(parsed.mediaId, media['mediaId']);
    expect(parsed.key, media['key']);
    expect(parsed.kind, 'image');
  });

  test('rejects invalid key material and path-like filenames', () {
    final valid = <String, Object?>{
      'mediaId': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'key': base64Encode(List<int>.filled(32, 1)),
      'iv': base64Encode(List<int>.filled(12, 2)),
      'mime': 'application/pdf',
      'size': 25,
      'fileName': 'report.pdf',
      'sha256': List<String>.filled(64, 'a').join(),
      'kind': 'document',
    };

    expect(
      () => MediaPayloadCodec.parse({
        ...valid,
        'key': base64Encode([1, 2]),
      }),
      throwsFormatException,
    );
    expect(
      () => MediaPayloadCodec.parse({...valid, 'fileName': '../report.pdf'}),
      throwsFormatException,
    );
  });

  test('rejects media exceeding the backend kind limit', () {
    final image = {
      'mediaId': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'key': base64Encode(List<int>.filled(32, 1)),
      'iv': base64Encode(List<int>.filled(12, 2)),
      'mime': 'image/jpeg',
      'size': 1536 * 1024 + 1,
      'fileName': 'photo.jpg',
      'sha256': List<String>.filled(64, 'a').join(),
      'kind': 'image',
    };

    expect(() => MediaPayloadCodec.parse(image), throwsFormatException);
  });
}
