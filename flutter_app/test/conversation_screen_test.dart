import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/link_preview_service.dart';
import 'package:voxora/features/chats/conversation_screen.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/messaging/message_transport.dart';
import 'package:voxora/theme/voxora_theme.dart';

import 'support/fake_message_transport.dart';

void main() {
  testWidgets('renders local message history and clears local unread count', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    final incomingAt = DateTime.now()
        .subtract(const Duration(minutes: 2))
        .toUtc()
        .toIso8601String();
    final outgoingAt = DateTime.now()
        .subtract(const Duration(minutes: 1))
        .toUtc()
        .toIso8601String();
    await database.customSelect('SELECT id FROM migrations').get();
    final conversationsRepository = SqliteConversationsRepository(
      () => database,
    );
    final transport = FakeMessageTransport(
      onMarkConversationAsRead: conversationsRepository.markAsRead,
    );
    final messagesRepository = SqliteMessagesRepository(() => database);
    LocalMessage? openedInfoMessage;
    LocalMessage? forwardedMessage;
    var openedSharedMedia = false;
    await database.customStatement('''
      INSERT INTO conversations (
        id, name, phoneNumber, lastMessage, lastMessageTime, rawTimestamp,
        unreadCount
      ) VALUES (
        'conv_1234567890', 'Ada Lovelace', '+91 12345 67890',
        'Hello back', '10:00 AM', 200, 2
      )
    ''');
    await database.customStatement('''
      INSERT INTO messages (
        id, conversationId, senderNumber, type, body, createdAt, status,
        isForwarded
      ) VALUES
        ('incoming', 'conv_1234567890', '+91 12345 67890', 'text',
         'Hello from Ada', '$incomingAt', 'delivered', 0),
        ('outgoing', 'conv_1234567890', 'me', 'text',
         'Hello back', '$outgoingAt', 'read', 1)
    ''');

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: ConversationScreen(
          conversation: const ConversationSummary(
            id: 'conv_1234567890',
            name: 'Ada Lovelace',
            phoneNumber: '+91 12345 67890',
            lastMessage: 'Hello back',
            lastMessageTime: '10:00 AM',
            rawTimestamp: 200,
            unreadCount: 2,
            isOutgoing: true,
            deliveryStatus: 'read',
          ),
          conversationsRepository: conversationsRepository,
          messagesRepository: messagesRepository,
          messageTransport: transport,
          linkPreviewService: _TestLinkPreviewGenerator(),
          onSearch: () => messagesRepository.getMessageById('incoming'),
          onMessageInfo: (message) => openedInfoMessage = message,
          onForwardMessage: (message) => forwardedMessage = message,
          onOpenSharedMedia: () => openedSharedMedia = true,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('Hello from Ada'), findsOneWidget);
    expect(find.text('Hello back'), findsOneWidget);
    expect(find.text('Forwarded'), findsOneWidget);
    expect(find.text('Today'), findsOneWidget);
    await tester.longPress(find.text('Hello from Ada'));
    expect(forwardedMessage?.id, 'incoming');
    await tester.tap(find.byTooltip('Shared media'));
    expect(openedSharedMedia, isTrue);
    transport.liveUpdatesController.add(
      const ConversationLiveUpdate(
        conversationId: 'conv_1234567890',
        isTyping: true,
      ),
    );
    await tester.pump();
    await tester.pump();
    expect(find.text('typing…'), findsOneWidget);
    await tester.tap(find.byTooltip('Message info'));
    expect(openedInfoMessage?.id, 'outgoing');
    await tester.tap(find.byTooltip('Search in conversation'));
    await tester.pumpAndSettle();
    expect(find.text('Hello from Ada'), findsOneWidget);
    expect(
      tester
          .widget<TextField>(
            find.byKey(const ValueKey('conversation.composer')),
          )
          .enabled,
      isTrue,
    );
    await tester.enterText(
      find.byKey(const ValueKey('conversation.composer')),
      'Read https://example.test/story',
    );
    await tester.testTextInput.receiveAction(TextInputAction.send);
    await tester.pumpAndSettle();
    expect(
      transport.sentMessages.single.body,
      'Read https://example.test/story',
    );
    expect(
      jsonDecode(transport.sentMessages.single.linkPreviewJson!)['title'],
      'A story',
    );
    expect(find.text('Read https://example.test/story'), findsOneWidget);
    final unread = await database
        .customSelect(
          "SELECT unreadCount FROM conversations WHERE id = 'conv_1234567890'",
        )
        .getSingle();
    expect(unread.read<int>('unreadCount'), 0);

    await tester.pumpWidget(const SizedBox.shrink());
    await transport.dispose();
    await database.close();
  });
}

class _TestLinkPreviewGenerator implements LinkPreviewGenerator {
  @override
  Future<LinkPreviewResult> getOrFetchPreview(
    String text, {
    required String recipientNumber,
  }) async => const LinkPreviewResult(
    previewJson: '{"url":"https://example.test/story","title":"A story"}',
  );
}
