import 'package:flutter/material.dart';

import '../onboarding/number_rules.dart';

enum CallUiStatus { calling, ringing, connecting, connected, ended }

class ActiveCallScreen extends StatelessWidget {
  const ActiveCallScreen({
    required this.remoteNumber,
    required this.status,
    required this.onEndCall,
    required this.onToggleMute,
    required this.onToggleSpeaker,
    this.remoteName,
    this.durationSeconds = 0,
    this.isMuted = false,
    this.isSpeakerOn = false,
    this.statusNote,
    super.key,
  });

  final String remoteNumber;
  final String? remoteName;
  final CallUiStatus status;
  final int durationSeconds;
  final bool isMuted;
  final bool isSpeakerOn;
  final String? statusNote;
  final VoidCallback onEndCall;
  final VoidCallback onToggleMute;
  final VoidCallback onToggleSpeaker;

  String _statusLabel() {
    if (status == CallUiStatus.connected) {
      final m = (durationSeconds ~/ 60).toString().padLeft(2, '0');
      final s = (durationSeconds % 60).toString().padLeft(2, '0');
      return '$m:$s';
    }
    return switch (status) {
      CallUiStatus.calling => 'Calling…',
      CallUiStatus.ringing => 'Ringing…',
      CallUiStatus.connecting => 'Connecting…',
      CallUiStatus.ended => 'Call ended',
      CallUiStatus.connected => '00:00',
    };
  }

  @override
  Widget build(BuildContext context) {
    const bg = Color(0xFF101114);
    const surface = Color(0xFF1A1B20);
    const border = Color(0xFF292A30);
    const accent = Color(0xFFE58B6D);
    const secondary = Color(0xFF92939B);
    const danger = Color(0xFFEF4444);

    final title = remoteName?.isNotEmpty == true
        ? remoteName!
        : formatVoxoraNumber(remoteNumber);
    final initial = title.trim().isNotEmpty ? title.trim()[0].toUpperCase() : '?';

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Stack(
          alignment: Alignment.center,
          children: [
            // Subtle Ambient Terracotta Glow
            Positioned(
              top: 120,
              child: IgnorePointer(
                child: Container(
                  width: 280,
                  height: 280,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: RadialGradient(
                      colors: [
                        accent.withValues(alpha: 0.16),
                        accent.withValues(alpha: 0.0),
                      ],
                    ),
                  ),
                ),
              ),
            ),

            Padding(
              padding: const EdgeInsets.fromLTRB(24, 16, 24, 32),
              child: Column(
                children: [
                  // Encrypted Pill
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: surface,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: border),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.lock_rounded, size: 12, color: accent),
                        SizedBox(width: 6),
                        Text(
                          'End-to-end encrypted',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: secondary,
                          ),
                        ),
                      ],
                    ),
                  ),

                  const Spacer(),

                  // Ringed Avatar
                  Container(
                    width: 124,
                    height: 124,
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: accent.withValues(alpha: 0.35),
                        width: 2,
                      ),
                    ),
                    child: Container(
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: surface,
                        border: Border.all(color: border, width: 1),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        initial,
                        style: const TextStyle(
                          fontSize: 44,
                          fontWeight: FontWeight.w700,
                          color: accent,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    title,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.4,
                      color: Color(0xFFF5F5F5),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    formatVoxoraNumber(remoteNumber),
                    style: const TextStyle(fontSize: 14, color: secondary),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    _statusLabel(),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w600,
                      color: accent,
                      fontFeatures: [FontFeature.tabularFigures()],
                    ),
                  ),
                  if (statusNote != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      statusNote!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 13, color: secondary),
                    ),
                  ],

                  const Spacer(),

                  // Bottom Control Dock
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 16,
                    ),
                    decoration: BoxDecoration(
                      color: surface.withValues(alpha: 0.94),
                      borderRadius: BorderRadius.circular(32),
                      border: Border.all(color: border),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                      children: [
                        _CallControlButton(
                          icon: isMuted
                              ? Icons.mic_off_rounded
                              : Icons.mic_rounded,
                          label: isMuted ? 'Unmute' : 'Mute',
                          active: isMuted,
                          onPressed: onToggleMute,
                        ),
                        _CallControlButton(
                          icon: isSpeakerOn
                              ? Icons.volume_up_rounded
                              : Icons.volume_down_rounded,
                          label: 'Speaker',
                          active: isSpeakerOn,
                          onPressed: onToggleSpeaker,
                        ),
                        _CallControlButton(
                          icon: Icons.call_end_rounded,
                          label: 'End',
                          backgroundColor: danger,
                          iconColor: Colors.white,
                          onPressed: onEndCall,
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
    );
  }
}

class _CallControlButton extends StatelessWidget {
  const _CallControlButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    this.active = false,
    this.backgroundColor,
    this.iconColor,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;
  final bool active;
  final Color? backgroundColor;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) {
    final bg =
        backgroundColor ??
        (active ? const Color(0xFFE58B6D) : const Color(0xFF292A30));
    final fg = iconColor ?? Colors.white;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Material(
          color: bg,
          shape: const CircleBorder(),
          child: InkWell(
            onTap: onPressed,
            customBorder: const CircleBorder(),
            child: SizedBox(
              width: 58,
              height: 58,
              child: Icon(icon, color: fg, size: 25),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          label,
          style: const TextStyle(
            fontSize: 12,
            color: Color(0xFF92939B),
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }
}
