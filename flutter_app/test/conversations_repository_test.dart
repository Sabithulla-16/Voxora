import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/services/account_database.dart';

void main() {
  test(
    'joins contacts, orders conversations, and searches local fields',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      try {
        await database.customSelect('SELECT id FROM migrations').get();
        await database.customStatement('''
        INSERT INTO contacts (
          id, name, phoneNumber, avatarInitials, avatarKind, avatarValue,
          isOnline, createdAt
        ) VALUES (
          'contact-1', 'Ada Lovelace', '+91 8400 123456', 'AL', 'initial',
          '#D97757', 0, '2026-03-01T10:00:00Z'
        )
      ''');
        await database.customStatement('''
        INSERT INTO conversations (
          id, name, phoneNumber, lastMessage, lastMessageTime, rawTimestamp,
          unreadCount, isOutgoing, deliveryStatus, isMuted, isOnline
        ) VALUES (
          'conversation-1', '+91 8400 123456', '918400123456',
          'A local note', '10:42 AM', 200, 3, 1, 'read', 1, 1
        )
      ''');
        await database.customStatement('''
        INSERT INTO conversations (
          id, name, phoneNumber, lastMessage, lastMessageTime, rawTimestamp,
          unreadCount, isOutgoing, deliveryStatus
        ) VALUES (
          'conversation-2', '+91 98765 43210', '+91 98765 43210',
          'Second message', 'Yesterday', 100, 0, 0, 'sent'
        )
      ''');

        final repository = SqliteConversationsRepository(() => database);
        final conversations = await repository.getConversations();
        expect(conversations.map((conversation) => conversation.id), [
          'conversation-1',
          'conversation-2',
        ]);
        expect(conversations.first.name, 'Ada Lovelace');
        expect(conversations.first.avatarInitials, 'AL');
        expect(conversations.first.isOnline, isTrue);
        expect(conversations.first.isMuted, isTrue);
        expect(conversations.first.unreadCount, 3);
        expect(conversations.first.deliveryStatus, 'read');

        expect(
          (await repository.searchConversations('ada')).single.id,
          'conversation-1',
        );
        expect(
          (await repository.searchConversations('local note')).single.id,
          'conversation-1',
        );
        expect(
          (await repository.searchConversations('9876543210')).single.id,
          'conversation-2',
        );
        expect(
          (await repository.findByPhoneNumber('+1 98765 43210'))?.id,
          'conversation-2',
        );
        expect(await repository.findByPhoneNumber('not a number'), isNull);

        await repository.markAsRead('conversation-1');
        expect((await repository.getConversations()).first.unreadCount, 0);
      } finally {
        await database.close();
      }
    },
  );
}
