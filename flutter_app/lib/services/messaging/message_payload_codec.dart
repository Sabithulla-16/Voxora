import 'dart:convert';

class DecodedMessagePayload {
  const DecodedMessagePayload({
    required this.text,
    required this.type,
    this.linkPreviewJson,
    this.mediaPayload,
  });

  final String text;
  final String type;
  final String? linkPreviewJson;
  final Map<String, Object?>? mediaPayload;
}

abstract final class MessagePayloadCodec {
  static String encodeText(String text, {String? linkPreviewJson}) {
    final payload = <String, Object?>{'text': text, 'type': 'text'};
    if (linkPreviewJson != null) {
      final decodedPreview = jsonDecode(linkPreviewJson);
      final preview = _validatedPreview(decodedPreview);
      if (preview == null) {
        throw const FormatException('Link preview data is invalid.');
      }
      payload['linkPreview'] = preview;
    }
    final json = jsonEncode(payload);
    return base64.encode(utf8.encode(json));
  }

  static String encodeMedia(String text, Map<String, Object?> mediaPayload) {
    final json = jsonEncode({
      'text': text,
      'type': 'media',
      'mediaPayload': mediaPayload,
    });
    return base64.encode(utf8.encode(json));
  }

  static DecodedMessagePayload decode(String ciphertext) {
    try {
      final json = utf8.decode(base64.decode(ciphertext));
      final decoded = jsonDecode(json);
      if (decoded is Map<String, dynamic> && decoded['text'] is String) {
        final preview = _validatedPreview(decoded['linkPreview']);
        final rawMediaPayload = decoded['mediaPayload'];
        final mediaPayload = rawMediaPayload is Map
            ? Map<String, Object?>.from(rawMediaPayload)
            : null;
        return DecodedMessagePayload(
          text: decoded['text'] as String,
          type: decoded['type'] is String ? decoded['type'] as String : 'text',
          linkPreviewJson: preview == null ? null : jsonEncode(preview),
          mediaPayload: mediaPayload,
        );
      }
    } on FormatException {
      return DecodedMessagePayload(text: ciphertext, type: 'text');
    }
    throw const FormatException('Unsupported message payload format.');
  }

  static Map<String, Object?>? _validatedPreview(Object? value) {
    if (value is! Map) return null;
    final preview = Map<String, Object?>.from(value);
    final url = preview['url'];
    if (url is! String || url.length > 2048) return null;
    final uri = Uri.tryParse(url);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      return null;
    }

    final result = <String, Object?>{'url': uri.toString()};
    final title = preview['title'];
    if (title is String && title.isNotEmpty) {
      result['title'] = title.length > 120 ? title.substring(0, 120) : title;
    }
    final description = preview['description'];
    if (description is String && description.isNotEmpty) {
      result['description'] = description.length > 200
          ? description.substring(0, 200)
          : description;
    }
    final imageUrl = preview['imageUrl'];
    if (imageUrl is String &&
        imageUrl.length <= 35000 &&
        RegExp(
          r'^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$',
          caseSensitive: false,
        ).hasMatch(imageUrl)) {
      result['imageUrl'] = imageUrl;
    }
    return result;
  }
}
