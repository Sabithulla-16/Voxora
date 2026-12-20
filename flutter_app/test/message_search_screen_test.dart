import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/message_search_screen.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/services/account_database.dart';

void main() {
  testWidgets('debounces conversation search and returns a selected message', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repository = SqliteMessagesRepository(() => database);
    final message = await repository.addMessage(
      const LocalMessage(
        id: 'search-result',
        conversationId: 'conv_1234567890',
        senderNumber: 'me',
        type: 'text',
        body: 'A searchable phrase',
        createdAt: '2026-03-01T10:00:00.000Z',
        status: 'sent',
      ),
    );
    LocalMessage? selectedMessage;

    await tester.pumpWidget(
      MaterialApp(
        home: MessageSearchScreen(
          conversation: const ConversationSummary(
            id: 'conv_1234567890',
            name: 'Ada Lovelace',
            phoneNumber: '+91 12345 67890',
            lastMessage: '',
            lastMessageTime: '',
            rawTimestamp: 0,
            unreadCount: 0,
            isOutgoing: false,
            deliveryStatus: '',
          ),
          repository: repository,
          onResultSelected: (result) => selectedMessage = result,
        ),
      ),
    );

    await tester.enterText(find.byType(TextField), 'searchable');
    await tester.pump(const Duration(milliseconds: 301));
    await tester.pumpAndSettle();
    expect(find.text('A searchable phrase'), findsOneWidget);

    await tester.tap(find.byType(ListTile));
    expect(selectedMessage?.id, message.id);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });
}
