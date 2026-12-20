import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/media_viewer_screen.dart';
import 'package:voxora/services/account_database.dart';

void main() {
  testWidgets('opens the selected image and swipes within its conversation', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    for (final item in [
      ('photo-new', '2026-01-02T00:00:00.000Z'),
      ('photo-old', '2026-01-01T00:00:00.000Z'),
    ]) {
      await database.customStatement(
        '''
        INSERT INTO attachments (
          id, messageId, conversationId, kind, mime, fileName, sizeBytes,
          thumbBase64, status, createdAt
        ) VALUES (?, ?, ?, 'image', 'image/jpeg', ?, 100, ?, 'remote', ?)
        ''',
        [
          item.$1,
          'message-${item.$1}',
          _conversation.id,
          '${item.$1}.jpg',
          'bm90LWltYWdl',
          item.$2,
        ],
      );
    }

    await tester.pumpWidget(
      MaterialApp(
        home: MediaViewerScreen(
          arguments: const MediaViewerArguments(
            conversation: _conversation,
            attachmentId: 'photo-old',
          ),
          repository: SqliteAttachmentsRepository(() => database),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('photo-old.jpg'), findsOneWidget);
    expect(find.text('2 of 2'), findsOneWidget);
    await tester.fling(find.byType(PageView), const Offset(600, 0), 1200);
    await tester.pumpAndSettle();
    expect(find.text('photo-new.jpg'), findsOneWidget);
    expect(find.text('1 of 2'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });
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
