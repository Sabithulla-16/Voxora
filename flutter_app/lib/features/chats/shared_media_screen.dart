import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

import 'attachments_repository.dart';
import 'conversations_repository.dart';

class SharedMediaScreen extends StatefulWidget {
  const SharedMediaScreen({
    required this.conversation,
    required this.repository,
    this.onOpenPhoto,
    this.onOpenDocument,
    super.key,
  });

  final ConversationSummary conversation;
  final AttachmentsRepository repository;
  final ValueChanged<LocalAttachment>? onOpenPhoto;
  final ValueChanged<LocalAttachment>? onOpenDocument;

  @override
  State<SharedMediaScreen> createState() => _SharedMediaScreenState();
}

class _SharedMediaScreenState extends State<SharedMediaScreen> {
  List<LocalAttachment> _attachments = const [];
  String? _error;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadAttachments();
  }

  Future<void> _loadAttachments() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final attachments = await widget.repository.getAttachmentsForConversation(
        widget.conversation.id,
      );
      if (!mounted) return;
      setState(() {
        _attachments = attachments;
        _isLoading = false;
      });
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
    final photos = _attachments.where((item) => item.kind == 'image').toList();
    final documents = _attachments
        .where((item) => item.kind == 'document')
        .toList();
    final totalBytes = _attachments.fold<int>(
      0,
      (total, item) => total + item.sizeBytes,
    );
    final colors = Theme.of(context).colorScheme;

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            'Shared media',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          bottom: TabBar(
            tabs: [
              Tab(text: 'Photos (${photos.length})'),
              Tab(text: 'Documents (${documents.length})'),
            ],
          ),
        ),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  '${widget.conversation.name} · ${_formatBytes(totalBytes)} total',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(
                    context,
                  ).textTheme.bodySmall?.copyWith(color: colors.secondary),
                ),
              ),
            ),
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                  ? _LoadError(message: _error!, onRetry: _loadAttachments)
                  : TabBarView(
                      children: [
                        _PhotoGrid(
                          attachments: photos,
                          onOpen: (attachment) {
                            final callback = widget.onOpenPhoto;
                            if (callback != null) {
                              callback(attachment);
                            } else {
                              _showPhoto(context, attachment);
                            }
                          },
                        ),
                        _DocumentList(
                          attachments: documents,
                          onOpen: (attachment) {
                            final callback = widget.onOpenDocument;
                            if (callback != null) {
                              callback(attachment);
                            } else {
                              _showDocumentDetails(context, attachment);
                            }
                          },
                        ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showPhoto(
    BuildContext context,
    LocalAttachment attachment,
  ) async {
    final image = _imageFor(attachment);
    if (image == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This photo is not available locally.')),
      );
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (context) => Dialog(
        insetPadding: const EdgeInsets.all(12),
        child: Stack(
          children: [
            InteractiveViewer(
              child: Center(
                child: Image(
                  image: image,
                  errorBuilder: (context, error, stackTrace) => const Padding(
                    padding: EdgeInsets.all(24),
                    child: Text('Could not open this photo.'),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 4,
              right: 4,
              child: IconButton(
                tooltip: 'Close photo',
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close_rounded),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showDocumentDetails(
    BuildContext context,
    LocalAttachment attachment,
  ) async {
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(attachment.fileName),
        content: Text(
          '${_formatBytes(attachment.sizeBytes)} · ${attachment.status}\n'
          'Document preview is not available yet.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }
}

class _PhotoGrid extends StatelessWidget {
  const _PhotoGrid({required this.attachments, required this.onOpen});

  final List<LocalAttachment> attachments;
  final ValueChanged<LocalAttachment> onOpen;

  @override
  Widget build(BuildContext context) {
    if (attachments.isEmpty) {
      return const _EmptyMedia(
        icon: Icons.photo_library_outlined,
        message: 'No shared photos yet',
      );
    }
    return GridView.builder(
      padding: const EdgeInsets.all(4),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        crossAxisSpacing: 4,
        mainAxisSpacing: 4,
      ),
      itemCount: attachments.length,
      itemBuilder: (context, index) {
        final attachment = attachments[index];
        final image = _imageFor(attachment);
        return InkWell(
          onTap: () => onOpen(attachment),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceContainerHighest,
            ),
            child: image == null
                ? const Center(child: Icon(Icons.image_outlined))
                : Image(
                    image: image,
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) =>
                        const Center(child: Icon(Icons.broken_image_outlined)),
                  ),
          ),
        );
      },
    );
  }
}

class _DocumentList extends StatelessWidget {
  const _DocumentList({required this.attachments, required this.onOpen});

  final List<LocalAttachment> attachments;
  final ValueChanged<LocalAttachment> onOpen;

  @override
  Widget build(BuildContext context) {
    if (attachments.isEmpty) {
      return const _EmptyMedia(
        icon: Icons.description_outlined,
        message: 'No shared documents yet',
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: attachments.length,
      separatorBuilder: (context, index) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final attachment = attachments[index];
        final extension = attachment.fileName.contains('.')
            ? attachment.fileName.split('.').last.toUpperCase()
            : 'FILE';
        return Card(
          child: ListTile(
            leading: CircleAvatar(
              child: Text(
                extension.length > 4 ? extension.substring(0, 4) : extension,
                style: Theme.of(context).textTheme.labelSmall,
              ),
            ),
            title: Text(
              attachment.fileName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: Text(
              '${_formatBytes(attachment.sizeBytes)} · ${_statusLabel(attachment.status)}',
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => onOpen(attachment),
          ),
        );
      },
    );
  }
}

class _EmptyMedia extends StatelessWidget {
  const _EmptyMedia({required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 44, color: colors.secondary),
          const SizedBox(height: 10),
          Text(message, style: TextStyle(color: colors.secondary)),
        ],
      ),
    );
  }
}

class _LoadError extends StatelessWidget {
  const _LoadError({required this.message, required this.onRetry});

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
            const Icon(Icons.error_outline_rounded, size: 36),
            const SizedBox(height: 12),
            const Text('Could not load shared media'),
            const SizedBox(height: 6),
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
    return FileImage(File(uri?.scheme == 'file' ? uri!.toFilePath() : path));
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

String _statusLabel(String status) => switch (status) {
  'downloaded' => 'Downloaded',
  'downloading' => 'Downloading',
  'uploading' => 'Uploading',
  'upload_failed' => 'Upload failed',
  'expired' => 'Expired',
  _ => 'Cloud',
};

String _formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  var amount = bytes.toDouble();
  var unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit++;
  }
  return '${amount.toStringAsFixed(1)} ${units[unit]}';
}
