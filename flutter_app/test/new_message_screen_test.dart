import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/new_message_screen.dart';
import 'package:voxora/features/contacts/contacts_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  testWidgets('searches saved contacts and starts a conversation', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repository = SqliteContactsRepository(() => database);
    await repository.addContact(
      const VoxoraContact(
        id: 'ada',
        name: 'Ada Lovelace',
        phoneNumber: '+91 8400 111 222',
      ),
    );
    await repository.addContact(
      const VoxoraContact(
        id: 'zoe',
        name: 'Zoe',
        phoneNumber: '+91 8400 333 444',
      ),
    );
    VoxoraContact? selected;
    final api = _NewMessageApi(
      ownNumber: '+91 8400 999 999',
      result: const NumberLookupResult(exists: false),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: NewMessageScreen(
          repository: repository,
          api: api,
          onContactSelected: (contact) async => selected = contact,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('New Message'), findsOneWidget);
    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('Zoe'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('new-message.search')),
      '8400 111 222',
    );
    await tester.pumpAndSettle();
    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('Zoe'), findsNothing);
    expect(api.lookupCalls, 0);

    await tester.tap(find.byKey(const ValueKey('new-message.contact.ada')));
    await tester.pumpAndSettle();
    expect(selected?.id, 'ada');

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('looks up a number and lets the user message or save it', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repository = SqliteContactsRepository(() => database);
    final api = _NewMessageApi(
      ownNumber: '+91 8400 999 999',
      result: const NumberLookupResult(
        exists: true,
        number: '+91 8400 222222',
        profile: VoxoraNumberProfile(
          displayName: 'Kavya Menon',
          about: 'Hello there',
          avatarKind: 'initial',
          avatarValue: '#D97757',
        ),
      ),
    );
    VoxoraContact? selected;

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: NewMessageScreen(
          repository: repository,
          api: api,
          onContactSelected: (contact) async => selected = contact,
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey('new-message.search')),
      '8400 222 222',
    );
    await tester.pump(const Duration(milliseconds: 450));
    await tester.pumpAndSettle();

    expect(api.lookupCalls, 1);
    expect(api.lookedUpNumber, '+91 8400 222222');
    expect(find.text('Kavya Menon'), findsOneWidget);
    expect(find.text('Hello there · +91 8400 222222'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('new-message.lookup.message')));
    await tester.pumpAndSettle();
    expect(selected?.name, 'Kavya Menon');
    expect(selected?.phoneNumber, '+91 8400 222222');

    await tester.tap(find.byKey(const ValueKey('new-message.lookup.save')));
    await tester.pumpAndSettle();
    expect((await repository.getContacts()).single.name, 'Kavya Menon');
    expect(
      find.byKey(const ValueKey('new-message.lookup.status')),
      findsNothing,
    );

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('blocks self lookup and reports numbers not in the registry', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final api = _NewMessageApi(
      ownNumber: '+91 8400 999 999',
      result: const NumberLookupResult(exists: false),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: NewMessageScreen(
          repository: SqliteContactsRepository(() => database),
          api: api,
          onContactSelected: (_) async {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    final search = find.byKey(const ValueKey('new-message.search'));
    await tester.enterText(search, '8400 999 999');
    await tester.pumpAndSettle();
    expect(find.text('This is your Voxora number.'), findsOneWidget);
    expect(api.lookupCalls, 0);

    await tester.enterText(search, '8400 222 222');
    await tester.pump(const Duration(milliseconds: 450));
    await tester.pumpAndSettle();
    expect(api.lookupCalls, 1);
    expect(
      find.text('No Voxora account was found for +91 8400 222222.'),
      findsOneWidget,
    );

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  test('reuses an existing thread or creates its transport-compatible id', () {
    const contact = VoxoraContact(
      id: 'ada',
      name: 'Ada Lovelace',
      phoneNumber: '+91 8400 111 222',
      avatarInitials: 'AL',
    );
    const existing = ConversationSummary(
      id: 'conv_8400111222',
      name: 'Ada',
      phoneNumber: '8400111222',
      lastMessage: 'Existing history',
      lastMessageTime: '10:00 AM',
      rawTimestamp: 10,
      unreadCount: 1,
      isOutgoing: false,
      deliveryStatus: 'delivered',
    );

    expect(conversationForContact(contact, existing: existing), same(existing));
    final fresh = conversationForContact(contact);
    expect(fresh.id, 'conv_8400111222');
    expect(fresh.phoneNumber, contact.phoneNumber);
    expect(fresh.name, contact.name);
    expect(fresh.lastMessage, isEmpty);
  });
}

class _NewMessageApi extends HttpVoxoraApi {
  _NewMessageApi({required this.ownNumber, required this.result});

  final String? ownNumber;
  final NumberLookupResult result;
  int lookupCalls = 0;
  String? lookedUpNumber;

  @override
  Future<String?> lastActiveNumber() async => ownNumber;

  @override
  Future<NumberLookupResult> lookupNumber(String number) async {
    lookupCalls++;
    lookedUpNumber = number;
    return result;
  }
}
