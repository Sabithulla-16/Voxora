import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

import 'attachments_repository.dart';
import 'conversations_repository.dart';

class MediaViewerArguments {
  const MediaViewerArguments({
    required this.conversation,
    required this.attachmentId,
  });

  final ConversationSummary conversation;
  final String attachmentId;
}

class MediaViewerScreen extends StatefulWidget {
  const MediaViewerScreen({
    required this.arguments,
    required this.repository,
    super.key,
  });

  final MediaViewerArguments arguments;
  final AttachmentsRepository repository;

  @override
  State<MediaViewerScreen> createState() => _MediaViewerScreenState();
}

class _MediaViewerScreenState extends State<MediaViewerScreen> {
  final _pageController = PageController();
  List<LocalAttachment> _images = const [];
  int _currentIndex = 0;
  String? _error;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadImages();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _loadImages() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final attachments = await widget.repository.getAttachmentsForConversation(
        widget.arguments.conversation.id,
      );
      final images = attachments
          .where(
            (item) =>
                item.kind == 'image' &&
                (item.localPath?.isNotEmpty == true ||
                    item.thumbBase64?.isNotEmpty == true),
          )
          .toList(growable: false);
      final selectedIndex = images.indexWhere(
        (item) => item.id == widget.arguments.attachmentId,
      );
      if (!mounted) return;
      setState(() {
        _images = images;
        _currentIndex = selectedIndex < 0 ? 0 : selectedIndex;
        _isLoading = false;
      });
      if (_currentIndex > 0) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (_pageController.hasClients) {
            _pageController.jumpToPage(_currentIndex);
          }
        });
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final current = _images.isEmpty ? null : _images[_currentIndex];
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(
          current?.fileName ?? 'Photo',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? _ViewerError(message: _error!, onRetry: _loadImages)
          : _images.isEmpty
          ? const Center(
              child: Text(
                'No photos are available locally.',
                style: TextStyle(color: Colors.white70),
              ),
            )
          : Stack(
              children: [
                PageView.builder(
                  itemCount: _images.length,
                  controller: _pageController,
                  onPageChanged: (index) =>
                      setState(() => _currentIndex = index),
                  itemBuilder: (context, index) {
                    final image = _imageFor(_images[index]);
                    if (image == null) {
                      return const Center(
                        child: Icon(
                          Icons.broken_image_outlined,
                          color: Colors.white70,
                          size: 42,
                        ),
                      );
                    }
                    return InteractiveViewer(
                      panEnabled: false,
                      minScale: 1,
                      maxScale: 4,
                      child: Center(
                        child: Image(
                          image: image,
                          fit: BoxFit.contain,
                          errorBuilder: (context, error, stackTrace) =>
                              const Icon(
                                Icons.broken_image_outlined,
                                color: Colors.white70,
                                size: 42,
                              ),
                        ),
                      ),
                    );
                  },
                ),
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 20,
                  child: Center(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: colors.scrim.withValues(alpha: 0.6),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                        child: Text(
                          '${_currentIndex + 1} of ${_images.length}',
                          style: const TextStyle(color: Colors.white),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
    );
  }
}

class _ViewerError extends StatelessWidget {
  const _ViewerError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.error_outline_rounded,
              color: Colors.white70,
              size: 36,
            ),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Try again'),
            ),
          ],
        ),
      ),
    );
  }
}

ImageProvider<Object>? _imageFor(LocalAttachment attachment) {
  final path = attachment.localPath;
  if (path != null && path.isNotEmpty) {
    final uri = Uri.tryParse(path);
    final filePath = uri?.scheme == 'file' ? uri!.toFilePath() : path;
    return FileImage(File(filePath));
  }
  final thumbnail = attachment.thumbBase64;
  if (thumbnail == null || thumbnail.isEmpty) return null;
  try {
    final encoded = thumbnail.contains(',')
        ? thumbnail.substring(thumbnail.indexOf(',') + 1)
        : thumbnail;
    return MemoryImage(base64Decode(encoded));
  } on FormatException {
    return null;
  }
}
