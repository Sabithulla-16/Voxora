import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../services/voxora_api.dart';
import '../../widgets/voxora_back_header.dart';
import 'blocked_contacts_repository.dart';
import 'contact_avatar.dart';
import 'contacts_repository.dart';

class ContactProfileScreen extends StatefulWidget {
  const ContactProfileScreen({
    required this.contact,
    required this.repository,
    required this.blockedContactsRepository,
    required this.onBack,
    required this.onRemoved,
    required this.onMessage,
    this.api,
    super.key,
  });

  final VoxoraContact contact;
  final ContactsRepository repository;
  final BlockedContactsRepository blockedContactsRepository;
  final VoidCallback onBack;
  final VoidCallback onRemoved;
  final ValueChanged<VoxoraContact> onMessage;
  final VoxoraApi? api;

  @override
  State<ContactProfileScreen> createState() => _ContactProfileScreenState();
}

class _ContactProfileScreenState extends State<ContactProfileScreen> {
  late VoxoraContact _contact = widget.contact;
  bool? _isBlocked;
  bool _isSaving = false;
  bool _isRefreshingProfile = false;

  @override
  void initState() {
    super.initState();
    _loadBlockedStatus();
    if (widget.api != null) {
      unawaited(_refreshServerProfile(quiet: true));
    }
  }

  Future<void> _refreshServerProfile({bool quiet = false}) async {
    final api = widget.api;
    if (api == null || _isRefreshingProfile) return;
    setState(() => _isRefreshingProfile = true);
    try {
      final result = await api.lookupNumber(_contact.phoneNumber);
      if (!mounted) return;
      final profile = result.profile;
      if (result.exists && profile != null) {
        final updated = await widget.repository.updateContactProfile(
          _contact.phoneNumber,
          about: profile.about,
          avatarKind: profile.avatarKind,
          avatarValue: profile.avatarValue,
        );
        if (mounted && updated != null) {
          setState(() => _contact = updated);
          if (!quiet) _showMessage('Profile refreshed.');
        }
      } else if (!quiet) {
        _showMessage('No public profile details were found.');
      }
    } catch (error) {
      if (!quiet && mounted) {
        _showMessage('Could not refresh profile: $error');
      }
    } finally {
      if (mounted) setState(() => _isRefreshingProfile = false);
    }
  }

  Future<void> _loadBlockedStatus() async {
    try {
      final isBlocked = await widget.blockedContactsRepository.isBlocked(
        _contact.phoneNumber,
      );
      if (mounted) setState(() => _isBlocked = isBlocked);
    } catch (error) {
      if (mounted) {
        setState(() => _isBlocked = null);
        _showMessage('Could not load block status: $error');
      }
    }
  }

  Future<void> _editName() async {
    var editedName = _contact.name;
    final name = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Edit contact name'),
        content: TextFormField(
          autofocus: true,
          textCapitalization: TextCapitalization.words,
          maxLength: 40,
          onChanged: (value) => editedName = value,
          decoration: const InputDecoration(labelText: 'Name'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, editedName.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (name == null || name.trim().isEmpty) return;

    setState(() => _isSaving = true);
    try {
      final updated = await widget.repository.updateContactName(
        _contact.phoneNumber,
        name,
      );
      if (!mounted) return;
      if (updated == null) {
        throw StateError('This contact is no longer saved.');
      }
      setState(() => _contact = updated);
    } catch (error) {
      if (mounted) _showMessage('Could not update contact: $error');
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _removeContact() async {
    final shouldRemove = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Remove contact?'),
        content: Text(
          '${_contact.name} will be removed from your local contacts. '
          'Conversation history will be preserved.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (shouldRemove != true) return;
    try {
      final removed = await widget.repository.deleteContact(
        _contact.phoneNumber,
      );
      if (!removed) throw StateError('This contact is no longer saved.');
      if (mounted) widget.onRemoved();
    } catch (error) {
      if (mounted) _showMessage('Could not remove contact: $error');
    }
  }

  Future<void> _copyNumber() async {
    await Clipboard.setData(ClipboardData(text: _contact.phoneNumber));
    if (mounted) _showMessage('Number copied');
  }

  Future<void> _toggleBlockStatus() async {
    final isBlocked = _isBlocked;
    if (isBlocked == null || _isSaving) return;
    final shouldBlock = !isBlocked;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(shouldBlock ? 'Block contact?' : 'Unblock contact?'),
        content: Text(
          shouldBlock
              ? 'Voxora will block this contact. If the server is unavailable, '
                    'the block will be kept locally and retried.'
              : '${_contact.name} will be able to message and call you again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(shouldBlock ? 'Block' : 'Unblock'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _isSaving = true);
    try {
      if (shouldBlock) {
        final synced = await widget.blockedContactsRepository.block(
          _contact.phoneNumber,
        );
        if (mounted) {
          setState(() => _isBlocked = true);
          _showMessage(
            synced
                ? '${_contact.name} blocked'
                : 'Blocked locally; server sync will retry when available.',
          );
        }
      } else {
        await widget.blockedContactsRepository.unblock(_contact.phoneNumber);
        if (mounted) {
          setState(() => _isBlocked = false);
          _showMessage('${_contact.name} unblocked');
        }
      }
    } catch (error) {
      if (mounted) _showMessage('Could not update block status: $error');
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            VoxoraBackHeader(
              title: 'Contact Info',
              onBack: widget.onBack,
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (widget.api != null)
                    IconButton(
                      tooltip: 'Refresh profile',
                      onPressed: _isRefreshingProfile
                          ? null
                          : () => _refreshServerProfile(quiet: false),
                      icon: _isRefreshingProfile
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.refresh_rounded, size: 20),
                    ),
                  IconButton(
                    tooltip: 'Edit contact name',
                    onPressed: _isSaving ? null : _editName,
                    icon: const Icon(Icons.edit_outlined, size: 20),
                  ),
                  PopupMenuButton<String>(
                    tooltip: 'Contact options',
                    onSelected: (value) {
                      if (value == 'remove') _removeContact();
                    },
                    itemBuilder: (context) => const [
                      PopupMenuItem(
                        value: 'remove',
                        child: Text('Remove contact'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 28, 20, 36),
        children: [
          Center(child: ContactAvatar(contact: _contact, size: 88)),
          const SizedBox(height: 16),
          Text(
            _contact.name,
            textAlign: TextAlign.center,
            style: Theme.of(
              context,
            ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text(
            _contact.phoneNumber,
            textAlign: TextAlign.center,
            style: Theme.of(
              context,
            ).textTheme.bodyMedium?.copyWith(color: colors.secondary),
          ),
          if ((_contact.about ?? _contact.status)?.isNotEmpty == true) ...[
            const SizedBox(height: 12),
            Text(
              _contact.about ?? _contact.status!,
              textAlign: TextAlign.center,
              style: Theme.of(
                context,
              ).textTheme.bodyMedium?.copyWith(color: colors.secondary),
            ),
          ],
          const SizedBox(height: 28),
          FilledButton.icon(
            onPressed: _isSaving || _isBlocked != false
                ? null
                : () => widget.onMessage(_contact),
            icon: const Icon(Icons.chat_bubble_outline_rounded),
            label: Text(_isBlocked == true ? 'Unblock to message' : 'Message'),
          ),
          const SizedBox(height: 16),
          if (_isBlocked == true)
            Card(
              color: colors.errorContainer,
              child: const Padding(
                padding: EdgeInsets.all(14),
                child: Text(
                  'This contact is blocked. Messages to them will not be sent '
                  'from this device.',
                ),
              ),
            ),
          OutlinedButton.icon(
            onPressed: _isSaving || _isBlocked == null
                ? null
                : _toggleBlockStatus,
            icon: Icon(
              _isBlocked == true ? Icons.shield_outlined : Icons.block_rounded,
            ),
            label: Text(
              _isBlocked == true ? 'Unblock contact' : 'Block contact',
            ),
          ),
          const SizedBox(height: 16),
          Card(
            elevation: 0,
            color: colors.surface,
            shape: RoundedRectangleBorder(
              side: BorderSide(color: colors.outlineVariant),
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.phone_rounded),
                  title: const Text('Voxora Number'),
                  subtitle: Text(_contact.phoneNumber),
                  trailing: IconButton(
                    tooltip: 'Copy number',
                    onPressed: _copyNumber,
                    icon: const Icon(Icons.copy_rounded),
                  ),
                ),
                const Divider(height: 1, indent: 56),
                ListTile(
                  leading: const Icon(Icons.contacts_outlined),
                  title: const Text('Added to Contacts'),
                  subtitle: const Text('Saved locally on this device'),
                ),
                if (_contact.status?.isNotEmpty == true) ...[
                  const Divider(height: 1, indent: 56),
                  ListTile(
                    leading: const Icon(Icons.notes_rounded),
                    title: const Text('Status'),
                    subtitle: Text(_contact.status!),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: _isSaving ? null : _removeContact,
            icon: const Icon(Icons.person_remove_outlined),
            label: const Text('Remove contact'),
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
