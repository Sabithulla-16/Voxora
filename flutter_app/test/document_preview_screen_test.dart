import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/features/chats/document_preview_screen.dart';

void main() {
  testWidgets('previews bounded local text documents', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: DocumentPreviewScreen(
          attachment: _attachment(fileName: 'notes.txt', localPath: 'local'),
          readFileLength: (_) async => 24,
          readFileText: (_) async => 'A local document\nSecond line',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('A local document\nSecond line'), findsOneWidget);
  });

  testWidgets('renders locally available PDFs with the PDF viewer', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: DocumentPreviewScreen(
          attachment: _attachment(
            fileName: 'report.pdf',
            localPath: 'file:///local/report.pdf',
          ),
          readFileLength: (_) async => 2048,
          readFileText: (_) async => fail('PDFs must not be read as text.'),
          buildPdfViewer: (path) =>
              Text('PDF viewer: $path', key: const ValueKey('pdf-viewer')),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('pdf-viewer')), findsOneWidget);
  });

  testWidgets('limits PDF previews to ten megabytes', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: DocumentPreviewScreen(
          attachment: _attachment(fileName: 'large.pdf', localPath: 'local'),
          readFileLength: (_) async => 10 * 1024 * 1024 + 1,
          buildPdfViewer: (_) => fail('Oversized PDFs must not be rendered.'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('PDF previews are limited to 10 MB.'), findsOneWidget);
  });

  testWidgets('clearly marks unsupported document preview types', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: DocumentPreviewScreen(
          attachment: _attachment(
            fileName: 'report.docx',
            localPath: 'C:\\local\\report.docx',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Preview for this document type is not available yet.'),
      findsOneWidget,
    );
  });

  testWidgets('limits local text previews to one megabyte', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: DocumentPreviewScreen(
          attachment: _attachment(fileName: 'large.txt', localPath: 'local'),
          readFileLength: (_) async => 1024 * 1024 + 1,
          readFileText: (_) async => fail('Oversized content must not load.'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Text previews are limited to 1 MB.'), findsOneWidget);
  });
}

LocalAttachment _attachment({
  required String fileName,
  required String? localPath,
}) {
  return LocalAttachment(
    id: 'attachment-1',
    messageId: 'message-1',
    conversationId: 'conv_1234567890',
    kind: 'document',
    mime: 'text/plain',
    fileName: fileName,
    sizeBytes: 32,
    status: localPath == null ? 'remote' : 'downloaded',
    createdAt: '2026-01-01T00:00:00.000Z',
    localPath: localPath,
  );
}
