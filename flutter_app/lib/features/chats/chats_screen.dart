import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';

import '../../widgets/voxora_brand_header.dart';
import 'conversations_repository.dart';

class ChatsScreen extends StatefulWidget {
  const ChatsScreen({
    required this.repository,
    required this.onConversationPressed,
    required this.onStartConversation,
    this.offline = false,
    super.key,
  });

  final ConversationsRepository repository;
  final Future<void> Function(ConversationSummary) onConversationPressed;
  final VoidCallback onStartConversation;
  final bool offline;

  @override
  State<ChatsScreen> createState() => _ChatsScreenState();
}

class _ChatsScreenState extends State<ChatsScreen> {
  final _searchController = TextEditingController();
  Timer? _searchDebounce;
  List<ConversationSummary> _conversations = const [];
  String? _error;
  bool _isLoading = true;
  int _requestVersion = 0;

  @override
  void initState() {
    super.initState();
    _loadConversations(showLoading: true);
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadConversations({
    String? query,
    bool showLoading = false,
  }) async {
    final requestVersion = ++_requestVersion;
    if (showLoading && mounted) {
      setState(() {
        _isLoading = true;
        _error = null;
      });
    }

    try {
      final search = query ?? _searchController.text;
      final conversations = search.trim().isEmpty
          ? await widget.repository.getConversations()
          : await widget.repository.searchConversations(search);
      if (!mounted || requestVersion != _requestVersion) return;
      setState(() {
        _conversations = conversations;
        _error = null;
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted || requestVersion != _requestVersion) return;
      setState(() {
        _error = error.toString();
        _isLoading = false;
      });
    }
  }

  void _onSearchChanged(String query) {
    _requestVersion++;
    setState(() {});
    _searchDebounce?.cancel();
    _searchDebounce = Timer(
      const Duration(milliseconds: 220),
      () => _loadConversations(query: query),
    );
  }

  void _clearSearch() {
    _searchDebounce?.cancel();
    _searchController.clear();
    setState(() {});
    _loadConversations(query: '');
  }

  Future<void> _openConversation(ConversationSummary conversation) async {
    await widget.onConversationPressed(conversation);
    if (mounted) await _loadConversations();
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      floatingActionButton: FloatingActionButton(
        tooltip: 'Start new conversation',
        onPressed: widget.onStartConversation,
        elevation: 4,
        child: const Icon(Icons.chat_rounded, size: 24),
      ),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const VoxoraBrandHeader(
              padding: EdgeInsets.fromLTRB(16, 4, 16, 4),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Messages',
                    style: textTheme.headlineMedium?.copyWith(
                      fontSize: 28,
                      height: 34 / 28,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.6,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Your conversations, all in one place.',
                    style: textTheme.bodySmall?.copyWith(
                      fontSize: 12,
                      color: colors.secondary,
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: SizedBox(
                height: 44,
                child: TextField(
                  controller: _searchController,
                  onChanged: _onSearchChanged,
                  textInputAction: TextInputAction.search,
                  decoration: InputDecoration(
                    hintText: 'Search conversations',
                    hintStyle: TextStyle(color: colors.secondary, fontSize: 14),
                    prefixIcon: Icon(
                      Icons.search_rounded,
                      size: 17,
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
                      borderRadius: BorderRadius.circular(20),
                      borderSide: BorderSide(color: colors.outlineVariant),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(20),
                      borderSide: BorderSide(color: colors.outlineVariant),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(20),
                      borderSide: BorderSide(color: colors.primary),
                    ),
                  ),
                ),
              ),
            ),
            if (widget.offline)
              MaterialBanner(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 8,
                ),
                leading: const Icon(Icons.cloud_off_outlined),
                content: const Text(
                  'Offline — showing conversations saved on this device.',
                ),
                actions: const [SizedBox.shrink()],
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
      return ListView.builder(
        itemCount: 5,
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
        itemBuilder: (context, index) => const _ConversationSkeleton(),
      );
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline, color: colors.error, size: 36),
              const SizedBox(height: 12),
              Text(
                'Failed to load conversations',
                style: Theme.of(context).textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                _error!,
                style: Theme.of(
                  context,
                ).textTheme.bodySmall?.copyWith(color: colors.secondary),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: () => _loadConversations(showLoading: true),
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Tap to Retry'),
              ),
            ],
          ),
        ),
      );
    }
    if (_conversations.isEmpty) return _buildEmptyState(context);

    return RefreshIndicator(
      onRefresh: () => _loadConversations(),
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 96),
        itemCount: _conversations.length + 1,
        separatorBuilder: (context, index) => Divider(
          height: 1,
          indent: 74,
          color: Theme.of(context).dividerColor,
        ),
        itemBuilder: (context, index) {
          if (index == _conversations.length) {
            return const _FooterPill();
          }
          final conversation = _conversations[index];
          return _ConversationRow(
            conversation: conversation,
            onPressed: () => _openConversation(conversation),
          );
        },
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final query = _searchController.text.trim();
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(28, 12, 28, 80),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _EmptySoundwave(color: colors.primary, surface: colors.surface),
            const SizedBox(height: 26),
            Text.rich(
              TextSpan(
                style: Theme.of(
                  context,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                children: [
                  const TextSpan(text: 'Your conversations '),
                  TextSpan(
                    text: 'start here.',
                    style: TextStyle(color: colors.primary),
                  ),
                ],
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              query.isNotEmpty
                  ? 'No conversations matching "$query".'
                  : 'Find people you know on Voxora and start your first conversation.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: colors.secondary,
                height: 1.5,
              ),
            ),
            if (query.isEmpty) ...[
              const SizedBox(height: 20),
              FilledButton.icon(
                onPressed: widget.onStartConversation,
                icon: const Icon(Icons.add_rounded),
                label: const Text('Start a Conversation'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ConversationRow extends StatelessWidget {
  const _ConversationRow({required this.conversation, required this.onPressed});

  final ConversationSummary conversation;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final unread = conversation.unreadCount > 0;
    final preview = _previewFor(conversation.lastMessage);

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onPressed,
        child: SizedBox(
          height: 73,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
            child: Row(
              children: [
                ConversationAvatar(conversation: conversation),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    conversation.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodyMedium
                                        ?.copyWith(fontWeight: FontWeight.w600),
                                  ),
                                ),
                                if (conversation.isMuted) ...[
                                  const SizedBox(width: 5),
                                  Icon(
                                    Icons.volume_off_rounded,
                                    size: 14,
                                    color: colors.secondary,
                                  ),
                                ],
                              ],
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            conversation.lastMessageTime,
                            style: Theme.of(context).textTheme.labelSmall
                                ?.copyWith(
                                  color: unread
                                      ? colors.primary
                                      : colors.secondary,
                                  fontWeight: unread
                                      ? FontWeight.w600
                                      : FontWeight.normal,
                                ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          if (conversation.isOutgoing) ...[
                            _DeliveryIndicator(
                              status: conversation.deliveryStatus,
                            ),
                            const SizedBox(width: 3),
                          ],
                          if (preview.icon != null) ...[
                            Icon(preview.icon, size: 14, color: colors.primary),
                            const SizedBox(width: 4),
                          ],
                          Expanded(
                            child: Text(
                              preview.text,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.bodySmall
                                  ?.copyWith(
                                    color: unread
                                        ? colors.onSurface
                                        : colors.secondary,
                                    fontWeight: unread
                                        ? FontWeight.w500
                                        : FontWeight.normal,
                                  ),
                            ),
                          ),
                          if (unread) ...[
                            const SizedBox(width: 8),
                            Container(
                              constraints: const BoxConstraints(minWidth: 20),
                              height: 20,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 6,
                              ),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: colors.primary,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                conversation.unreadCount.toString(),
                                style: Theme.of(context).textTheme.labelSmall
                                    ?.copyWith(
                                      color: colors.onPrimary,
                                      fontWeight: FontWeight.w700,
                                    ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class ConversationAvatar extends StatelessWidget {
  const ConversationAvatar({required this.conversation, super.key});

  final ConversationSummary conversation;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final initials = conversation.avatarInitials?.trim().isNotEmpty == true
        ? conversation.avatarInitials!.trim()
        : _initialsFor(conversation.name);
    final preset = conversation.avatarKind == 'preset'
        ? _avatarPresets[conversation.avatarValue]
        : null;
    final avatarColor = conversation.avatarKind == 'initial'
        ? _avatarColor(conversation.avatarValue)
        : null;
    final avatarPath = conversation.avatarUri;

    return SizedBox(
      width: 48,
      height: 48,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          ClipOval(
            child: preset != null
                ? Container(
                    width: 48,
                    height: 48,
                    color: preset.background,
                    alignment: Alignment.center,
                    child: Icon(preset.icon, color: Colors.white, size: 25),
                  )
                : avatarPath != null && avatarPath.isNotEmpty
                ? _avatarImage(avatarPath, initials, avatarColor, colors)
                : _initialsAvatar(context, initials, avatarColor, colors),
          ),
          if (conversation.isOnline)
            Positioned(
              right: 0,
              bottom: 0,
              child: Container(
                width: 13,
                height: 13,
                decoration: BoxDecoration(
                  color: const Color(0xFF10B981),
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: Theme.of(context).scaffoldBackgroundColor,
                    width: 2,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _initialsAvatar(
    BuildContext context,
    String initials,
    Color? color,
    ColorScheme colors,
  ) {
    return Container(
      width: 48,
      height: 48,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color ?? colors.surface,
        border: color == null
            ? Border.all(color: Theme.of(context).dividerColor)
            : null,
        shape: BoxShape.circle,
      ),
      child: Text(
        initials,
        style: TextStyle(
          color: color == null ? colors.primary : Colors.white,
          fontWeight: FontWeight.w700,
          fontSize: 15,
        ),
      ),
    );
  }
}

class _DeliveryIndicator extends StatelessWidget {
  const _DeliveryIndicator({required this.status});

  final String? status;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final IconData? icon;
    final Color color;
    switch (status) {
      case 'pending':
        icon = Icons.schedule_rounded;
        color = colors.secondary;
        break;
      case 'sent':
        icon = Icons.check_rounded;
        color = colors.secondary;
        break;
      case 'delivered':
        icon = Icons.done_all_rounded;
        color = colors.secondary;
        break;
      case 'read':
        icon = Icons.done_all_rounded;
        color = colors.primary;
        break;
      default:
        icon = null;
        color = colors.secondary;
        break;
    }
    if (icon == null) return const SizedBox.shrink();
    return Icon(icon, size: 15, color: color);
  }
}

class _MessagePreview {
  const _MessagePreview(this.text, this.icon);

  final String text;
  final IconData? icon;
}

_MessagePreview _previewFor(String message) {
  final lower = message.toLowerCase();
  if (message.startsWith('📷') ||
      message == 'Photo' ||
      lower.startsWith('photo')) {
    return _MessagePreview(
      message.replaceFirst(RegExp(r'^📷\s*'), ''),
      Icons.image_outlined,
    );
  }
  if (message.startsWith('📄') ||
      message == 'Document' ||
      lower.startsWith('document:') ||
      lower.endsWith('.pdf') ||
      lower.startsWith('doc_')) {
    return _MessagePreview(
      message.replaceFirst(RegExp(r'^📄\s*'), ''),
      Icons.description_outlined,
    );
  }
  if (message.startsWith('🎤') || lower.contains('voice message')) {
    return _MessagePreview(
      message.replaceFirst(RegExp(r'^🎤\s*'), ''),
      Icons.mic_none_rounded,
    );
  }
  return _MessagePreview(message, null);
}

String _initialsFor(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((part) => part.isNotEmpty);
  final initials = parts.take(2).map((part) => part[0].toUpperCase()).join();
  return initials.isEmpty ? '?' : initials;
}

Widget _avatarImage(
  String uri,
  String initials,
  Color? color,
  ColorScheme colors,
) {
  final parsed = Uri.tryParse(uri);
  final ImageProvider<Object>? imageProvider;
  if (parsed != null && (parsed.scheme == 'http' || parsed.scheme == 'https')) {
    imageProvider = NetworkImage(uri);
  } else {
    final path = parsed?.scheme == 'file' ? parsed!.toFilePath() : uri;
    imageProvider = FileImage(File(path));
  }
  return Image(
    image: imageProvider,
    width: 48,
    height: 48,
    fit: BoxFit.cover,
    errorBuilder: (context, error, stackTrace) => Container(
      width: 48,
      height: 48,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color ?? colors.surface,
        border: color == null
            ? Border.all(color: Theme.of(context).dividerColor)
            : null,
        shape: BoxShape.circle,
      ),
      child: Text(
        initials,
        style: TextStyle(
          color: color == null ? colors.primary : Colors.white,
          fontWeight: FontWeight.w700,
          fontSize: 15,
        ),
      ),
    ),
  );
}

Color? _avatarColor(String? value) {
  const colors = {
    'teal': Color(0xFF0D9488),
    'coral': Color(0xFFE58B6D),
    'amber': Color(0xFFD97706),
    'emerald': Color(0xFF059669),
    'indigo': Color(0xFF4F46E5),
    'violet': Color(0xFF7C3AED),
    'rose': Color(0xFFE11D48),
    'sky': Color(0xFF0284C7),
    'slate': Color(0xFF475569),
    'blue': Color(0xFF2563EB),
  };
  if (value == null) return null;
  final presetColor = colors[value];
  if (presetColor != null) return presetColor;
  final hex = value.replaceFirst('#', '');
  final parsed = int.tryParse(hex, radix: 16);
  if (parsed == null) return null;
  return Color(hex.length <= 6 ? 0xFF000000 | parsed : parsed);
}

class _AvatarPreset {
  const _AvatarPreset(this.icon, this.background);

  final IconData icon;
  final Color background;
}

const _avatarPresets = {
  'preset_1': _AvatarPreset(Icons.auto_awesome_rounded, Color(0xFF4F46E5)),
  'preset_2': _AvatarPreset(Icons.public_rounded, Color(0xFF0284C7)),
  'preset_3': _AvatarPreset(Icons.eco_rounded, Color(0xFF059669)),
  'preset_4': _AvatarPreset(
    Icons.local_fire_department_rounded,
    Color(0xFFE58B6D),
  ),
  'preset_5': _AvatarPreset(Icons.bolt_rounded, Color(0xFFD97706)),
  'preset_6': _AvatarPreset(Icons.verified_user_outlined, Color(0xFF0D9488)),
  'preset_7': _AvatarPreset(Icons.view_in_ar_rounded, Color(0xFF7C3AED)),
  'preset_8': _AvatarPreset(Icons.favorite_rounded, Color(0xFFE11D48)),
};

class _EmptySoundwave extends StatelessWidget {
  const _EmptySoundwave({required this.color, required this.surface});

  final Color color;
  final Color surface;

  @override
  Widget build(BuildContext context) {
    final border = Theme.of(context).dividerColor;
    return SizedBox(
      width: 164,
      height: 164,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            width: 164,
            height: 164,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: color.withValues(alpha: 0.25)),
            ),
          ),
          Container(
            width: 112,
            height: 112,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: surface,
              border: Border.all(color: border),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                for (final height in [16.0, 30.0, 42.0, 26.0, 14.0])
                  Container(
                    width: 3.5,
                    height: height,
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    decoration: BoxDecoration(
                      color: color,
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
              ],
            ),
          ),
          Positioned(
            right: 18,
            bottom: 18,
            child: Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
                border: Border.all(
                  color: Theme.of(context).scaffoldBackgroundColor,
                  width: 2,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ConversationSkeleton extends StatelessWidget {
  const _ConversationSkeleton();

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.outlineVariant;
    return SizedBox(
      height: 73,
      child: Row(
        children: [
          CircleAvatar(
            backgroundColor: color.withValues(alpha: 0.35),
            radius: 24,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _SkeletonBar(width: 150, color: color),
                const SizedBox(height: 10),
                _SkeletonBar(width: 220, color: color, height: 9),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SkeletonBar extends StatelessWidget {
  const _SkeletonBar({
    required this.width,
    required this.color,
    this.height = 11,
  });

  final double width;
  final double height;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(8),
      ),
    );
  }
}

class _FooterPill extends StatelessWidget {
  const _FooterPill();

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 20),
      child: Center(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
          decoration: BoxDecoration(
            color: colors.surface,
            border: Border.all(color: Theme.of(context).dividerColor),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.lock_rounded, size: 11, color: colors.primary),
              const SizedBox(width: 5),
              Text(
                'Direct messaging on Voxora',
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  fontSize: 11,
                  fontWeight: FontWeight.w500,
                  color: colors.secondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
