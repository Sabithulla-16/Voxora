import 'package:flutter/material.dart';

import 'conversations_repository.dart';
import 'messages_repository.dart';
import '../settings/privacy_settings_repository.dart';

class MessageInfoRouteArguments {
  const MessageInfoRouteArguments({
    required this.conversation,
    required this.message,
  });

  final ConversationSummary conversation;
  final LocalMessage message;
}

class MessageInfoScreen extends StatefulWidget {
  const MessageInfoScreen({
    required this.conversation,
    required this.message,
    required this.messagesRepository,
    required this.privacySettingsRepository,
    super.key,
  });

  final ConversationSummary conversation;
  final LocalMessage message;
  final MessagesRepository messagesRepository;
  final PrivacySettingsRepository privacySettingsRepository;

  @override
  State<MessageInfoScreen> createState() => _MessageInfoScreenState();
}

class _MessageInfoScreenState extends State<MessageInfoScreen> {
  LocalMessage? _message;
  String? _error;
  bool? _readReceiptsEnabled;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadDetails();
  }

  Future<void> _loadDetails() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final message = await widget.messagesRepository.getMessageById(
        widget.message.id,
      );
      final readReceiptsEnabled = await widget.privacySettingsRepository
          .readReceiptsEnabled();
      if (!mounted) return;
      setState(() {
        _message = message;
        _readReceiptsEnabled = readReceiptsEnabled;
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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final border = theme.dividerColor;

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            // Expo Header: arrow-back + "Message Info" / "To <displayName>"
            Container(
              constraints: const BoxConstraints(minHeight: 56),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: theme.scaffoldBackgroundColor,
                border: Border(bottom: BorderSide(color: border, width: 1)),
              ),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    icon: Icon(
                      Icons.arrow_back,
                      size: 22,
                      color: colors.onSurface,
                    ),
                  ),
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'Message Info',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w600,
                            color: colors.onSurface,
                          ),
                        ),
                        Text(
                          'To ${widget.conversation.name}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12,
                            color: colors.secondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 48),
                ],
              ),
            ),
            Expanded(
              child: _isLoading
                  ? Center(
                      child: CircularProgressIndicator(color: colors.primary),
                    )
                  : _error != null
                  ? _InfoError(error: _error!, onRetry: _loadDetails)
                  : _message == null
                  ? const _InfoError(
                      error:
                          'This message is no longer available on this device.',
                    )
                  : _buildDetails(context, _message!, colors, border),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDetails(
    BuildContext context,
    LocalMessage message,
    ColorScheme colors,
    Color border,
  ) {
    final isMine = message.senderNumber == 'me';
    final messageTime = _formatMessageTime(context, message.createdAt);
    final deliveredAt = message.deliveredAt;
    final readAt = message.readAt;

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        // Message Bubble Preview
        Align(
          alignment: isMine ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            constraints: BoxConstraints(
              maxWidth: MediaQuery.sizeOf(context).width * 0.8,
            ),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: isMine ? colors.primary : colors.surface,
              border: isMine ? null : Border.all(color: border),
              borderRadius: BorderRadius.only(
                topLeft: const Radius.circular(16),
                topRight: const Radius.circular(16),
                bottomLeft: Radius.circular(isMine ? 16 : 4),
                bottomRight: Radius.circular(isMine ? 4 : 16),
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.06),
                  blurRadius: 4,
                  offset: const Offset(0, 1),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isMine ? 'You' : widget.conversation.name,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: isMine
                        ? Colors.white.withValues(alpha: 0.8)
                        : colors.secondary,
                  ),
                ),
                const SizedBox(height: 4),
                SelectableText(
                  _displayBody(message),
                  style: TextStyle(
                    fontSize: 15,
                    height: 22 / 15,
                    color: isMine ? Colors.white : colors.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),

        // Grouped Delivery Timeline Card
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text(
            'DELIVERY STATUS',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              letterSpacing: 0.8,
              color: colors.secondary,
            ),
          ),
        ),
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: Container(
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: border, width: 1),
            ),
            child: Column(
              children: [
                _InfoRow(
                  icon: Icons.schedule_rounded,
                  iconColor: colors.primary,
                  title: 'Message time',
                  value: messageTime,
                ),
                Divider(height: 1, thickness: 1, indent: 50, color: border),
                _InfoRow(
                  icon: Icons.done_all_rounded,
                  iconColor: deliveredAt != null
                      ? colors.onSurface
                      : colors.secondary,
                  title: 'Delivered',
                  value: deliveredAt == null
                      ? 'Not recorded'
                      : _formatMessageTime(context, deliveredAt),
                ),
                Divider(height: 1, thickness: 1, indent: 50, color: border),
                _InfoRow(
                  icon: Icons.done_all_rounded,
                  iconColor: readAt != null
                      ? colors.primary
                      : colors.secondary,
                  title: 'Read',
                  value: _readStatus(context, readAt),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: Text(
            'Status: ${_statusLabel(message.status)}',
            style: TextStyle(fontSize: 12, color: colors.secondary),
          ),
        ),
      ],
    );
  }

  String _readStatus(BuildContext context, String? readAt) {
    if (_readReceiptsEnabled == false) return 'Read receipts are disabled';
    if (readAt != null) return _formatMessageTime(context, readAt);
    return 'Not read yet';
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.value,
  });

  final IconData icon;
  final Color iconColor;
  final String title;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Row(
        children: [
          Icon(icon, size: 20, color: iconColor),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w500,
                    color: colors.onSurface,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  value,
                  style: TextStyle(fontSize: 13, color: colors.secondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoError extends StatelessWidget {
  const _InfoError({required this.error, this.onRetry});

  final String error;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline_rounded, color: colors.error, size: 36),
            const SizedBox(height: 12),
            Text(error, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Try again'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

String _statusLabel(String status) => switch (status) {
  'pending' => 'Sending',
  'sent' => 'Sent',
  'delivered' => 'Delivered',
  'read' => 'Read',
  'failed' => 'Failed to send',
  _ => status,
};

String _displayBody(LocalMessage message) {
  if (message.type == 'text') return message.body;
  return switch (message.type) {
    'image' => 'Image',
    'video' => 'Video',
    'voice' => 'Voice message',
    'file' => 'File',
    _ => 'Message',
  };
}

String _formatMessageTime(BuildContext context, String value) {
  final date = DateTime.tryParse(value)?.toLocal();
  if (date == null) return value;
  final localizations = MaterialLocalizations.of(context);
  return '${localizations.formatMediumDate(date)} · '
      '${localizations.formatTimeOfDay(TimeOfDay.fromDateTime(date))}';
}
