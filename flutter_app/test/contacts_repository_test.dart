import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/contacts/contacts_repository.dart';
import 'package:voxora/services/account_database.dart';

void main() {
  test(
    'searches contacts and syncs local name edits to conversations',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      try {
        await database.customSelect('SELECT id FROM migrations').get();
        await database.customStatement('''
        INSERT INTO contacts (
          id, name, phoneNumber, avatarInitials, isOnline, createdAt
        ) VALUES
          ('contact-ada', 'Ada Lovelace', '+91 8400 111 222', 'AL', 1,
           '2026-03-01T10:00:00.000Z'),
          ('contact-zoe', 'Zoe', '+91 8400 333 444', 'Z', 0,
           '2026-03-01T11:00:00.000Z')
      ''');
        await database.customStatement('''
        INSERT INTO conversations (
          id, name, phoneNumber, lastMessage, lastMessageTime, rawTimestamp
        ) VALUES (
          'conv_8400111222', 'Old name', '+91 8400 111 222',
          'Hello', '10:00 AM', 100
        )
      ''');

        final repository = SqliteContactsRepository(() => database);
        expect(
          (await repository.getContacts()).map((contact) => contact.name),
          ['Ada Lovelace', 'Zoe'],
        );
        expect(
          (await repository.searchContacts('8400 111')).single.name,
          'Ada Lovelace',
        );
        expect(
          (await repository.getContactByNumber('8400111222'))?.id,
          'contact-ada',
        );

        final updated = await repository.updateContactName(
          '8400111222',
          'Ada Byron',
        );
        expect(updated?.name, 'Ada Byron');
        expect(updated?.avatarInitials, 'AB');
        final conversation = await database
            .customSelect(
              "SELECT name FROM conversations WHERE id = 'conv_8400111222'",
            )
            .getSingle();
        expect(conversation.read<String>('name'), 'Ada Byron');

        expect(await repository.deleteContact('8400111222'), isTrue);
        expect(await repository.getContactByNumber('8400111222'), isNull);
        expect(
          await database
              .customSelect(
                "SELECT id FROM conversations WHERE id = 'conv_8400111222'",
              )
              .get(),
          hasLength(1),
        );
      } finally {
        await database.close();
      }
    },
  );

  test('rejects invalid contacts and upserts by normalized number', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    try {
      await database.customSelect('SELECT id FROM migrations').get();
      final repository = SqliteContactsRepository(() => database);

      await expectLater(
        repository.addContact(
          const VoxoraContact(
            id: 'invalid',
            name: 'Invalid',
            phoneNumber: 'no-number',
          ),
        ),
        throwsArgumentError,
      );

      final first = await repository.addContact(
        const VoxoraContact(
          id: 'contact-first',
          name: 'First name',
          phoneNumber: '+91 8400 111 222',
        ),
      );
      final replacement = await repository.addContact(
        const VoxoraContact(
          id: 'contact-second',
          name: 'Second name',
          phoneNumber: '8400111222',
        ),
      );
      expect(replacement.id, first.id);
      expect(replacement.name, 'Second name');
      expect(await repository.getContacts(), hasLength(1));
    } finally {
      await database.close();
    }
  });
}
