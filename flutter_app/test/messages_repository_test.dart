import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/services/account_database.dart';

void main() {
  test('loads newest-first pages and continues before a message ID', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    try {
      await database.customSelect('SELECT id FROM migrations').get();
      await database.customStatement('''
        INSERT INTO messages (
          id, conversationId, senderNumber, type, body, createdAt, status,
          sentAt, deliveredAt, readAt, isForwarded, linkPreview
        ) VALUES
          ('message-1', 'conv_1234567890', '+91 11111 11111', 'text',
           'Oldest', '2026-03-01T10:00:00.000Z', 'delivered',
           '2026-03-01T10:00:01.000Z', '2026-03-01T10:00:02.000Z',
           '2026-03-01T10:00:03.000Z', 0, NULL),
          ('message-2', 'conv_1234567890', 'me', 'text',
           'Middle', '2026-03-01T11:00:00.000Z', 'read',
           '2026-03-01T11:00:01.000Z', NULL, '2026-03-01T11:00:02.000Z',
           1, '{"url":"https://example.test"}'),
          ('message-3', 'conv_1234567890', '+91 11111 11111', 'voice',
           'voice-path', '2026-03-01T12:00:00.000Z', 'sent',
           NULL, NULL, NULL, 0, NULL)
      ''');

      final repository = SqliteMessagesRepository(() => database);
      final page = await repository.getMessages('conv_1234567890', limit: 2);
      expect(page.map((message) => message.id), ['message-3', 'message-2']);
      expect(page.last.isForwarded, isTrue);
      expect(page.last.linkPreviewJson, '{"url":"https://example.test"}');

      final olderPage = await repository.getMessages(
        'conv_1234567890',
        limit: 2,
        before: 'message-2',
      );
      expect(olderPage.map((message) => message.id), ['message-1']);
      expect(olderPage.single.deliveredAt, '2026-03-01T10:00:02.000Z');
      expect(olderPage.single.readAt, '2026-03-01T10:00:03.000Z');
    } finally {
      await database.close();
    }
  });

  test(
    'searches text with literal wildcards and returns context around a result',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      try {
        await database.customSelect('SELECT id FROM migrations').get();
        await database.customStatement('''
          INSERT INTO messages (
            id, conversationId, senderNumber, type, body, createdAt, status
          ) VALUES
            ('search-1', 'conv_search', 'me', 'text', 'Needle at start',
             '2026-03-01T10:00:00.000Z', 'sent'),
            ('search-2', 'conv_search', 'me', 'text', '100 percent complete',
             '2026-03-01T11:00:00.000Z', 'sent'),
            ('search-3', 'conv_search', 'me', 'text', 'Middle needle',
             '2026-03-01T12:00:00.000Z', 'sent'),
            ('search-4', 'conv_search', 'me', 'text', '100% literal',
             '2026-03-01T13:00:00.000Z', 'sent'),
            ('search-5', 'conv_search', 'me', 'text', 'Needle at end',
             '2026-03-01T14:00:00.000Z', 'sent')
        ''');
        final repository = SqliteMessagesRepository(() => database);

        final matches = await repository.searchMessages(
          'conv_search',
          'needle',
          limit: 2,
        );
        expect(matches.map((message) => message.id), ['search-5', 'search-3']);
        final olderMatches = await repository.searchMessages(
          'conv_search',
          'needle',
          before: matches.last.id,
        );
        expect(olderMatches.map((message) => message.id), ['search-1']);
        expect(
          (await repository.searchMessages(
            'conv_search',
            '100%',
          )).map((message) => message.id),
          ['search-4'],
        );
        await database.customStatement('''
          INSERT INTO messages (
            id, conversationId, senderNumber, type, body, createdAt, status
          ) VALUES
            ('literal-underscore', 'conv_search', 'me', 'text',
             'Token_alpha', '2026-03-01T15:00:00.000Z', 'sent'),
            ('wildcard-underscore', 'conv_search', 'me', 'text',
             'TokenXalpha', '2026-03-01T16:00:00.000Z', 'sent'),
            ('literal-backslash', 'conv_search', 'me', 'text',
             'C:' || char(92) || 'temp path',
             '2026-03-01T17:00:00.000Z', 'sent'),
            ('missing-backslash', 'conv_search', 'me', 'text',
             'C:temp path', '2026-03-01T18:00:00.000Z', 'sent')
        ''');
        expect(
          (await repository.searchMessages(
            'conv_search',
            'Token_alpha',
          )).map((message) => message.id),
          ['literal-underscore'],
        );
        expect(
          (await repository.searchMessages(
            'conv_search',
            r'C:\temp',
          )).map((message) => message.id),
          ['literal-backslash'],
        );
        expect(
          (await repository.getMessagesAround(
            'conv_search',
            'search-3',
            count: 3,
          )).map((message) => message.id),
          ['search-4', 'search-3', 'search-2'],
        );
        expect(
          await repository.getMessagesAround(
            'conv_other',
            'search-3',
            count: 3,
          ),
          isEmpty,
        );
        expect(
          await repository.getMessagesAround(
            'conv_search',
            'missing-message',
            count: 3,
          ),
          isEmpty,
        );
      } finally {
        await database.close();
      }
    },
  );
}
