import 'dart:async';

import 'package:flutter/material.dart';

import '../../widgets/voxora_brand_header.dart';
import 'contact_avatar.dart';
import 'contacts_repository.dart';

class ContactsScreen extends StatefulWidget {
  const ContactsScreen({
    required this.repository,
    required this.onOpenContact,
    required this.onAddContact,
    super.key,
  });

  final ContactsRepository repository;
  final Future<void> Function(VoxoraContact contact) onOpenContact;
  final VoidCallback onAddContact;

  @override
  State<ContactsScreen> createState() => _ContactsScreenState();
}

class _ContactsScreenState extends State<ContactsScreen> {
  final _searchController = TextEditingController();
  Timer? _searchDebounce;
  List<VoxoraContact> _contacts = const [];
  int _totalCount = 0;
  String? _error;
  bool _isLoading = true;
  int _requestVersion = 0;

  @override
  void initState() {
    super.initState();
    _loadContacts(showLoading: true);
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadContacts({bool showLoading = false}) async {
    final version = ++_requestVersion;
    if (showLoading && mounted) {
      setState(() {
        _isLoading = true;
        _error = null;
      });
    }
    try {
      final query = _searchController.text;
      final contacts = query.trim().isEmpty
          ? await widget.repository.getContacts()
          : await widget.repository.searchContacts(query);
      if (!mounted || version != _requestVersion) return;
      setState(() {
        _contacts = contacts;
        if (_searchController.text.trim().isEmpty) {
          _totalCount = contacts.length;
        }
        _isLoading = false;
        _error = null;
      });
    } catch (error) {
      if (!mounted || version != _requestVersion) return;
      setState(() {
        _isLoading = false;
        _error = error.toString();
      });
    }
  }

  void _onSearchChanged(String _) {
    _requestVersion++;
    _searchDebounce?.cancel();
    _searchDebounce = Timer(
      const Duration(milliseconds: 220),
      () => _loadContacts(),
    );
    setState(() {});
  }

  void _clearSearch() {
    _searchDebounce?.cancel();
    _searchController.clear();
    setState(() {});
    _loadContacts();
  }

  Future<void> _openContact(VoxoraContact contact) async {
    await widget.onOpenContact(contact);
    if (mounted) await _loadContacts();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final textTheme = theme.textTheme;
    final border = theme.dividerColor;
    return Scaffold(
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const VoxoraBrandHeader(
              padding: EdgeInsets.fromLTRB(16, 4, 16, 4),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text.rich(
                          TextSpan(
                            text: 'Contacts',
                            style: textTheme.headlineMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.6,
                              color: colors.onSurface,
                            ),
                            children: [
                              TextSpan(
                                text: '.',
                                style: TextStyle(
                                  color: colors.primary,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Your people, always within reach.',
                          style: textTheme.bodySmall?.copyWith(
                            color: colors.secondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: colors.surface,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: border),
                    ),
                    child: Text(
                      '$_totalCount ${_totalCount == 1 ? 'contact' : 'contacts'}',
                      style: textTheme.labelSmall?.copyWith(
                        color: colors.secondary,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
              child: Row(
                children: [
                  Expanded(
                    child: SizedBox(
                      height: 44,
                      child: TextField(
                        key: const ValueKey('contacts.search'),
                        controller: _searchController,
                        onChanged: _onSearchChanged,
                        textInputAction: TextInputAction.search,
                        decoration: InputDecoration(
                          hintText: 'Search contacts by name or number...',
                          hintStyle: TextStyle(
                            color: colors.secondary,
                            fontSize: 13,
                          ),
                          prefixIcon: Icon(
                            Icons.search_rounded,
                            size: 16,
                            color: colors.secondary,
                          ),
                          suffixIcon: _searchController.text.isEmpty
                              ? null
                              : IconButton(
                                  tooltip: 'Clear search',
                                  onPressed: _clearSearch,
                                  icon: Icon(
                                    Icons.cancel_rounded,
                                    size: 16,
                                    color: colors.secondary,
                                  ),
                                ),
                          filled: true,
                          fillColor: colors.surface,
                          contentPadding: EdgeInsets.zero,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide(color: border),
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide(color: border),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide(color: colors.primary),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Material(
                    color: colors.primary,
                    borderRadius: BorderRadius.circular(14),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: widget.onAddContact,
                      child: Container(
                        height: 44,
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        alignment: Alignment.center,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(Icons.add, size: 18, color: Colors.white),
                            SizedBox(width: 4),
                            Text(
                              'Add',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(child: _buildContent(context)),
          ],
        ),
      ),
    );
  }

  Widget _buildContent(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    if (_isLoading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline_rounded, color: colors.error, size: 38),
              const SizedBox(height: 12),
              const Text('Could not load contacts'),
              const SizedBox(height: 10),
              OutlinedButton(
                onPressed: () => _loadContacts(showLoading: true),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }
    if (_contacts.isEmpty) {
      final searching = _searchController.text.trim().isNotEmpty;
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                searching
                    ? Icons.person_search_rounded
                    : Icons.people_outline_rounded,
                size: 44,
                color: colors.primary,
              ),
              const SizedBox(height: 14),
              Text(
                searching ? 'No matching contacts' : 'No contacts found',
                style: Theme.of(
                  context,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              Text(
                searching
                    ? 'Search by another name or phone number.'
                    : 'Add someone using their Voxora number to start connecting.',
                textAlign: TextAlign.center,
                style: Theme.of(
                  context,
                ).textTheme.bodySmall?.copyWith(color: colors.secondary),
              ),
              const SizedBox(height: 18),
              if (searching)
                TextButton(
                  onPressed: _clearSearch,
                  child: const Text('Clear search'),
                )
              else
                FilledButton.icon(
                  onPressed: widget.onAddContact,
                  icon: const Icon(Icons.person_add_alt_1_rounded),
                  label: const Text('Add your first contact'),
                ),
            ],
          ),
        ),
      );
    }

    final sections = _groupContacts(_contacts);
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 2, 20, 90),
      children: [
        for (final section in sections) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 10, 4, 7),
            child: Row(
              children: [
                Text(
                  section.key,
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                    color: colors.primary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(child: Divider(color: colors.outlineVariant)),
              ],
            ),
          ),
          for (final contact in section.value)
            Card(
              margin: const EdgeInsets.only(bottom: 2),
              elevation: 0,
              color: colors.surface,
              shape: RoundedRectangleBorder(
                side: BorderSide(color: colors.outlineVariant),
                borderRadius: BorderRadius.circular(16),
              ),
              child: ListTile(
                key: ValueKey('contacts.item.${contact.id}'),
                onTap: () => _openContact(contact),
                leading: ContactAvatar(contact: contact, size: 44),
                title: Text(
                  contact.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  contact.phoneNumber,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(
                    context,
                  ).textTheme.bodySmall?.copyWith(color: colors.secondary),
                ),
                trailing: Icon(
                  Icons.chevron_right_rounded,
                  color: colors.secondary,
                ),
              ),
            ),
        ],
        const SizedBox(height: 16),
        Card(
          elevation: 0,
          color: colors.surface,
          child: const ListTile(
            leading: Icon(Icons.lock_outline_rounded),
            title: Text('Your contacts stay on this device.'),
            subtitle: Text(
              'Only the Voxora number you search for is checked against the registry.',
            ),
          ),
        ),
      ],
    );
  }
}

List<MapEntry<String, List<VoxoraContact>>> _groupContacts(
  List<VoxoraContact> contacts,
) {
  final groups = <String, List<VoxoraContact>>{};
  for (final contact in contacts) {
    final name = contact.name.trim().isEmpty
        ? contact.phoneNumber
        : contact.name;
    final initial = name[0].toUpperCase();
    final section = RegExp(r'^[A-Z]$').hasMatch(initial) ? initial : '#';
    groups.putIfAbsent(section, () => []).add(contact);
  }
  final keys = groups.keys.toList()
    ..sort((a, b) {
      if (a == '#') return 1;
      if (b == '#') return -1;
      return a.compareTo(b);
    });
  return [
    for (final key in keys)
      MapEntry(
        key,
        groups[key]!..sort(
          (a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()),
        ),
      ),
  ];
}
