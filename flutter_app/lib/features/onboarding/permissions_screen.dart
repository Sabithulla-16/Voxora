import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';

class PermissionsScreen extends StatefulWidget {
  const PermissionsScreen({
    required this.onContinue,
    this.requestPermissionsAction,
    super.key,
  });

  final VoidCallback onContinue;
  final Future<void> Function({
    required bool notifications,
    required bool microphone,
    required bool camera,
  })?
  requestPermissionsAction;

  @override
  State<PermissionsScreen> createState() => _PermissionsScreenState();
}

class _PermissionsScreenState extends State<PermissionsScreen> {
  bool _notifications = true;
  bool _microphone = false;
  bool _camera = false;
  bool _isSubmitting = false;

  Future<void> _continue() async {
    if (_isSubmitting) return;
    setState(() => _isSubmitting = true);
    try {
      if (widget.requestPermissionsAction != null) {
        await widget.requestPermissionsAction!(
          notifications: _notifications,
          microphone: _microphone,
          camera: _camera,
        );
      } else {
        if (_notifications) {
          await Permission.notification.request();
        }
        if (_microphone) {
          await Permission.microphone.request();
        }
        if (_camera) {
          await Permission.camera.request();
        }
      }
    } catch (_) {
      // Denied or unavailable permissions must not block onboarding.
    } finally {
      if (mounted) {
        setState(() => _isSubmitting = false);
        widget.onContinue();
      }
    }
  }

  String _buttonLabel() {
    if (_notifications && (_microphone || _camera)) {
      return 'Allow & Continue';
    }
    if (_notifications) {
      return 'Enable Notifications';
    }
    if (_microphone || _camera) {
      return 'Allow & Continue';
    }
    return 'Continue';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final accent = colors.primary;
    final surface = colors.surface;
    final border = theme.dividerColor;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;
    final softAccentBg = isDark
        ? const Color.fromRGBO(229, 139, 109, 0.15)
        : const Color.fromRGBO(217, 119, 87, 0.12);
    final neutralSoftBg = isDark
        ? const Color(0xFF22232A)
        : const Color(0xFFEDECE6);

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            // Centered Brand Emblem + Wordmark (matching Expo permissions.tsx)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      for (final h in [9.0, 15.0, 9.0])
                        Container(
                          width: 2.5,
                          height: h,
                          margin: const EdgeInsets.symmetric(horizontal: 1),
                          decoration: BoxDecoration(
                            color: accent,
                            borderRadius: BorderRadius.circular(1.25),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(width: 6),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        'Voxora',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w600,
                          letterSpacing: -0.4,
                          color: textColor,
                        ),
                      ),
                      Container(
                        width: 5,
                        height: 5,
                        margin: const EdgeInsets.only(left: 2, bottom: 4),
                        decoration: BoxDecoration(
                          color: accent,
                          shape: BoxShape.circle,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Scrollable Main Content
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Editorial Heading
                    Text.rich(
                      TextSpan(
                        text: 'Stay close to the\n',
                        style: TextStyle(
                          fontSize: 28,
                          height: 32 / 28,
                          fontWeight: FontWeight.w400,
                          letterSpacing: -0.6,
                          color: textColor,
                        ),
                        children: [
                          TextSpan(
                            text: 'people who matter.',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: accent,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Allow Voxora to keep you connected and notify you when someone reaches out.',
                      style: TextStyle(
                        fontSize: 14,
                        height: 20 / 14,
                        color: secondary,
                      ),
                    ),
                    const SizedBox(height: 20),

                    // Card A: Notifications
                    _PermissionCard(
                      surface: surface,
                      border: border,
                      icon: Icons.notifications_rounded,
                      iconBg: softAccentBg,
                      iconColor: accent,
                      title: 'Notifications',
                      badgeLabel: 'RECOMMENDED',
                      badgeBg: softAccentBg,
                      badgeColor: accent,
                      description:
                          'Get alerted when new messages or calls arrive.',
                      value: _notifications,
                      accent: accent,
                      textColor: textColor,
                      secondary: secondary,
                      onChanged: _isSubmitting
                          ? null
                          : (val) => setState(() => _notifications = val),
                    ),
                    const SizedBox(height: 12),

                    // Card B: Microphone
                    _PermissionCard(
                      surface: surface,
                      border: border,
                      icon: Icons.mic_rounded,
                      iconBg: neutralSoftBg,
                      iconColor: secondary,
                      title: 'Microphone',
                      badgeLabel: 'OPTIONAL',
                      badgeBg: neutralSoftBg,
                      badgeColor: secondary,
                      description:
                          'Record voice messages and join encrypted voice calls.',
                      value: _microphone,
                      accent: accent,
                      textColor: textColor,
                      secondary: secondary,
                      onChanged: _isSubmitting
                          ? null
                          : (val) => setState(() => _microphone = val),
                    ),
                    const SizedBox(height: 12),

                    // Card C: Camera
                    _PermissionCard(
                      surface: surface,
                      border: border,
                      icon: Icons.videocam_rounded,
                      iconBg: neutralSoftBg,
                      iconColor: secondary,
                      title: 'Camera',
                      badgeLabel: 'OPTIONAL',
                      badgeBg: neutralSoftBg,
                      badgeColor: secondary,
                      description:
                          'Share video during encrypted one-to-one video calls.',
                      value: _camera,
                      accent: accent,
                      textColor: textColor,
                      secondary: secondary,
                      onChanged: _isSubmitting
                          ? null
                          : (val) => setState(() => _camera = val),
                    ),
                    const SizedBox(height: 20),

                    // Privacy Assurance Card
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: neutralSoftBg,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            Icons.verified_user_rounded,
                            size: 18,
                            color: accent,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Your privacy comes first.',
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                    color: textColor,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  'Your messages and conversations stay on your device. You control which permissions Voxora can access.',
                                  style: TextStyle(
                                    fontSize: 12,
                                    height: 17 / 12,
                                    color: secondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // Bottom Actions
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    width: double.infinity,
                    height: 54,
                    child: Material(
                      color: accent,
                      borderRadius: BorderRadius.circular(20),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: _isSubmitting ? null : _continue,
                        child: Center(
                          child: _isSubmitting
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      _buttonLabel(),
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w600,
                                        color: Colors.white,
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    const Icon(
                                      Icons.arrow_forward,
                                      size: 18,
                                      color: Colors.white,
                                    ),
                                  ],
                                ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  TextButton(
                    onPressed: _isSubmitting ? null : widget.onContinue,
                    child: Text(
                      'Not now',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                        color: secondary,
                      ),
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

class _PermissionCard extends StatelessWidget {
  const _PermissionCard({
    required this.surface,
    required this.border,
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.title,
    required this.badgeLabel,
    required this.badgeBg,
    required this.badgeColor,
    required this.description,
    required this.value,
    required this.accent,
    required this.textColor,
    required this.secondary,
    required this.onChanged,
  });

  final Color surface;
  final Color border;
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String title;
  final String badgeLabel;
  final Color badgeBg;
  final Color badgeColor;
  final String description;
  final bool value;
  final Color accent;
  final Color textColor;
  final Color secondary;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: surface,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onChanged == null ? null : () => onChanged!(!value),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: border, width: 1),
          ),
          child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                alignment: Alignment.center,
                child: Icon(icon, size: 20, color: iconColor),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: textColor,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: badgeBg,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        badgeLabel,
                        style: TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.8,
                          color: badgeColor,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Switch(
                value: value,
                onChanged: onChanged,
                activeTrackColor: accent,
                inactiveTrackColor: border,
                thumbColor: WidgetStateProperty.all(Colors.white),
                trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            description,
            style: TextStyle(
              fontSize: 12,
              height: 18 / 12,
              color: secondary,
            ),
          ),
        ],
      ),
        ),
      ),
    );
  }
}
