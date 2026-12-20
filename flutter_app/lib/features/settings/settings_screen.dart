import 'package:flutter/material.dart';

import '../../widgets/voxora_brand_header.dart';
import 'privacy_settings_repository.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({
    required this.onOpenPrivacy,
    required this.onOpenBlockedContacts,
    this.onOpenProfile,
    this.onOpenAccount,
    this.onOpenAppearance,
    this.onOpenNotifications,
    this.onOpenStorage,
    this.onOpenCalling,
    this.onOpenSecurity,
    super.key,
  });

  final VoidCallback onOpenPrivacy;
  final VoidCallback onOpenBlockedContacts;
  final VoidCallback? onOpenProfile;
  final VoidCallback? onOpenAccount;
  final VoidCallback? onOpenAppearance;
  final VoidCallback? onOpenNotifications;
  final VoidCallback? onOpenStorage;
  final VoidCallback? onOpenCalling;
  final VoidCallback? onOpenSecurity;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final bg = theme.scaffoldBackgroundColor;
    final surface = colors.surface;
    final border = theme.dividerColor;
    final accent = colors.primary;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const VoxoraBrandHeader(
              padding: EdgeInsets.fromLTRB(16, 4, 16, 4),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  // Editorial Title
                  Padding(
                    padding: const EdgeInsets.only(bottom: 18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Settings',
                          style: TextStyle(
                            fontSize: 28,
                            height: 34 / 28,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.6,
                            color: textColor,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Make Voxora yours.',
                          style: TextStyle(fontSize: 13, color: secondary),
                        ),
                      ],
                    ),
                  ),

                  // Profile Shortcut Card
                  if (onOpenProfile != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 22),
                      child: Material(
                        color: surface,
                        borderRadius: BorderRadius.circular(18),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(18),
                          onTap: onOpenProfile,
                          child: Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: border, width: 1),
                            ),
                            child: Row(
                              children: [
                                Stack(
                                  clipBehavior: Clip.none,
                                  children: [
                                    Container(
                                      width: 54,
                                      height: 54,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        color: accent.withValues(alpha: 0.14),
                                      ),
                                      alignment: Alignment.center,
                                      child: Icon(
                                        Icons.person_rounded,
                                        color: accent,
                                        size: 28,
                                      ),
                                    ),
                                    Positioned(
                                      right: 1,
                                      bottom: 1,
                                      child: Container(
                                        width: 13,
                                        height: 13,
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF10B981),
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color: surface,
                                            width: 2,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Flexible(
                                            child: Text(
                                              'My Profile',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: 16,
                                                fontWeight: FontWeight.w600,
                                                color: textColor,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 8,
                                              vertical: 2,
                                            ),
                                            decoration: BoxDecoration(
                                              color: const Color.fromRGBO(
                                                217,
                                                119,
                                                87,
                                                0.15,
                                              ),
                                              borderRadius:
                                                  BorderRadius.circular(999),
                                            ),
                                            child: Text(
                                              'Active',
                                              style: TextStyle(
                                                fontSize: 10,
                                                fontWeight: FontWeight.w700,
                                                color: accent,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        'Display name, about, and avatar',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 13,
                                          color: secondary,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Icon(
                                  Icons.chevron_right_rounded,
                                  size: 18,
                                  color: secondary,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),

                  // SECTION A: PREFERENCES
                  if (onOpenAppearance != null ||
                      onOpenNotifications != null) ...[
                    _SettingsSectionLabel(text: 'PREFERENCES', color: secondary),
                    _SettingsCardGroup(
                      surface: surface,
                      border: border,
                      children: [
                        if (onOpenAppearance != null)
                          _SettingsRow(
                            icon: Icons.wb_sunny_outlined,
                            accent: accent,
                            title: 'Appearance',
                            subtitle: 'Customize your app appearance.',
                            textColor: textColor,
                            secondary: secondary,
                            onTap: onOpenAppearance!,
                          ),
                        if (onOpenAppearance != null &&
                            onOpenNotifications != null)
                          Divider(
                            height: 1,
                            thickness: 1,
                            indent: 50,
                            color: border,
                          ),
                        if (onOpenNotifications != null)
                          _SettingsRow(
                            icon: Icons.notifications_none_rounded,
                            accent: accent,
                            title: 'Notifications',
                            subtitle: 'Manage message and call notifications.',
                            textColor: textColor,
                            secondary: secondary,
                            onTap: onOpenNotifications!,
                          ),
                      ],
                    ),
                    const SizedBox(height: 22),
                  ],

                  // SECTION B: PRIVACY & SECURITY
                  _SettingsSectionLabel(
                    text: 'PRIVACY & SECURITY',
                    color: secondary,
                  ),
                  _SettingsCardGroup(
                    surface: surface,
                    border: border,
                    children: [
                      _SettingsRow(
                        icon: Icons.verified_user_outlined,
                        accent: accent,
                        title: 'Privacy',
                        subtitle: 'Control your privacy and visibility.',
                        textColor: textColor,
                        secondary: secondary,
                        onTap: onOpenPrivacy,
                      ),
                      if (onOpenSecurity != null) ...[
                        Divider(
                          height: 1,
                          thickness: 1,
                          indent: 50,
                          color: border,
                        ),
                        _SettingsRow(
                          icon: Icons.lock_outline_rounded,
                          accent: accent,
                          title: 'Security',
                          subtitle: 'Manage passcode lock and device security.',
                          textColor: textColor,
                          secondary: secondary,
                          onTap: onOpenSecurity!,
                        ),
                      ],
                      Divider(
                        height: 1,
                        thickness: 1,
                        indent: 50,
                        color: border,
                      ),
                      _SettingsRow(
                        icon: Icons.person_remove_outlined,
                        accent: accent,
                        title: 'Blocked contacts',
                        subtitle: 'Manage blocked Voxora users.',
                        textColor: textColor,
                        secondary: secondary,
                        onTap: onOpenBlockedContacts,
                      ),
                    ],
                  ),
                  const SizedBox(height: 22),

                  // SECTION C: STORAGE & DATA
                  if (onOpenStorage != null || onOpenCalling != null) ...[
                    _SettingsSectionLabel(
                      text: 'STORAGE & DATA',
                      color: secondary,
                    ),
                    _SettingsCardGroup(
                      surface: surface,
                      border: border,
                      children: [
                        if (onOpenStorage != null)
                          _SettingsRow(
                            icon: Icons.storage_rounded,
                            accent: accent,
                            title: 'Storage & Data',
                            subtitle:
                                'Manage locally stored messages and media.',
                            textColor: textColor,
                            secondary: secondary,
                            onTap: onOpenStorage!,
                          ),
                        if (onOpenStorage != null && onOpenCalling != null)
                          Divider(
                            height: 1,
                            thickness: 1,
                            indent: 50,
                            color: border,
                          ),
                        if (onOpenCalling != null)
                          _SettingsRow(
                            icon: Icons.call_outlined,
                            accent: accent,
                            title: 'Network & Calling',
                            subtitle:
                                'Configure calling, data usage, and connection preferences.',
                            textColor: textColor,
                            secondary: secondary,
                            onTap: onOpenCalling!,
                          ),
                      ],
                    ),
                    const SizedBox(height: 22),
                  ],

                  // SECTION D: ACCOUNT
                  if (onOpenAccount != null) ...[
                    _SettingsSectionLabel(text: 'ACCOUNT', color: secondary),
                    _SettingsCardGroup(
                      surface: surface,
                      border: border,
                      children: [
                        _SettingsRow(
                          icon: Icons.manage_accounts_outlined,
                          accent: accent,
                          title: 'Account',
                          subtitle:
                              'Number details, password, log out, and deletion.',
                          textColor: textColor,
                          secondary: secondary,
                          onTap: onOpenAccount!,
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SettingsSectionLabel extends StatelessWidget {
  const _SettingsSectionLabel({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.8,
          color: color,
        ),
      ),
    );
  }
}

class _SettingsCardGroup extends StatelessWidget {
  const _SettingsCardGroup({
    required this.surface,
    required this.border,
    required this.children,
  });

  final Color surface;
  final Color border;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: Container(
        decoration: BoxDecoration(
          color: surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: border, width: 1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        ),
      ),
    );
  }
}

class _SettingsRow extends StatelessWidget {
  const _SettingsRow({
    required this.icon,
    required this.accent,
    required this.title,
    required this.subtitle,
    required this.textColor,
    required this.secondary,
    required this.onTap,
  });

  final IconData icon;
  final Color accent;
  final String title;
  final String subtitle;
  final Color textColor;
  final Color secondary;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
        child: Row(
          children: [
            Icon(icon, size: 20, color: accent),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w500,
                      color: textColor,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: TextStyle(
                      fontSize: 13,
                      height: 18 / 13,
                      color: secondary,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Icon(Icons.chevron_right_rounded, size: 18, color: secondary),
          ],
        ),
      ),
    );
  }
}

class PrivacySettingsScreen extends StatefulWidget {
  const PrivacySettingsScreen({required this.repository, super.key});

  final PrivacySettingsRepository repository;

  @override
  State<PrivacySettingsScreen> createState() => _PrivacySettingsScreenState();
}

class _PrivacySettingsScreenState extends State<PrivacySettingsScreen> {
  bool? _readReceiptsEnabled;
  bool? _linkPreviewsEnabled;
  bool? _typingIndicatorsEnabled;
  bool _typingSyncPending = false;
  String? _typingSyncError;
  bool _isLoading = true;
  bool _isSaving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadPreference();
  }

  Future<void> _loadPreference() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final enabled = await widget.repository.readReceiptsEnabled();
      final linkPreviewsEnabled = await widget.repository.linkPreviewsEnabled();
      final typingEnabled = await widget.repository.typingIndicatorsEnabled();
      final typingSyncPending = await widget.repository
          .typingIndicatorsPendingSync();
      final typingSyncError = await widget.repository
          .typingIndicatorsSyncError();
      if (mounted) {
        setState(() {
          _readReceiptsEnabled = enabled;
          _linkPreviewsEnabled = linkPreviewsEnabled;
          _typingIndicatorsEnabled = typingEnabled;
          _typingSyncPending = typingSyncPending;
          _typingSyncError = typingSyncError;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _setReadReceipts(bool enabled) async {
    setState(() => _isSaving = true);
    try {
      await widget.repository.setReadReceiptsEnabled(enabled);
      if (mounted) {
        setState(() {
          _readReceiptsEnabled = enabled;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save privacy setting: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _setLinkPreviews(bool enabled) async {
    setState(() => _isSaving = true);
    try {
      await widget.repository.setLinkPreviewsEnabled(enabled);
      if (mounted) {
        setState(() {
          _linkPreviewsEnabled = enabled;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save privacy setting: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _setTypingIndicators(bool enabled) async {
    setState(() => _isSaving = true);
    try {
      await widget.repository.setTypingIndicatorsEnabled(enabled);
      if (mounted) {
        setState(() {
          _typingIndicatorsEnabled = enabled;
          _typingSyncPending = true;
          _typingSyncError = null;
          _error = null;
        });
      }
      await _syncTypingPreference();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save privacy setting: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _retryTypingSync() async {
    setState(() => _isSaving = true);
    try {
      await _syncTypingPreference();
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _syncTypingPreference() async {
    try {
      await widget.repository.syncTypingIndicators();
      if (!mounted) return;
      setState(() {
        _typingSyncPending = false;
        _typingSyncError = null;
      });
    } catch (error) {
      final pending = await widget.repository.typingIndicatorsPendingSync();
      final syncError = await widget.repository.typingIndicatorsSyncError();
      if (!mounted) return;
      setState(() {
        _typingSyncPending = pending;
        _typingSyncError = syncError ?? error.toString();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _typingSyncPending
                ? 'Saved on this device; server sync is pending: $error'
                : 'Could not load the typing preference from the server: '
                      '$error',
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final surface = colors.surface;
    final border = theme.dividerColor;
    final accent = colors.primary;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            Container(
              height: 56,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Material(
                    color: surface,
                    shape: CircleBorder(
                      side: BorderSide(color: border, width: 1),
                    ),
                    child: InkWell(
                      customBorder: const CircleBorder(),
                      onTap: () => Navigator.of(context).maybePop(),
                      child: SizedBox(
                        width: 38,
                        height: 38,
                        child: Icon(
                          Icons.chevron_left,
                          size: 20,
                          color: textColor,
                        ),
                      ),
                    ),
                  ),
                  Text(
                    'Privacy',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                      color: textColor,
                    ),
                  ),
                  const SizedBox(width: 38),
                ],
              ),
            ),
            Expanded(
              child: _isLoading
                  ? Center(child: CircularProgressIndicator(color: accent))
                  : _error != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Could not load privacy settings: $_error',
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 12),
                            OutlinedButton(
                              onPressed: _loadPreference,
                              child: const Text('Try again'),
                            ),
                          ],
                        ),
                      ),
                    )
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(bottom: 24),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text.rich(
                                TextSpan(
                                  text: 'Your privacy. ',
                                  style: TextStyle(
                                    fontSize: 26,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: -0.5,
                                    color: textColor,
                                  ),
                                  children: [
                                    TextSpan(
                                      text: 'Your rules.',
                                      style: TextStyle(color: accent),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Control what others see and how links are fetched on your device.',
                                style: TextStyle(
                                  fontSize: 15,
                                  height: 22 / 15,
                                  color: secondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        _SettingsSectionLabel(
                          text: 'MESSAGING & VISIBILITY',
                          color: secondary,
                        ),
                        _SettingsCardGroup(
                          surface: surface,
                          border: border,
                          children: [
                            SwitchListTile(
                              secondary: Icon(
                                Icons.done_all_rounded,
                                color: accent,
                                size: 20,
                              ),
                              title: Text(
                                'Read receipts',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w500,
                                  color: textColor,
                                ),
                              ),
                              subtitle: Text(
                                'Send read receipts for messages you have read. When off, you will not see read receipts from others.',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: secondary,
                                ),
                              ),
                              value: _readReceiptsEnabled ?? true,
                              activeTrackColor: accent,
                              inactiveTrackColor: border,
                              thumbColor: WidgetStateProperty.all(Colors.white),
                              trackOutlineColor: WidgetStateProperty.all(
                                Colors.transparent,
                              ),
                              onChanged: _isSaving ? null : _setReadReceipts,
                            ),
                            Divider(
                              height: 1,
                              thickness: 1,
                              indent: 50,
                              color: border,
                            ),
                            SwitchListTile(
                              secondary: Icon(
                                Icons.link_rounded,
                                color: accent,
                                size: 20,
                              ),
                              title: Text(
                                'Link previews',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w500,
                                  color: textColor,
                                ),
                              ),
                              subtitle: Text(
                                'When enabled, this device may fetch preview details for HTTPS links you send. Recipients do not fetch them.',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: secondary,
                                ),
                              ),
                              value: _linkPreviewsEnabled ?? false,
                              activeTrackColor: accent,
                              inactiveTrackColor: border,
                              thumbColor: WidgetStateProperty.all(Colors.white),
                              trackOutlineColor: WidgetStateProperty.all(
                                Colors.transparent,
                              ),
                              onChanged: _isSaving ? null : _setLinkPreviews,
                            ),
                            Divider(
                              height: 1,
                              thickness: 1,
                              indent: 50,
                              color: border,
                            ),
                            SwitchListTile(
                              secondary: Icon(
                                Icons.keyboard_outlined,
                                color: accent,
                                size: 20,
                              ),
                              title: Text(
                                'Typing indicators',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w500,
                                  color: textColor,
                                ),
                              ),
                              subtitle: Text(
                                'Show when you are typing and see typing indicators from others.',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: secondary,
                                ),
                              ),
                              value: _typingIndicatorsEnabled ?? true,
                              activeTrackColor: accent,
                              inactiveTrackColor: border,
                              thumbColor: WidgetStateProperty.all(Colors.white),
                              trackOutlineColor: WidgetStateProperty.all(
                                Colors.transparent,
                              ),
                              onChanged: _isSaving
                                  ? null
                                  : _setTypingIndicators,
                            ),
                          ],
                        ),
                        if (_typingSyncPending || _typingSyncError != null) ...[
                          const SizedBox(height: 16),
                          _SettingsCardGroup(
                            surface: surface,
                            border: border,
                            children: [
                              ListTile(
                                leading: Icon(
                                  Icons.cloud_sync_outlined,
                                  color: accent,
                                ),
                                title: Text(
                                  _typingSyncPending
                                      ? 'Typing preference sync pending'
                                      : 'Could not load typing preference',
                                ),
                                subtitle: Text(
                                  _typingSyncError ??
                                      'Will retry when the messaging connection is restored.',
                                ),
                                trailing: IconButton(
                                  tooltip: 'Retry typing preference sync',
                                  onPressed: _isSaving
                                      ? null
                                      : _retryTypingSync,
                                  icon: const Icon(Icons.refresh_rounded),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
