import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/shared_media_screen.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  testWidgets('lists shared photos and documents for the conversation', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    await _insertAttachment(
      database,
      id: 'photo-1',
      kind: 'image',
      mime: 'image/jpeg',
      fileName: 'photo.jpg',
      sizeBytes: 2048,
    );
    await _insertAttachment(
      database,
      id: 'document-1',
      kind: 'document',
      mime: 'application/pdf',
      fileName: 'notes.pdf',
      sizeBytes: 4096,
    );
    LocalAttachment? openedPhoto;
    LocalAttachment? openedDocument;

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: SharedMediaScreen(
          conversation: _conversation,
          repository: SqliteAttachmentsRepository(() => database),
          onOpenPhoto: (attachment) => openedPhoto = attachment,
          onOpenDocument: (attachment) => openedDocument = attachment,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Photos (1)'), findsOneWidget);
    expect(find.text('Documents (1)'), findsOneWidget);
    expect(find.text('Ada Lovelace · 6.0 KB total'), findsOneWidget);
    expect(find.byIcon(Icons.image_outlined), findsOneWidget);
    await tester.tap(find.byIcon(Icons.image_outlined));
    expect(openedPhoto?.id, 'photo-1');

    await tester.tap(find.text('Documents (1)'));
    await tester.pumpAndSettle();
    expect(find.text('notes.pdf'), findsOneWidget);
    expect(find.text('4.0 KB · Cloud'), findsOneWidget);
    await tester.tap(find.text('notes.pdf'));
    expect(openedDocument?.id, 'document-1');

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('shows an empty state when no attachments are saved', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: SharedMediaScreen(
          conversation: _conversation,
          repository: SqliteAttachmentsRepository(() => database),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('No shared photos yet'), findsOneWidget);
    expect(find.text('No shared documents yet'), findsNothing);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });
}

Future<void> _insertAttachment(
  VoxoraDatabase database, {
  required String id,
  required String kind,
  required String mime,
  required String fileName,
  required int sizeBytes,
}) {
  return database.customStatement(
    '''
    INSERT INTO attachments (
      id, messageId, conversationId, kind, mime, fileName, sizeBytes,
      status, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'remote', ?)
    ''',
    [
      id,
      'message-$id',
      _conversation.id,
      kind,
      mime,
      fileName,
      sizeBytes,
      DateTime.now().toUtc().toIso8601String(),
    ],
  );
}

const _conversation = ConversationSummary(
  id: 'conv_1234567890',
  name: 'Ada Lovelace',
  phoneNumber: '+91 12345 67890',
  lastMessage: '',
  lastMessageTime: '',
  rawTimestamp: 0,
  unreadCount: 0,
  isOutgoing: false,
  deliveryStatus: 'delivered',
);
