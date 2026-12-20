import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/services/messaging/message_payload_codec.dart';

void main() {
  test('matches the existing Base64 JSON text payload, including Unicode', () {
    const text = 'Hello 🌍';
    const ciphertext = 'eyJ0ZXh0IjoiSGVsbG8g8J+MjSIsInR5cGUiOiJ0ZXh0In0=';

    expect(MessagePayloadCodec.encodeText(text), ciphertext);
    final decoded = MessagePayloadCodec.decode(ciphertext);
    expect(decoded.text, text);
    expect(decoded.type, 'text');
  });

  test('rejects decoded JSON without a text field', () {
    final ciphertext = base64.encode(utf8.encode('{"type":"image"}'));

    expect(() => MessagePayloadCodec.decode(ciphertext), throwsFormatException);
  });

  test('round-trips safe link preview data with the text payload', () {
    const preview =
        '{"url":"https://example.com/story","title":"A story",'
        '"description":"Preview text"}';
    final ciphertext = MessagePayloadCodec.encodeText(
      'Read this',
      linkPreviewJson: preview,
    );
    final decoded = MessagePayloadCodec.decode(ciphertext);

    expect(decoded.text, 'Read this');
    expect(jsonDecode(decoded.linkPreviewJson!) as Map<String, dynamic>, {
      'url': 'https://example.com/story',
      'title': 'A story',
      'description': 'Preview text',
    });
  });

  test('rejects unsafe link previews from outbound payloads', () {
    expect(
      () => MessagePayloadCodec.encodeText(
        'Do not fetch this',
        linkPreviewJson: '{"url":"http://example.com"}',
      ),
      throwsFormatException,
    );
  });
}
