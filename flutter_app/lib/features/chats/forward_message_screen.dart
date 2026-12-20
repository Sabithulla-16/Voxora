import 'dart:io';

import 'package:flutter/material.dart';

import '../../services/media_transfer_service.dart';
import '../contacts/blocked_contacts_repository.dart';
import '../contacts/contacts_repository.dart';
import 'attachments_repository.dart';
import 'conversations_repository.dart';
import 'messages_repository.dart';
import '../../services/messaging/message_transport.dart';

class ForwardMessageScreen extends StatefulWidget {
  const ForwardMessageScreen({
    required this.message,
    required this.conversationsRepository,
    required this.contactsRepository,
    required this.blockedContactsRepository,
    required this.messageTransport,
    this.attachmentsRepository,
    this.mediaTransferService,
    super.key,
  });

  final LocalMessage message;
  final ConversationsRepository conversationsRepository;
  final ContactsRepository contactsRepository;
  final BlockedContactsRepository blockedContactsRepository;
  final MessageTransport messageTransport;
  final AttachmentsRepository? attachmentsRepository;
  final MediaTransferService? mediaTransferService;

  @override
  State<ForwardMessageScreen> createState() => _ForwardMessageScreenState();
}

class _ForwardMessageScreenState extends State<ForwardMessageScreen> {
  final _searchController = TextEditingController();
  List<_ForwardRecipient> _recipients = const [];
  String? _error;
  String _query = '';
  String? _forwardingRecipient;
  LocalAttachment? _sourceAttachment;
  bool _mediaAvailable = false;
  bool _isLoading = true;

  bool get _supportsMedia =>
      widget.message.type == 'image' || widget.message.type == 'document';

  bool get _canForward =>
      widget.message.type == 'text' ||
      (_supportsMedia &&
          _mediaAvailable &&
          widget.mediaTransferService != null);

  @override
  void initState() {
    super.initState();
    _loadRecipients();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadRecipients() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        widget.conversationsRepository.getConversations(),
        widget.contactsRepository.getContacts(),
        widget.blockedContactsRepository.getBlockedNumbers(),
      ]);
      final sourceAttachment = _supportsMedia
          ? await widget.attachmentsRepository?.getAttachmentByMessageId(
              widget.message.id,
            )
          : null;
      final localPath = sourceAttachment?.localPath;
      final mediaAvailable =
          localPath != null && await File(localPath).exists();
      final conversations = results[0] as List<ConversationSummary>;
      final contacts = results[1] as List<VoxoraContact>;
      final blockedNumbers = results[2] as List<String>;
      final blocked = blockedNumbers.map(_normalizedNumber).toSet();
      final recipients = <String, _ForwardRecipient>{};

      for (final conversation in conversations) {
        final number = conversation.phoneNumber;
        if (number == null || number.trim().isEmpty) continue;
        final normalized = _normalizedNumber(number);
        if (normalized.isEmpty) continue;
        recipients.putIfAbsent(
          normalized,
          () => _ForwardRecipient(
            name: conversation.name,
            phoneNumber: number,
            initials: conversation.avatarInitials,
            isBlocked: blocked.contains(normalized),
            isRecent: true,
          ),
        );
      }

      for (final contact in contacts) {
        final normalized = _normalizedNumber(contact.phoneNumber);
        if (normalized.isEmpty) continue;
        recipients.putIfAbsent(
          normalized,
          () => _ForwardRecipient(
            name: contact.name,
            phoneNumber: contact.phoneNumber,
            initials: contact.avatarInitials,
            isBlocked: blocked.contains(normalized),
            isRecent: false,
          ),
        );
      }

      if (!mounted) return;
      setState(() {
        _recipients = recipients.values.toList(growable: false);
        _sourceAttachment = sourceAttachment;
        _mediaAvailable = mediaAvailable;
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

  Future<void> _forwardTo(_ForwardRecipient recipient) async {
    if (!_canForward || recipient.isBlocked || _forwardingRecipient != null) {
      return;
    }
    setState(() {
      _forwardingRecipient = recipient.phoneNumber;
      _error = null;
    });
    try {
      final queuedOffline = widget.message.type == 'text'
          ? (await widget.messageTransport.sendText(
              conversationId: conversationIdForPhoneNumber(
                recipient.phoneNumber,
              ),
              recipientNumber: recipient.phoneNumber,
              displayName: recipient.name,
              text: widget.message.body,
              isForwarded: true,
            )).queuedOffline
          : (await widget.mediaTransferService!.forward(
              sourceMessage: widget.message,
              recipientNumber: recipient.phoneNumber,
              displayName: recipient.name,
            )).queuedOffline;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            queuedOffline
                ? 'Forward saved to the outbox.'
                : 'Message forwarded to ${recipient.name}.',
          ),
        ),
      );
      Navigator.of(context).pop();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _forwardingRecipient = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not forward this message: $error')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final filteredRecipients = _recipients
        .where((recipient) {
          final query = _query.trim().toLowerCase();
          if (query.isEmpty) return true;
          return recipient.name.toLowerCase().contains(query) ||
              recipient.phoneNumber.toLowerCase().contains(query);
        })
        .toList(growable: false);

    return Scaffold(
      appBar: AppBar(title: const Text('Forward message')),
      body: Column(
        children: [
          _MessagePreview(
            message: widget.message,
            attachment: _sourceAttachment,
          ),
          if (!_canForward)
            _Notice(
              message: _supportsMedia
                  ? 'Download this photo or document before forwarding it.'
                  : 'Voice message forwarding is not available yet.',
            ),
          if (_error != null)
            _Notice(message: _error!, isError: true, onRetry: _loadRecipients),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
            child: TextField(
              controller: _searchController,
              onChanged: (value) => setState(() => _query = value),
              decoration: InputDecoration(
                hintText: 'Search chats or contacts',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _query.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _query = '');
                        },
                        icon: const Icon(Icons.close_rounded),
                      ),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
            ),
          ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _recipients.isEmpty
                ? const Center(
                    child: Text('No chats or contacts to forward to'),
                  )
                : filteredRecipients.isEmpty
                ? const Center(child: Text('No matching contacts'))
                : ListView.separated(
                    itemCount: filteredRecipients.length,
                    separatorBuilder: (context, index) =>
                        const Divider(height: 1, indent: 72),
                    itemBuilder: (context, index) {
                      final recipient = filteredRecipients[index];
                      final isForwarding =
                          _forwardingRecipient == recipient.phoneNumber;
                      return ListTile(
                        leading: CircleAvatar(
                          child: Text(
                            recipient.initials ?? _initials(recipient.name),
                          ),
                        ),
                        title: Text(
                          recipient.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        subtitle: Text(recipient.phoneNumber),
                        trailing: recipient.isBlocked
                            ? const Text('Blocked')
                            : isForwarding
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : recipient.isRecent
                            ? const Icon(Icons.chat_bubble_outline_rounded)
                            : null,
                        enabled:
                            _canForward &&
                            !recipient.isBlocked &&
                            _forwardingRecipient == null,
                        onTap: () => _forwardTo(recipient),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class _MessagePreview extends StatelessWidget {
  const _MessagePreview({required this.message, this.attachment});

  final LocalMessage message;
  final LocalAttachment? attachment;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.forward_rounded, size: 18, color: colors.primary),
          const SizedBox(height: 8),
          Text(
            message.body.isNotEmpty
                ? message.body
                : attachment?.fileName ??
                      (message.type == 'text' ? 'Empty message' : 'Attachment'),
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice({required this.message, this.isError = false, this.onRetry});

  final String message;
  final bool isError;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isError ? colors.errorContainer : colors.secondaryContainer,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Expanded(child: Text(message)),
          if (onRetry != null)
            IconButton(
              tooltip: 'Retry',
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded),
            ),
        ],
      ),
    );
  }
}

class _ForwardRecipient {
  const _ForwardRecipient({
    required this.name,
    required this.phoneNumber,
    required this.initials,
    required this.isBlocked,
    required this.isRecent,
  });

  final String name;
  final String phoneNumber;
  final String? initials;
  final bool isBlocked;
  final bool isRecent;
}

String _normalizedNumber(String number) {
  final digits = number.replaceAll(RegExp(r'\D'), '');
  if (digits.length > 10) return digits.substring(digits.length - 10);
  return digits;
}

String _initials(String name) {
  final words = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((word) => word.isNotEmpty);
  final result = words.take(2).map((word) => word[0].toUpperCase()).join();
  return result.isEmpty ? '?' : result;
}
