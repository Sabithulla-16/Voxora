import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';

import 'app_preferences_repository.dart';

class NotificationSettingsScreen extends StatefulWidget {
  const NotificationSettingsScreen({
    required this.preferencesRepository,
    this.onOpenTroubleshoot,
    super.key,
  });

  final AppPreferencesRepository preferencesRepository;
  final VoidCallback? onOpenTroubleshoot;

  @override
  State<NotificationSettingsScreen> createState() =>
      _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState
    extends State<NotificationSettingsScreen>
    with WidgetsBindingObserver {
  NotificationPreferences _prefs = const NotificationPreferences();
  bool _hasSystemPermission = true;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkSystemPermission();
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _checkSystemPermission();
    }
  }

  Future<void> _checkSystemPermission() async {
    try {
      final status = await Permission.notification.status;
      if (mounted) {
        setState(() => _hasSystemPermission = status.isGranted);
      }
    } catch (_) {
      // Ignored in tests or unsupported platforms
    }
  }

  Future<void> _load() async {
    try {
      final prefs = await widget.preferencesRepository
          .getNotificationPreferences();
      if (mounted) {
        setState(() {
          _prefs = prefs;
          _isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _update(NotificationPreferences next) async {
    setState(() => _prefs = next);
    try {
      await widget.preferencesRepository.saveNotificationPreferences(next);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Could not save notification setting: $error'),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final bg = theme.scaffoldBackgroundColor;
    final surface = colors.surface;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;
    final accent = colors.primary;
    final border = theme.dividerColor;

    final previewOptions = const [
      (
        mode: 'show_all',
        label: 'Show Content',
        description:
            'Displays sender name and full message preview in local notifications.',
      ),
      (
        mode: 'name_only',
        label: 'Sender Only',
        description: 'Displays sender name, but hides message text preview.',
      ),
      (
        mode: 'hide_all',
        label: 'Hide Content',
        description:
            'Shows "Voxora: New message" with all personal details hidden.',
      ),
    ];

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Column(
          children: [
            // Header (height 56, circular back button, centered title)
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
                    'Notifications',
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

            // Body
            Expanded(
              child: _isLoading
                  ? Center(child: CircularProgressIndicator(color: accent))
                  : SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Editorial Heading
                          Padding(
                            padding: const EdgeInsets.only(bottom: 24),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text.rich(
                                  TextSpan(
                                    text: 'Stay alerted. ',
                                    style: TextStyle(
                                      fontSize: 26,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: -0.5,
                                      color: textColor,
                                    ),
                                    children: [
                                      TextSpan(
                                        text: 'Privately.',
                                        style: TextStyle(color: accent),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  'Manage how notifications appear on your device without sacrificing security.',
                                  style: TextStyle(
                                    fontSize: 15,
                                    height: 22 / 15,
                                    color: secondary,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          // System Permission Warning Banner
                          if (!_hasSystemPermission)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 20),
                              child: Material(
                                color: isDark
                                    ? const Color.fromRGBO(239, 68, 68, 0.15)
                                    : const Color.fromRGBO(239, 68, 68, 0.10),
                                borderRadius: BorderRadius.circular(16),
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(16),
                                  onTap: openAppSettings,
                                  child: Container(
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(
                                        color: const Color(0xFFEF4444),
                                        width: 1,
                                      ),
                                    ),
                                    child: Row(
                                      children: [
                                        Container(
                                          width: 36,
                                          height: 36,
                                          decoration: const BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: Color.fromRGBO(
                                              239,
                                              68,
                                              68,
                                              0.2,
                                            ),
                                          ),
                                          child: const Icon(
                                            Icons.notifications_off,
                                            size: 20,
                                            color: Color(0xFFEF4444),
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                'Notifications Disabled',
                                                style: TextStyle(
                                                  fontSize: 14,
                                                  fontWeight: FontWeight.w700,
                                                  color: textColor,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                'System notifications are turned off in Android settings. Tap to open Settings and enable alerts.',
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  height: 16 / 12,
                                                  color: secondary,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Icon(
                                          Icons.open_in_new,
                                          size: 18,
                                          color: accent,
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),

                          // Section 1: GENERAL ALERTS
                          _SectionLabel(
                            text: 'GENERAL ALERTS',
                            color: secondary,
                          ),
                          _CardGroup(
                            surface: surface,
                            border: border,
                            children: [
                              _SwitchRow(
                                icon: _prefs.enabled
                                    ? Icons.notifications
                                    : Icons.notifications_off_outlined,
                                iconColor: _prefs.enabled ? accent : secondary,
                                title: 'Allow Notifications',
                                subtitle:
                                    'Receive alerts for new incoming messages.',
                                titleColor: textColor,
                                subtitleColor: secondary,
                                value: _prefs.enabled,
                                activeTrackColor: accent,
                                inactiveTrackColor: border,
                                onChanged: (val) =>
                                    _update(_prefs.copyWith(enabled: val)),
                              ),
                              Divider(
                                height: 1,
                                thickness: 1,
                                indent: 50,
                                color: border,
                              ),
                              _SwitchRow(
                                icon: _prefs.sound
                                    ? Icons.volume_up_outlined
                                    : Icons.volume_off_outlined,
                                iconColor: _prefs.sound ? accent : secondary,
                                title: 'Sound',
                                subtitle:
                                    'Play notification audio when a message arrives.',
                                titleColor: textColor,
                                subtitleColor: secondary,
                                value: _prefs.sound,
                                activeTrackColor: accent,
                                inactiveTrackColor: border,
                                onChanged: _prefs.enabled
                                    ? (val) =>
                                          _update(_prefs.copyWith(sound: val))
                                    : null,
                              ),
                              Divider(
                                height: 1,
                                thickness: 1,
                                indent: 50,
                                color: border,
                              ),
                              _SwitchRow(
                                icon: Icons.smartphone_outlined,
                                iconColor: _prefs.vibrate ? accent : secondary,
                                title: 'Vibration',
                                subtitle:
                                    'Vibrate for incoming message alerts.',
                                titleColor: textColor,
                                subtitleColor: secondary,
                                value: _prefs.vibrate,
                                activeTrackColor: accent,
                                inactiveTrackColor: border,
                                onChanged: _prefs.enabled
                                    ? (val) =>
                                          _update(_prefs.copyWith(vibrate: val))
                                    : null,
                              ),
                            ],
                          ),

                          const SizedBox(height: 24),

                          // Section 2: MESSAGE PREVIEW
                          _SectionLabel(
                            text: 'MESSAGE PREVIEW',
                            color: secondary,
                          ),
                          _CardGroup(
                            surface: surface,
                            border: border,
                            children: [
                              for (var i = 0; i < previewOptions.length; i++) ...[
                                if (i > 0)
                                  Divider(
                                    height: 1,
                                    thickness: 1,
                                    indent: 50,
                                    color: border,
                                  ),
                                InkWell(
                                  onTap: _prefs.enabled
                                      ? () => _update(
                                          _prefs.copyWith(
                                            previewMode:
                                                previewOptions[i].mode,
                                          ),
                                        )
                                      : null,
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 14,
                                      horizontal: 16,
                                    ),
                                    child: Row(
                                      children: [
                                        _CustomRadio(
                                          selected:
                                              _prefs.previewMode ==
                                              previewOptions[i].mode,
                                          accent: accent,
                                          border: border,
                                        ),
                                        const SizedBox(width: 14),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                previewOptions[i].label,
                                                style: TextStyle(
                                                  fontSize: 16,
                                                  fontWeight: FontWeight.w500,
                                                  color: _prefs.enabled
                                                      ? textColor
                                                      : secondary,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                previewOptions[i].description,
                                                style: TextStyle(
                                                  fontSize: 13,
                                                  height: 18 / 13,
                                                  color: secondary,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),

                          const SizedBox(height: 32),

                          // Section 3: Zero Plaintext Push Architecture Notice
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: surface,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: border, width: 1),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Icon(
                                      Icons.verified_user_rounded,
                                      size: 18,
                                      color: accent,
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        'Zero Plaintext Push Architecture',
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w600,
                                          color: textColor,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  'Voxora push notifications are data-only wake-up signals. No sender identity, phone numbers, or message bodies are ever transmitted through push servers.\n\n'
                                  'Upon wake-up, your device connects, syncs encrypted messages into local SQLite storage, and creates the notification banner locally according to your preferences.',
                                  style: TextStyle(
                                    fontSize: 13,
                                    height: 19 / 13,
                                    color: secondary,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          const SizedBox(height: 20),

                          // Section 4: TROUBLESHOOTING
                          _SectionLabel(
                            text: 'TROUBLESHOOTING',
                            color: secondary,
                          ),
                          _CardGroup(
                            surface: surface,
                            border: border,
                            children: [
                              InkWell(
                                onTap: widget.onOpenTroubleshoot,
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 14,
                                    horizontal: 16,
                                  ),
                                  child: Row(
                                    children: [
                                      Icon(
                                        Icons.support_outlined,
                                        size: 20,
                                        color: accent,
                                      ),
                                      const SizedBox(width: 14),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              'Calls not ringing?',
                                              style: TextStyle(
                                                fontSize: 16,
                                                fontWeight: FontWeight.w500,
                                                color: textColor,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              'Fix background restrictions, lock-screen permissions, and OEM battery limits',
                                              style: TextStyle(
                                                fontSize: 13,
                                                height: 18 / 13,
                                                color: secondary,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Icon(
                                        Icons.chevron_right,
                                        size: 18,
                                        color: secondary,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),

                          const SizedBox(height: 40),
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

class _SectionLabel extends StatelessWidget {
  const _SectionLabel({required this.text, required this.color});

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

class _CardGroup extends StatelessWidget {
  const _CardGroup({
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

class _SwitchRow extends StatelessWidget {
  const _SwitchRow({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.titleColor,
    required this.subtitleColor,
    required this.value,
    required this.activeTrackColor,
    required this.inactiveTrackColor,
    required this.onChanged,
  });

  final IconData icon;
  final Color iconColor;
  final String title;
  final String subtitle;
  final Color titleColor;
  final Color subtitleColor;
  final bool value;
  final Color activeTrackColor;
  final Color inactiveTrackColor;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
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
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                    color: titleColor,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: TextStyle(
                    fontSize: 13,
                    height: 18 / 13,
                    color: subtitleColor,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Switch(
            value: value,
            onChanged: onChanged,
            activeTrackColor: activeTrackColor,
            inactiveTrackColor: inactiveTrackColor,
            thumbColor: WidgetStateProperty.all(Colors.white),
            trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
          ),
        ],
      ),
    );
  }
}

class _CustomRadio extends StatelessWidget {
  const _CustomRadio({
    required this.selected,
    required this.accent,
    required this.border,
  });

  final bool selected;
  final Color accent;
  final Color border;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 22,
      height: 22,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: selected ? accent : Colors.transparent,
        border: Border.all(
          color: selected ? accent : border,
          width: 2,
        ),
      ),
      child: selected
          ? Container(
              width: 8,
              height: 8,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white,
              ),
            )
          : null,
    );
  }
}
