import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

class LinkPreviewCard extends StatelessWidget {
  const LinkPreviewCard({required this.previewJson, super.key});

  final String? previewJson;

  @override
  Widget build(BuildContext context) {
    final preview = _PreviewData.parse(previewJson);
    if (preview == null) return const SizedBox.shrink();
    final colors = Theme.of(context).colorScheme;

    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Material(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(12),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => _openUrl(context, preview.url),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (preview.imageBytes != null)
                Image.memory(
                  preview.imageBytes!,
                  height: 132,
                  fit: BoxFit.cover,
                  errorBuilder: (context, error, stackTrace) =>
                      const SizedBox.shrink(),
                ),
              Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      preview.domain,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(
                        context,
                      ).textTheme.labelSmall?.copyWith(color: colors.secondary),
                    ),
                    if (preview.title != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        preview.title!,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                    if (preview.description != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        preview.description!,
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openUrl(BuildContext context, Uri url) async {
    try {
      final opened = await launchUrl(url, mode: LaunchMode.externalApplication);
      if (!opened && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open this link.')),
        );
      }
    } on PlatformException {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open this link.')),
        );
      }
    }
  }
}

class _PreviewData {
  const _PreviewData({
    required this.url,
    required this.domain,
    this.title,
    this.description,
    this.imageBytes,
  });

  final Uri url;
  final String domain;
  final String? title;
  final String? description;
  final Uint8List? imageBytes;

  static _PreviewData? parse(String? json) {
    if (json == null) return null;
    try {
      final decoded = jsonDecode(json);
      if (decoded is! Map<String, dynamic>) return null;
      final rawUrl = decoded['url'];
      if (rawUrl is! String) return null;
      final url = Uri.tryParse(rawUrl);
      if (url == null ||
          url.scheme != 'https' ||
          url.host.isEmpty ||
          url.userInfo.isNotEmpty) {
        return null;
      }

      Uint8List? imageBytes;
      final imageUrl = decoded['imageUrl'];
      if (imageUrl is String &&
          imageUrl.length <= 35000 &&
          RegExp(
            r'^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$',
            caseSensitive: false,
          ).hasMatch(imageUrl)) {
        final separator = imageUrl.indexOf(',');
        if (separator > 0) {
          try {
            imageBytes = base64Decode(imageUrl.substring(separator + 1));
          } on FormatException {
            imageBytes = null;
          }
        }
      }

      final title = decoded['title'];
      final description = decoded['description'];
      return _PreviewData(
        url: url,
        domain: url.host.replaceFirst(RegExp(r'^www\.'), ''),
        title: title is String && title.isNotEmpty
            ? (title.length > 120 ? title.substring(0, 120) : title)
            : null,
        description: description is String && description.isNotEmpty
            ? (description.length > 200
                  ? description.substring(0, 200)
                  : description)
            : null,
        imageBytes: imageBytes,
      );
    } on FormatException {
      return null;
    }
  }
}
