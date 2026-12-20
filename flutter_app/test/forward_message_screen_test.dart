import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/forward_message_screen.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/features/contacts/contacts_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

import 'support/fake_message_transport.dart';

void main() {
  testWidgets('forwards text to a contact and marks it as forwarded', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    await database.customStatement(
      'INSERT INTO contacts (id, name, phoneNumber, createdAt) '
      'VALUES (?, ?, ?, ?)',
      [
        'contact-1',
        'Bea Recipient',
        '+91 12345 67890',
        DateTime.now().toUtc().toIso8601String(),
      ],
    );
    final transport = FakeMessageTransport();
    final screen = _forwardScreen(database, transport, _textMessage);
    await tester.pumpWidget(
      MaterialApp(theme: VoxoraTheme.light, home: screen),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Bea Recipient'));
    await tester.pumpAndSettle();

    expect(transport.sentMessages, hasLength(1));
    expect(transport.sentMessages.single.body, 'A message to forward');
    expect(transport.sentMessages.single.isForwarded, isTrue);

    await tester.pumpWidget(const SizedBox.shrink());
    await transport.dispose();
    await database.close();
  });

  testWidgets('requires a downloaded attachment before forwarding media', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    await database.customStatement(
      'INSERT INTO contacts (id, name, phoneNumber, createdAt) '
      'VALUES (?, ?, ?, ?)',
      [
        'contact-1',
        'Bea Recipient',
        '+91 12345 67890',
        DateTime.now().toUtc().toIso8601String(),
      ],
    );
    final transport = FakeMessageTransport();
    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: _forwardScreen(
          database,
          transport,
          const LocalMessage(
            id: 'media-message',
            conversationId: 'conv_0000000000',
            senderNumber: 'me',
            type: 'image',
            body: 'Photo attachment',
            createdAt: '2026-01-01T00:00:00.000Z',
            status: 'sent',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Download this photo or document before forwarding it.'),
      findsOneWidget,
    );
    final recipientTile = tester.widget<ListTile>(
      find.ancestor(
        of: find.text('Bea Recipient'),
        matching: find.byType(ListTile),
      ),
    );
    expect(recipientTile.enabled, isFalse);
    expect(transport.sentMessages, isEmpty);

    await tester.pumpWidget(const SizedBox.shrink());
    await transport.dispose();
    await database.close();
  });
}

Widget _forwardScreen(
  VoxoraDatabase database,
  FakeMessageTransport transport,
  LocalMessage message,
) {
  return ForwardMessageScreen(
    message: message,
    conversationsRepository: SqliteConversationsRepository(() => database),
    contactsRepository: SqliteContactsRepository(() => database),
    blockedContactsRepository: BlockedContactsRepository(
      database: () => database,
      api: HttpVoxoraApi(),
    ),
    messageTransport: transport,
  );
}

const _textMessage = LocalMessage(
  id: 'source-message',
  conversationId: 'conv_0000000000',
  senderNumber: 'me',
  type: 'text',
  body: 'A message to forward',
  createdAt: '2026-01-01T00:00:00.000Z',
  status: 'sent',
);
