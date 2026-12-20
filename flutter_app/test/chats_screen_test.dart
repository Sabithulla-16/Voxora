import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/chats_screen.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  testWidgets('shows local conversation details and filters search results', (
    tester,
  ) async {
    final repository = _MemoryConversationsRepository([
      const ConversationSummary(
        id: 'conversation-1',
        name: 'Ada Lovelace',
        phoneNumber: '+91 8400 123456',
        avatarInitials: 'AL',
        isOnline: true,
        isMuted: true,
        lastMessage: 'A local note',
        lastMessageTime: '10:42 AM',
        rawTimestamp: 200,
        unreadCount: 3,
        isOutgoing: true,
        deliveryStatus: 'read',
      ),
    ]);

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: ChatsScreen(
          repository: repository,
          onConversationPressed: (_) async {},
          onStartConversation: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Messages'), findsOneWidget);
    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('A local note'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    expect(find.byIcon(Icons.done_all_rounded), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'missing');
    await tester.pump(const Duration(milliseconds: 250));
    await tester.pumpAndSettle();

    expect(find.text('No conversations matching "missing".'), findsOneWidget);
    expect(find.text('Ada Lovelace'), findsNothing);
  });
}

class _MemoryConversationsRepository implements ConversationsRepository {
  _MemoryConversationsRepository(this.conversations);

  final List<ConversationSummary> conversations;

  @override
  Future<List<ConversationSummary>> getConversations() async => conversations;

  @override
  Future<List<ConversationSummary>> searchConversations(String query) async {
    final normalizedQuery = query.toLowerCase();
    return conversations
        .where(
          (conversation) =>
              conversation.name.toLowerCase().contains(normalizedQuery) ||
              conversation.lastMessage.toLowerCase().contains(normalizedQuery),
        )
        .toList();
  }

  @override
  Future<ConversationSummary?> findByPhoneNumber(String phoneNumber) async =>
      null;

  @override
  Future<void> markAsRead(String conversationId) async {}

  @override
  Future<void> updateLastMessage({
    required String conversationId,
    required String name,
    required String phoneNumber,
    required String message,
    required String status,
    required int timestamp,
    required bool isOutgoing,
    required bool incrementUnread,
  }) async {}

  @override
  Future<void> updateDeliveryStatus(
    String conversationId,
    String status,
  ) async {}
}
