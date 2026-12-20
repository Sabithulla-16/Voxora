import 'dart:async';

import 'package:flutter/material.dart';

import '../../widgets/voxora_back_header.dart';
import '../contacts/contact_avatar.dart';
import '../contacts/contacts_repository.dart';
import '../onboarding/number_rules.dart';
import 'conversations_repository.dart';
import '../../services/voxora_api.dart';

class NewMessageScreen extends StatefulWidget {
  const NewMessageScreen({
    required this.repository,
    required this.api,
    required this.onContactSelected,
    this.onAddContact,
    super.key,
  });

  final ContactsRepository repository;
  final VoxoraApi api;
  final Future<void> Function(VoxoraContact contact) onContactSelected;
  final VoidCallback? onAddContact;

  @override
  State<NewMessageScreen> createState() => _NewMessageScreenState();
}

class _NewMessageScreenState extends State<NewMessageScreen> {
  final _searchController = TextEditingController();
  List<VoxoraContact> _contacts = const [];
  bool _isLoading = true;
  bool _isOpening = false;
  bool _isLoadingAccount = true;
  bool _isSavingContact = false;
  int _loadRequest = 0;
  Timer? _lookupDebounce;
  String? _ownNumber;
  String? _accountError;
  String? _lookupCandidate;
  String? _lookupError;
  NumberLookupResult? _lookupResult;
  _LookupState _lookupState = _LookupState.idle;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadContacts();
    _loadAccountNumber();
  }

  @override
  void dispose() {
    _lookupDebounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadAccountNumber() async {
    try {
      final number = await widget.api.lastActiveNumber();
      if (!mounted) return;
      setState(() {
        _ownNumber = number;
        _isLoadingAccount = false;
      });
      if (_searchController.text.trim().isNotEmpty) {
        _loadContacts(_searchController.text);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _accountError = error.toString();
        _isLoadingAccount = false;
      });
      if (_searchController.text.trim().isNotEmpty) {
        _loadContacts(_searchController.text);
      }
    }
  }

  Future<void> _loadContacts([String query = '', int? requestId]) async {
    final request = requestId ?? ++_loadRequest;
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final contacts = query.trim().isEmpty
          ? await widget.repository.getContacts()
          : await widget.repository.searchContacts(query);
      if (mounted && request == _loadRequest) {
        setState(() {
          _contacts = contacts;
          _isLoading = false;
        });
        _prepareNumberLookup(query, contacts, request);
      }
    } catch (error) {
      if (mounted && request == _loadRequest) {
        setState(() {
          _error = error.toString();
          _isLoading = false;
        });
      }
    }
  }

  void _onSearchChanged(String query) {
    _lookupDebounce?.cancel();
    final request = ++_loadRequest;
    setState(() {
      _lookupCandidate = null;
      _lookupResult = null;
      _lookupError = null;
      _lookupState = _LookupState.idle;
    });
    unawaited(_loadContacts(query, request));
  }

  void _prepareNumberLookup(
    String query,
    List<VoxoraContact> contacts,
    int request,
  ) {
    final trimmed = query.trim();
    if (trimmed.isEmpty ||
        !RegExp(r'^[+\d\s()\-]+$').hasMatch(trimmed) ||
        trimmed.replaceAll(RegExp(r'\D'), '').length < 10) {
      return;
    }

    final digits = extractVoxoraDigits(trimmed);
    if (digits.length != 10) return;
    final candidate = canonicalVoxoraNumber(trimmed);
    final validationError = validateVoxoraNumber(trimmed);
    if (validationError != null) {
      setState(() {
        _lookupCandidate = candidate;
        _lookupError = validationError;
        _lookupState = _LookupState.error;
      });
      return;
    }

    final isSaved = contacts.any(
      (contact) => _samePhoneNumber(contact.phoneNumber, candidate),
    );
    if (isSaved) {
      setState(() {
        _lookupCandidate = null;
        _lookupResult = null;
        _lookupState = _LookupState.idle;
      });
      return;
    }

    setState(() {
      _lookupCandidate = candidate;
      _lookupState = _isLoadingAccount
          ? _LookupState.waiting
          : _LookupState.idle;
    });
    if (_isLoadingAccount) return;
    if (_accountError != null || _ownNumber == null) {
      setState(() {
        _lookupError =
            'Could not verify the signed-in account. Please try again.';
        _lookupState = _LookupState.error;
      });
      return;
    }
    if (_samePhoneNumber(candidate, _ownNumber!)) {
      setState(() => _lookupState = _LookupState.ownNumber);
      return;
    }

    _lookupDebounce = Timer(const Duration(milliseconds: 400), () {
      _performNumberLookup(candidate, request);
    });
  }

  Future<void> _performNumberLookup(String candidate, int request) async {
    if (!mounted || request != _loadRequest) return;
    setState(() {
      _lookupState = _LookupState.loading;
      _lookupError = null;
      _lookupResult = null;
    });
    try {
      final result = await widget.api.lookupNumber(candidate);
      if (!mounted || request != _loadRequest) return;
      if (result.exists &&
          result.number != null &&
          !_samePhoneNumber(candidate, result.number!)) {
        throw const FormatException(
          'Voxora lookup returned a different number than requested.',
        );
      }
      setState(() {
        _lookupResult = result.exists ? result : null;
        _lookupState = result.exists
            ? _LookupState.found
            : _LookupState.notFound;
      });
    } catch (error) {
      if (!mounted || request != _loadRequest) return;
      setState(() {
        _lookupError = error.toString();
        _lookupState = _LookupState.error;
      });
    }
  }

  Future<void> _selectContact(VoxoraContact contact) async {
    setState(() => _isOpening = true);
    try {
      await widget.onContactSelected(contact);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not open conversation: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _isOpening = false);
    }
  }

  VoxoraContact _lookedUpContact() {
    final candidate = _lookupCandidate!;
    final profile = _lookupResult?.profile;
    final name = profile?.displayName?.trim();
    final displayName = name == null || name.isEmpty ? candidate : name;
    return VoxoraContact(
      id: 'lookup-${extractVoxoraDigits(candidate)}',
      name: displayName,
      phoneNumber: canonicalVoxoraNumber(_lookupResult?.number ?? candidate),
      avatarInitials: _initials(displayName),
      about: profile?.about,
      status: profile?.about,
      avatarKind: profile?.avatarKind,
      avatarValue: profile?.avatarValue,
    );
  }

  Future<void> _saveLookedUpContact() async {
    final contact = _lookedUpContact();
    setState(() => _isSavingContact = true);
    try {
      final existing = await widget.repository.getContactByNumber(
        contact.phoneNumber,
      );
      if (existing != null) {
        _showMessage('This contact is already saved.');
        return;
      }
      final saved = await widget.repository.addContact(
        VoxoraContact(
          id: 'contact-${DateTime.now().microsecondsSinceEpoch}',
          name: contact.name,
          phoneNumber: contact.phoneNumber,
          avatarInitials: contact.avatarInitials,
          about: contact.about,
          status: contact.status,
          avatarKind: contact.avatarKind,
          avatarValue: contact.avatarValue,
        ),
      );
      if (!mounted) return;
      _showMessage('${saved.name} added to contacts.');
      await _loadContacts(_searchController.text);
    } catch (error) {
      if (mounted) _showMessage('Could not save contact: $error');
    } finally {
      if (mounted) setState(() => _isSavingContact = false);
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  Widget? _buildLookupCard(BuildContext context) {
    final candidate = _lookupCandidate;
    if (candidate == null) return null;
    final colors = Theme.of(context).colorScheme;
    final isBusy =
        _lookupState == _LookupState.loading ||
        _lookupState == _LookupState.waiting;
    final contact = _lookupState == _LookupState.found
        ? _lookedUpContact()
        : null;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Card(
        elevation: 0,
        color: colors.surface,
        shape: RoundedRectangleBorder(
          side: BorderSide(color: colors.outlineVariant),
          borderRadius: BorderRadius.circular(18),
        ),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (contact != null) ...[
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: ContactAvatar(contact: contact, size: 44),
                  title: Text(
                    contact.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  subtitle: Text(
                    contact.about?.isNotEmpty == true
                        ? '${contact.about} · ${contact.phoneNumber}'
                        : 'Verified Voxora account · ${contact.phoneNumber}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  trailing: Icon(Icons.verified_rounded, color: colors.primary),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  children: [
                    FilledButton.icon(
                      key: const ValueKey('new-message.lookup.message'),
                      onPressed: _isOpening
                          ? null
                          : () => _selectContact(contact),
                      icon: const Icon(Icons.chat_bubble_outline_rounded),
                      label: const Text('Message'),
                    ),
                    OutlinedButton.icon(
                      key: const ValueKey('new-message.lookup.save'),
                      onPressed: _isSavingContact ? null : _saveLookedUpContact,
                      icon: _isSavingContact
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.person_add_alt_1_rounded),
                      label: Text(
                        _isSavingContact ? 'Saving...' : 'Add contact',
                      ),
                    ),
                  ],
                ),
              ] else ...[
                Row(
                  children: [
                    if (isBusy)
                      const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    else
                      Icon(
                        _lookupState == _LookupState.ownNumber
                            ? Icons.person_rounded
                            : _lookupState == _LookupState.notFound ||
                                  _lookupState == _LookupState.error
                            ? Icons.info_outline_rounded
                            : Icons.search_rounded,
                        color: _lookupState == _LookupState.error
                            ? colors.error
                            : colors.primary,
                      ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        _lookupMessage(candidate),
                        key: const ValueKey('new-message.lookup.status'),
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  String _lookupMessage(String candidate) {
    return switch (_lookupState) {
      _LookupState.waiting => 'Verifying your account before lookup...',
      _LookupState.loading => 'Checking Voxora registry for $candidate...',
      _LookupState.notFound => 'No Voxora account was found for $candidate.',
      _LookupState.ownNumber => 'This is your Voxora number.',
      _LookupState.error => _lookupError ?? 'Could not look up this number.',
      _LookupState.idle => 'Searching Voxora for $candidate...',
      _LookupState.found => 'Voxora account found.',
    };
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'New Message'),
            Expanded(
              child: Column(
                children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: TextField(
              controller: _searchController,
              key: const ValueKey('new-message.search'),
              onChanged: _onSearchChanged,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Search name or Voxora number',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _searchController.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchController.clear();
                          _onSearchChanged('');
                        },
                        icon: const Icon(Icons.close_rounded),
                      ),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
            ),
          ),
          if (_lookupCandidate != null) _buildLookupCard(context)!,
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'Could not load contacts: $_error',
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 12),
                          OutlinedButton(
                            onPressed: () =>
                                _loadContacts(_searchController.text),
                            child: const Text('Try again'),
                          ),
                        ],
                      ),
                    ),
                  )
                : _contacts.isEmpty
                ? _EmptyContacts(
                    hasQuery: _searchController.text.trim().isNotEmpty,
                    onAddContact: widget.onAddContact,
                  )
                : ListView.separated(
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    itemCount: _contacts.length,
                    separatorBuilder: (_, _) =>
                        const Divider(height: 1, indent: 76),
                    itemBuilder: (context, index) {
                      final contact = _contacts[index];
                      return ListTile(
                        key: ValueKey('new-message.contact.${contact.id}'),
                        enabled: !_isOpening,
                        leading: ContactAvatar(contact: contact, size: 44),
                        title: Text(
                          contact.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        subtitle: Text(
                          contact.phoneNumber,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: Icon(
                          Icons.chevron_right_rounded,
                          color: colors.onSurfaceVariant,
                        ),
                        onTap: () => _selectContact(contact),
                      );
                    },
                  ),
          ),
        ],
      ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyContacts extends StatelessWidget {
  const _EmptyContacts({required this.hasQuery, required this.onAddContact});

  final bool hasQuery;
  final VoidCallback? onAddContact;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              hasQuery ? Icons.person_search_rounded : Icons.people_outline,
              size: 48,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            const SizedBox(height: 12),
            Text(
              hasQuery ? 'No matching contacts' : 'No saved contacts yet',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            Text(
              hasQuery
                  ? 'Try another name or phone number.'
                  : 'Add a contact to start a conversation.',
              textAlign: TextAlign.center,
            ),
            if (!hasQuery && onAddContact != null) ...[
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: onAddContact,
                icon: const Icon(Icons.person_add_alt_1_rounded),
                label: const Text('Add contact'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

enum _LookupState { idle, waiting, loading, found, notFound, ownNumber, error }

ConversationSummary conversationForContact(
  VoxoraContact contact, {
  ConversationSummary? existing,
}) {
  if (existing != null) return existing;
  return ConversationSummary(
    id: conversationIdForPhoneNumber(contact.phoneNumber),
    name: contact.name,
    phoneNumber: contact.phoneNumber,
    avatarUri: contact.avatarUri,
    avatarInitials: contact.avatarInitials,
    avatarKind: contact.avatarKind,
    avatarValue: contact.avatarValue,
    isOnline: contact.isOnline,
    lastMessage: '',
    lastMessageTime: '',
    rawTimestamp: DateTime.now().millisecondsSinceEpoch,
    unreadCount: 0,
    isOutgoing: false,
    deliveryStatus: 'delivered',
  );
}

bool _samePhoneNumber(String first, String second) {
  final firstDigits = extractVoxoraDigits(first);
  final secondDigits = extractVoxoraDigits(second);
  return firstDigits.isNotEmpty && firstDigits == secondDigits;
}

String _initials(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((part) => part.isNotEmpty);
  final initials = parts.take(2).map((part) => part[0].toUpperCase()).join();
  return initials.isEmpty ? 'V' : initials;
}
