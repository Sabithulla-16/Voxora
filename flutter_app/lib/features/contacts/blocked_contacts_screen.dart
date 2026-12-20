import 'package:flutter/material.dart';

import '../../widgets/voxora_back_header.dart';
import 'blocked_contacts_repository.dart';
import 'contacts_repository.dart';

class BlockedContactsScreen extends StatefulWidget {
  const BlockedContactsScreen({
    required this.repository,
    required this.contactsRepository,
    super.key,
  });

  final BlockedContactsRepository repository;
  final ContactsRepository contactsRepository;

  @override
  State<BlockedContactsScreen> createState() => _BlockedContactsScreenState();
}

class _BlockedContactsScreenState extends State<BlockedContactsScreen> {
  List<_BlockedContactView> _contacts = const [];
  String? _error;
  String? _syncError;
  bool _isLoading = true;
  String? _unblockingNumber;

  @override
  void initState() {
    super.initState();
    _loadContacts();
  }

  Future<void> _loadContacts() async {
    setState(() {
      _isLoading = true;
      _error = null;
      _syncError = null;
    });
    try {
      await widget.repository.syncWithServer();
    } catch (error) {
      _syncError = error.toString();
    }

    try {
      final numbers = await widget.repository.getBlockedNumbers();
      final contacts = await Future.wait(
        numbers.map((number) async {
          final contact = await widget.contactsRepository.getContactByNumber(
            number,
          );
          return _BlockedContactView(
            phoneNumber: number,
            name: contact?.name ?? number,
          );
        }),
      );
      if (!mounted) return;
      setState(() {
        _contacts = contacts;
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _isLoading = false;
      });
    }
  }

  Future<void> _unblock(_BlockedContactView contact) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Unblock contact?'),
        content: Text(
          '${contact.name} will be able to message and call you again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Unblock'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _unblockingNumber = contact.phoneNumber);
    try {
      await widget.repository.unblock(contact.phoneNumber);
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('${contact.name} unblocked')));
      await _loadContacts();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not unblock contact: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _unblockingNumber = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'Blocked contacts'),
            Expanded(
              child: _isLoading
                  ? Center(child: CircularProgressIndicator(color: colors.primary))
                  : _error != null
                  ? _BlockedContactsError(error: _error!, onRetry: _loadContacts)
                  : RefreshIndicator(
                      onRefresh: _loadContacts,
                      child: ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                        children: [
                          if (_syncError != null)
                            _SyncWarning(
                              message: _syncError!,
                              onRetry: _loadContacts,
                            ),
                          if (_contacts.isEmpty)
                    const Padding(
                      padding: EdgeInsets.fromLTRB(28, 72, 28, 24),
                      child: Column(
                        children: [
                          Icon(Icons.shield_outlined, size: 44),
                          SizedBox(height: 12),
                          Text(
                            'No blocked contacts',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                          SizedBox(height: 6),
                          Text(
                            'People you block will appear here.',
                            textAlign: TextAlign.center,
                          ),
                        ],
                      ),
                    )
                  else
                    for (final contact in _contacts)
                      ListTile(
                        leading: CircleAvatar(
                          child: Text(_initials(contact.name)),
                        ),
                        title: Text(contact.name),
                        subtitle: Text(contact.phoneNumber),
                        trailing: TextButton(
                          onPressed: _unblockingNumber == null
                              ? () => _unblock(contact)
                              : null,
                          child: _unblockingNumber == contact.phoneNumber
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Text('Unblock'),
                        ),
                      ),
                ],
              ),
            ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BlockedContactsError extends StatelessWidget {
  const _BlockedContactsError({required this.error, required this.onRetry});

  final String error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Could not load blocked contacts: $error',
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
          ],
        ),
      ),
    );
  }
}

class _SyncWarning extends StatelessWidget {
  const _SyncWarning({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.all(12),
      color: colors.errorContainer,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Could not sync with the server'),
            const SizedBox(height: 4),
            Text(message),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(onPressed: onRetry, child: const Text('Retry')),
            ),
          ],
        ),
      ),
    );
  }
}

class _BlockedContactView {
  const _BlockedContactView({required this.phoneNumber, required this.name});

  final String phoneNumber;
  final String name;
}

String _initials(String value) {
  final words = value.trim().split(RegExp(r'\s+'));
  if (words.length > 1) {
    return '${words.first[0]}${words[1][0]}'.toUpperCase();
  }
  final end = value.length < 2 ? value.length : 2;
  return value.substring(0, end).toUpperCase();
}
