import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/contacts/add_contact_screen.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/features/contacts/blocked_contacts_screen.dart';
import 'package:voxora/features/contacts/contact_profile_screen.dart';
import 'package:voxora/features/contacts/contacts_repository.dart';
import 'package:voxora/features/contacts/contacts_screen.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  testWidgets('syncs and unblocks contacts from the blocked list', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final contactsRepository = SqliteContactsRepository(() => database);
    await contactsRepository.addContact(
      const VoxoraContact(
        id: 'contact-ada',
        name: 'Ada Lovelace',
        phoneNumber: '+91 8400 111 222',
      ),
    );
    final api = _ContactsApi()..blockedNumbers.add('+91 8400 111 222');
    final blockedRepository = BlockedContactsRepository(
      database: () => database,
      api: api,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: BlockedContactsScreen(
          repository: blockedRepository,
          contactsRepository: contactsRepository,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Ada Lovelace'), findsOneWidget);

    await tester.tap(find.widgetWithText(TextButton, 'Unblock'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Unblock'));
    await tester.pumpAndSettle();
    expect(await blockedRepository.getBlockedNumbers(), isEmpty);
    expect(find.text('No blocked contacts'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('lists, searches, and opens local contacts', (tester) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    await database.customStatement('''
      INSERT INTO contacts (
        id, name, phoneNumber, avatarInitials, isOnline, createdAt
      ) VALUES
        ('ada', 'Ada Lovelace', '+91 8400 111 222', 'AL', 1, '2026-01-01'),
        ('zoe', 'Zoe', '+91 8400 333 444', 'Z', 0, '2026-01-02')
    ''');
    final repository = SqliteContactsRepository(() => database);
    VoxoraContact? opened;

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: ContactsScreen(
          repository: repository,
          onOpenContact: (contact) async => opened = contact,
          onAddContact: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('2 contacts'), findsOneWidget);
    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('Zoe'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('contacts.search')),
      '8400 111',
    );
    await tester.pump(const Duration(milliseconds: 250));
    await tester.pumpAndSettle();
    expect(find.text('2 contacts'), findsOneWidget);
    expect(find.text('Ada Lovelace'), findsOneWidget);
    expect(find.text('Zoe'), findsNothing);

    await tester.tap(find.byKey(const ValueKey('contacts.item.ada')));
    await tester.pumpAndSettle();
    expect(opened?.id, 'ada');
    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('prevents self-add and saves a verified registry contact', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repository = SqliteContactsRepository(() => database);
    final api = _ContactsApi();
    VoxoraContact? saved;

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: AddContactScreen(
          api: api,
          repository: repository,
          onContactSaved: (contact) => saved = contact,
        ),
      ),
    );
    await tester.pumpAndSettle();
    final numberField = find.byKey(const ValueKey('contacts.add.number'));

    await tester.enterText(numberField, '8400 111 111');
    await tester.tap(find.byKey(const ValueKey('contacts.add.search')));
    await tester.pumpAndSettle();
    expect(find.text('You cannot add your own Voxora number.'), findsOneWidget);
    expect(api.lookupCalls, 0);

    await tester.enterText(numberField, '8400 222 222');
    await tester.tap(find.byKey(const ValueKey('contacts.add.search')));
    await tester.pumpAndSettle();
    expect(api.lookupCalls, 1);
    expect(api.lastLookupNumber, '+91 8400 222222');
    expect(
      find.byKey(const ValueKey('contacts.add.preview.name')),
      findsOneWidget,
    );

    final saveButton = find.byKey(const ValueKey('contacts.add.save'));
    await tester.drag(find.byType(ListView), const Offset(0, -260));
    await tester.pumpAndSettle();
    await tester.tap(saveButton);
    await tester.pumpAndSettle();
    expect(saved?.name, 'Kavya Menon');
    expect(saved?.phoneNumber, '+91 8400 222 222');
    expect((await repository.getContacts()).single.id, saved?.id);
    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('edits and removes a saved contact from its profile', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repository = SqliteContactsRepository(() => database);
    final contact = await repository.addContact(
      const VoxoraContact(
        id: 'contact-ada',
        name: 'Ada Lovelace',
        phoneNumber: '+91 8400 111 222',
      ),
    );
    var removed = false;
    VoxoraContact? messaged;

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: ContactProfileScreen(
          contact: contact,
          repository: repository,
          blockedContactsRepository: BlockedContactsRepository(
            database: () => database,
            api: _ContactsApi(),
          ),
          onBack: () {},
          onRemoved: () => removed = true,
          onMessage: (contact) => messaged = contact,
        ),
      ),
    );
    await tester.tap(find.byTooltip('Edit contact name'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField), 'Ada Byron');
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await tester.pumpAndSettle();
    expect(find.text('Ada Byron'), findsOneWidget);

    await tester.tap(find.widgetWithText(FilledButton, 'Message'));
    await tester.pumpAndSettle();
    expect(messaged?.phoneNumber, contact.phoneNumber);

    await tester.tap(find.text('Remove contact'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Remove'));
    await tester.pumpAndSettle();
    expect(removed, isTrue);
    expect(await repository.getContacts(), isEmpty);
    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  testWidgets('blocks and unblocks a saved contact from its profile', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final contactsRepository = SqliteContactsRepository(() => database);
    final contact = await contactsRepository.addContact(
      const VoxoraContact(
        id: 'contact-block',
        name: 'Kavya Menon',
        phoneNumber: '+91 8400 222 222',
      ),
    );
    final api = _ContactsApi();
    final blockedRepository = BlockedContactsRepository(
      database: () => database,
      api: api,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: ContactProfileScreen(
          contact: contact,
          repository: contactsRepository,
          blockedContactsRepository: blockedRepository,
          onBack: () {},
          onRemoved: () {},
          onMessage: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(OutlinedButton, 'Block contact'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Block'));
    await tester.pumpAndSettle();
    expect(await blockedRepository.isBlocked(contact.phoneNumber), isTrue);
    expect(api.blockedNumbers, contains(contact.phoneNumber));

    await tester.tap(find.widgetWithText(OutlinedButton, 'Unblock contact'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Unblock'));
    await tester.pumpAndSettle();
    expect(await blockedRepository.isBlocked(contact.phoneNumber), isFalse);
    expect(api.blockedNumbers, isEmpty);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });
}

class _ContactsApi extends HttpVoxoraApi {
  int lookupCalls = 0;
  String? lastLookupNumber;
  final List<String> blockedNumbers = [];

  @override
  Future<String?> lastActiveNumber() async => '+91 8400 111 111';

  @override
  Future<NumberLookupResult> lookupNumber(String number) async {
    lookupCalls++;
    lastLookupNumber = number;
    return const NumberLookupResult(
      exists: true,
      number: '+91 8400 222 222',
      profile: VoxoraNumberProfile(
        displayName: 'Kavya Menon',
        about: 'Designing quiet interfaces',
        avatarKind: 'initial',
        avatarValue: '#D97757',
      ),
    );
  }

  @override
  Future<List<String>> getBlockedNumbers() async => [...blockedNumbers];

  @override
  Future<void> blockNumber(String number) async {
    if (!blockedNumbers.contains(number)) blockedNumbers.add(number);
  }

  @override
  Future<void> unblockNumber(String number) async {
    final identity = _numberIdentity(number);
    blockedNumbers.removeWhere((value) => _numberIdentity(value) == identity);
  }
}

String _numberIdentity(String value) {
  final digits = value.replaceAll(RegExp(r'\D'), '');
  return digits.length > 10 ? digits.substring(digits.length - 10) : digits;
}
