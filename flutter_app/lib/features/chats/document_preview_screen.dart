import 'dart:io';

import 'package:flutter/material.dart';
import 'package:pdfrx/pdfrx.dart';

import 'attachments_repository.dart';

typedef PdfPreviewBuilder = Widget Function(String path);

class DocumentPreviewScreen extends StatefulWidget {
  const DocumentPreviewScreen({
    required this.attachment,
    this.readFileLength,
    this.readFileText,
    this.buildPdfViewer,
    super.key,
  });

  final LocalAttachment attachment;
  final Future<int> Function(String path)? readFileLength;
  final Future<String> Function(String path)? readFileText;
  final PdfPreviewBuilder? buildPdfViewer;

  @override
  State<DocumentPreviewScreen> createState() => _DocumentPreviewScreenState();
}

class _DocumentPreviewScreenState extends State<DocumentPreviewScreen> {
  String? _text;
  String? _error;
  bool _isPdfDocument = false;
  bool _isLoading = true;
  bool _isTextDocument = false;

  @override
  void initState() {
    super.initState();
    _loadDocument();
  }

  Future<void> _loadDocument() async {
    setState(() {
      _isLoading = true;
      _error = null;
      _text = null;
    });
    final path = widget.attachment.localPath;
    if (path == null || path.isEmpty) {
      setState(() => _isLoading = false);
      return;
    }

    final extension = _extension(widget.attachment.fileName);
    final pdfDocument =
        extension == 'pdf' ||
        widget.attachment.mime.toLowerCase() == 'application/pdf';
    final textDocument = _textExtensions.contains(extension);
    if (!textDocument && !pdfDocument) {
      setState(() {
        _isPdfDocument = false;
        _isTextDocument = false;
        _isLoading = false;
      });
      return;
    }

    try {
      final fileSize = await (widget.readFileLength ?? _readFileLength)(path);
      final maximumSize = pdfDocument ? _maxPdfBytes : _maxTextBytes;
      if (fileSize > maximumSize) {
        if (!mounted) return;
        setState(() {
          _error = pdfDocument
              ? 'PDF previews are limited to 10 MB.'
              : 'Text previews are limited to 1 MB.';
          _isPdfDocument = pdfDocument;
          _isTextDocument = textDocument;
          _isLoading = false;
        });
        return;
      }
      if (pdfDocument) {
        if (!mounted) return;
        setState(() {
          _isPdfDocument = true;
          _isTextDocument = false;
          _isLoading = false;
        });
        return;
      }
      final contents = await (widget.readFileText ?? _readFileText)(path);
      if (!mounted) return;
      setState(() {
        _text = contents;
        _isPdfDocument = false;
        _isTextDocument = true;
        _isLoading = false;
      });
    } on FileSystemException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not read this file: ${error.message}';
        _isPdfDocument = pdfDocument;
        _isTextDocument = textDocument;
        _isLoading = false;
      });
    } on FormatException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'This file is not valid UTF-8 text: ${error.message}';
        _isPdfDocument = false;
        _isTextDocument = textDocument;
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final attachment = widget.attachment;
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          attachment.fileName,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: Column(
        children: [
          ListTile(
            leading: const Icon(Icons.description_outlined),
            title: Text(attachment.fileName),
            subtitle: Text(
              '${_formatBytes(attachment.sizeBytes)} · '
              '${_statusLabel(attachment.status)}',
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                ? _PreviewMessage(
                    icon: Icons.error_outline_rounded,
                    message: _error!,
                    color: colors.error,
                    onRetry: _loadDocument,
                  )
                : attachment.localPath == null || attachment.localPath!.isEmpty
                ? const _PreviewMessage(
                    icon: Icons.cloud_download_outlined,
                    message: 'Download this document to preview it.',
                  )
                : !_isTextDocument && !_isPdfDocument
                ? const _PreviewMessage(
                    icon: Icons.preview_outlined,
                    message:
                        'Preview for this document type is not available yet.',
                  )
                : _isPdfDocument
                ? widget.buildPdfViewer?.call(
                        _localFilePath(attachment.localPath!),
                      ) ??
                      PdfViewer.file(
                        _localFilePath(attachment.localPath!),
                        params: const PdfViewerParams(
                          maxImageBytesCachedOnMemory: 32 * 1024 * 1024,
                        ),
                      )
                : SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: SelectableText(
                      _text ?? '',
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        fontFamily: 'monospace',
                        height: 1.45,
                      ),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _PreviewMessage extends StatelessWidget {
  const _PreviewMessage({
    required this.icon,
    required this.message,
    this.color,
    this.onRetry,
  });

  final IconData icon;
  final String message;
  final Color? color;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final textColor = color ?? Theme.of(context).colorScheme.secondary;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 40, color: textColor),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Try again'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

const _maxTextBytes = 1024 * 1024;
const _maxPdfBytes = 10 * 1024 * 1024;
const _textExtensions = {
  'txt',
  'md',
  'json',
  'csv',
  'log',
  'xml',
  'html',
  'css',
};

File _fileFromPath(String path) {
  final uri = Uri.tryParse(path);
  return File(uri?.scheme == 'file' ? uri!.toFilePath() : path);
}

String _localFilePath(String path) {
  final uri = Uri.tryParse(path);
  return uri?.scheme == 'file' ? uri!.toFilePath() : path;
}

Future<int> _readFileLength(String path) => _fileFromPath(path).length();

Future<String> _readFileText(String path) => _fileFromPath(path).readAsString();

String _extension(String fileName) {
  final separator = fileName.lastIndexOf('.');
  return separator < 0 ? '' : fileName.substring(separator + 1).toLowerCase();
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
