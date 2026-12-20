import 'package:drift/drift.dart';

import '../../services/account_database.dart';

class VoxoraContact {
  const VoxoraContact({
    required this.id,
    required this.name,
    required this.phoneNumber,
    this.avatarUri,
    this.avatarInitials,
    this.status,
    this.about,
    this.avatarKind,
    this.avatarValue,
    this.profileUpdatedAt,
    this.isOnline = false,
  });

  final String id;
  final String name;
  final String phoneNumber;
  final String? avatarUri;
  final String? avatarInitials;
  final String? status;
  final String? about;
  final String? avatarKind;
  final String? avatarValue;
  final String? profileUpdatedAt;
  final bool isOnline;

  VoxoraContact copyWith({String? name, String? avatarInitials}) =>
      VoxoraContact(
        id: id,
        name: name ?? this.name,
        phoneNumber: phoneNumber,
        avatarUri: avatarUri,
        avatarInitials: avatarInitials ?? this.avatarInitials,
        status: status,
        about: about,
        avatarKind: avatarKind,
        avatarValue: avatarValue,
        profileUpdatedAt: profileUpdatedAt,
        isOnline: isOnline,
      );
}

abstract interface class ContactsRepository {
  Future<List<VoxoraContact>> getContacts();

  Future<List<VoxoraContact>> searchContacts(String query);

  Future<VoxoraContact?> getContactByNumber(String phoneNumber);

  Future<VoxoraContact> addContact(VoxoraContact contact);

  Future<VoxoraContact?> updateContactName(String phoneNumber, String name);

  Future<VoxoraContact?> updateContactProfile(
    String phoneNumber, {
    String? about,
    String? avatarKind,
    String? avatarValue,
    String? profileUpdatedAt,
  });

  Future<bool> deleteContact(String phoneNumber);
}

class SqliteContactsRepository implements ContactsRepository {
  const SqliteContactsRepository(this._database);

  final VoxoraDatabase Function() _database;

  static const _select = '''
    SELECT id, name, phoneNumber, avatarUri, avatarInitials, status, isOnline,
           about, avatarKind, avatarValue, profileUpdatedAt
    FROM contacts
  ''';

  @override
  Future<List<VoxoraContact>> getContacts() async {
    final rows = await _database()
        .customSelect(
          '$_select ORDER BY CASE WHEN name != \'\' THEN LOWER(name) '
          'ELSE LOWER(phoneNumber) END ASC',
        )
        .get();
    return rows.map(_toContact).toList(growable: false);
  }

  @override
  Future<List<VoxoraContact>> searchContacts(String query) async {
    final normalizedQuery = query.trim().toLowerCase();
    if (normalizedQuery.isEmpty) return getContacts();

    final digits = _digits(normalizedQuery);
    final contacts = await getContacts();
    return contacts
        .where(
          (contact) =>
              contact.name.toLowerCase().contains(normalizedQuery) ||
              (digits.isNotEmpty &&
                  _digits(contact.phoneNumber).contains(digits)),
        )
        .toList(growable: false);
  }

  @override
  Future<VoxoraContact?> getContactByNumber(String phoneNumber) async {
    final digits = _digits(phoneNumber);
    if (digits.isEmpty) return null;

    final contacts = await getContacts();
    for (final contact in contacts) {
      final candidate = _digits(contact.phoneNumber);
      if (candidate == digits ||
          (candidate.length >= 10 &&
              digits.length >= 10 &&
              candidate.substring(candidate.length - 10) ==
                  digits.substring(digits.length - 10))) {
        return contact;
      }
    }
    return null;
  }

  @override
  Future<VoxoraContact> addContact(VoxoraContact contact) async {
    final phoneNumber = contact.phoneNumber.trim();
    final name = contact.name.trim();
    if (_digits(phoneNumber).length < 7) {
      throw ArgumentError.value(
        contact.phoneNumber,
        'phoneNumber',
        'A valid Voxora number is required.',
      );
    }
    if (name.isEmpty) {
      throw ArgumentError.value(contact.name, 'name', 'A name is required.');
    }

    final existing = await getContactByNumber(phoneNumber);
    final initials = _initials(name);
    final database = _database();
    await database.transaction(() async {
      await database.customStatement(
        '''
        INSERT OR REPLACE INTO contacts (
          id, name, phoneNumber, avatarUri, avatarInitials, status, isOnline,
          about, avatarKind, avatarValue, profileUpdatedAt, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(
          (SELECT createdAt FROM contacts WHERE id = ?), ?
        ))
        ''',
        [
          existing?.id ?? contact.id,
          name,
          phoneNumber,
          contact.avatarUri,
          initials,
          contact.status,
          contact.isOnline ? 1 : 0,
          contact.about,
          contact.avatarKind,
          contact.avatarValue,
          contact.profileUpdatedAt,
          existing?.id ?? contact.id,
          DateTime.now().toUtc().toIso8601String(),
        ],
      );
      final digits = _digits(phoneNumber);
      if (digits.length >= 10) {
        final suffix = digits.substring(digits.length - 10);
        await database.customStatement(
          '''
          UPDATE conversations SET name = ?, avatarInitials = ?,
            avatarKind = COALESCE(?, avatarKind),
            avatarValue = COALESCE(?, avatarValue)
          WHERE phoneNumber LIKE ? OR id = ?
          ''',
          [
            name,
            initials,
            contact.avatarKind,
            contact.avatarValue,
            '%$suffix%',
            'conv_$suffix',
          ],
        );
      }
    });

    return VoxoraContact(
      id: existing?.id ?? contact.id,
      name: name,
      phoneNumber: phoneNumber,
      avatarUri: contact.avatarUri,
      avatarInitials: initials,
      status: contact.status,
      about: contact.about,
      avatarKind: contact.avatarKind,
      avatarValue: contact.avatarValue,
      profileUpdatedAt: contact.profileUpdatedAt,
      isOnline: contact.isOnline,
    );
  }

  @override
  Future<VoxoraContact?> updateContactName(
    String phoneNumber,
    String name,
  ) async {
    final contact = await getContactByNumber(phoneNumber);
    if (contact == null) return null;
    final trimmed = name.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError.value(name, 'name', 'A name is required.');
    }

    final initials = _initials(trimmed);
    final database = _database();
    await database.transaction(() async {
      await database.customStatement(
        'UPDATE contacts SET name = ?, avatarInitials = ? WHERE id = ?',
        [trimmed, initials, contact.id],
      );
      final digits = _digits(contact.phoneNumber);
      if (digits.length >= 10) {
        final suffix = digits.substring(digits.length - 10);
        await database.customStatement(
          'UPDATE conversations SET name = ?, avatarInitials = ? '
          'WHERE phoneNumber LIKE ? OR id = ?',
          [trimmed, initials, '%$suffix%', 'conv_$suffix'],
        );
      }
    });
    return contact.copyWith(name: trimmed, avatarInitials: initials);
  }

  @override
  Future<VoxoraContact?> updateContactProfile(
    String phoneNumber, {
    String? about,
    String? avatarKind,
    String? avatarValue,
    String? profileUpdatedAt,
  }) async {
    final contact = await getContactByNumber(phoneNumber);
    if (contact == null) return null;
    final updatedAt =
        profileUpdatedAt ?? DateTime.now().toUtc().toIso8601String();
    final database = _database();
    await database.transaction(() async {
      await database.customStatement(
        '''
        UPDATE contacts
        SET about = ?, avatarKind = ?, avatarValue = ?, profileUpdatedAt = ?
        WHERE id = ?
        ''',
        [about, avatarKind, avatarValue, updatedAt, contact.id],
      );
      final digits = _digits(contact.phoneNumber);
      if (digits.length >= 10) {
        final suffix = digits.substring(digits.length - 10);
        await database.customStatement(
          '''
          UPDATE conversations
          SET avatarKind = COALESCE(?, avatarKind),
              avatarValue = COALESCE(?, avatarValue)
          WHERE phoneNumber LIKE ? OR id = ?
          ''',
          [avatarKind, avatarValue, '%$suffix%', 'conv_$suffix'],
        );
      }
    });
    return VoxoraContact(
      id: contact.id,
      name: contact.name,
      phoneNumber: contact.phoneNumber,
      avatarUri: contact.avatarUri,
      avatarInitials: contact.avatarInitials,
      status: contact.status,
      about: about,
      avatarKind: avatarKind,
      avatarValue: avatarValue,
      profileUpdatedAt: updatedAt,
      isOnline: contact.isOnline,
    );
  }

  @override
  Future<bool> deleteContact(String phoneNumber) async {
    final contact = await getContactByNumber(phoneNumber);
    if (contact == null) return false;
    await _database().customStatement('DELETE FROM contacts WHERE id = ?', [
      contact.id,
    ]);
    return true;
  }

  VoxoraContact _toContact(QueryRow row) {
    String? nullableString(String column) {
      final value = row.data[column];
      return value is String ? value : null;
    }

    return VoxoraContact(
      id: row.read<String>('id'),
      name: row.read<String>('name'),
      phoneNumber: row.read<String>('phoneNumber'),
      avatarUri: nullableString('avatarUri'),
      avatarInitials: nullableString('avatarInitials'),
      status: nullableString('status'),
      about: nullableString('about'),
      avatarKind: nullableString('avatarKind'),
      avatarValue: nullableString('avatarValue'),
      profileUpdatedAt: nullableString('profileUpdatedAt'),
      isOnline: row.data['isOnline'] == 1,
    );
  }
}

String _digits(String value) => value.replaceAll(RegExp(r'\D'), '');

String _initials(String name) {
  final words = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((word) => word.isNotEmpty);
  return words.take(2).map((word) => word[0].toUpperCase()).join();
}
