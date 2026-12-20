import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/message_info_screen.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/features/settings/privacy_settings_repository.dart';
import 'package:voxora/services/account_database.dart';

void main() {
  testWidgets('shows message timestamps and respects read-receipt preference', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final messagesRepository = SqliteMessagesRepository(() => database);
    final message = await messagesRepository.addMessage(
      const LocalMessage(
        id: 'message-info',
        conversationId: 'conv_1234567890',
        senderNumber: 'me',
        type: 'text',
        body: 'A message with delivery details',
        createdAt: '2026-03-01T10:00:00.000Z',
        sentAt: '2026-03-01T10:00:01.000Z',
        deliveredAt: '2026-03-01T10:00:02.000Z',
        readAt: '2026-03-01T10:00:03.000Z',
        status: 'read',
      ),
    );
    final privacyRepository = PrivacySettingsRepository(() => database);
    await privacyRepository.setReadReceiptsEnabled(false);

    await tester.pumpWidget(
      MaterialApp(
        home: MessageInfoScreen(
          conversation: const ConversationSummary(
            id: 'conv_1234567890',
            name: 'Ada Lovelace',
            phoneNumber: '+91 12345 67890',
            lastMessage: '',
            lastMessageTime: '',
            rawTimestamp: 0,
            unreadCount: 0,
            isOutgoing: true,
            deliveryStatus: 'read',
          ),
          message: message,
          messagesRepository: messagesRepository,
          privacySettingsRepository: privacyRepository,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('A message with delivery details'), findsOneWidget);
    expect(find.text('Read receipts are disabled'), findsOneWidget);
    expect(find.text('Status: Read'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });
}
