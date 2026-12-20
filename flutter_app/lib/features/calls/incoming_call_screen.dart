import 'package:flutter/material.dart';

import '../onboarding/number_rules.dart';

class IncomingCallScreen extends StatelessWidget {
  const IncomingCallScreen({
    required this.callerNumber,
    required this.onAccept,
    required this.onDecline,
    this.callerName,
    this.kind = 'voice',
    super.key,
  });

  final String callerNumber;
  final String? callerName;
  final String kind; // 'voice' | 'video'
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  @override
  Widget build(BuildContext context) {
    const bg = Color(0xFF101114);
    const surface = Color(0xFF1A1B20);
    const border = Color(0xFF292A30);
    const accent = Color(0xFFE58B6D);
    const secondary = Color(0xFF92939B);
    const danger = Color(0xFFEF4444);
    const success = Color(0xFF10B981);

    final title = callerName?.isNotEmpty == true
        ? callerName!
        : formatVoxoraNumber(callerNumber);
    final isVideo = kind == 'video';

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Stack(
          alignment: Alignment.center,
          children: [
            // Subtle Ambient Glow
            Positioned(
              top: 120,
              child: IgnorePointer(
                child: Container(
                  width: 300,
                  height: 300,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: RadialGradient(
                      colors: [
                        accent.withValues(alpha: 0.18),
                        accent.withValues(alpha: 0.0),
                      ],
                    ),
                  ),
                ),
              ),
            ),

            Padding(
              padding: const EdgeInsets.fromLTRB(24, 16, 24, 40),
              child: Column(
                children: [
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

                  // Pulsing-style Double Ring Avatar
                  Container(
                    width: 140,
                    height: 140,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: accent.withValues(alpha: 0.2),
                        width: 2,
                      ),
                    ),
                    child: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: accent.withValues(alpha: 0.45),
                          width: 2,
                        ),
                      ),
                      child: Container(
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: surface,
                          border: Border.all(color: border),
                        ),
                        alignment: Alignment.center,
                        child: Icon(
                          isVideo ? Icons.videocam_rounded : Icons.call_rounded,
                          size: 40,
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
                  const SizedBox(height: 8),
                  Text(
                    isVideo
                        ? 'Incoming Voxora video call'
                        : 'Incoming Voxora call',
                    style: const TextStyle(fontSize: 15, color: secondary),
                  ),

                  const Spacer(),

                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          FloatingActionButton.large(
                            heroTag: 'call.decline',
                            backgroundColor: danger,
                            foregroundColor: Colors.white,
                            elevation: 0,
                            onPressed: onDecline,
                            child: const Icon(Icons.call_end_rounded, size: 30),
                          ),
                          const SizedBox(height: 10),
                          const Text(
                            'Decline',
                            style: TextStyle(
                              fontSize: 13,
                              color: secondary,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          FloatingActionButton.large(
                            heroTag: 'call.accept',
                            backgroundColor: success,
                            foregroundColor: Colors.white,
                            elevation: 0,
                            onPressed: onAccept,
                            child: Icon(
                              isVideo
                                  ? Icons.videocam_rounded
                                  : Icons.call_rounded,
                              size: 30,
                            ),
                          ),
                          const SizedBox(height: 10),
                          const Text(
                            'Accept',
                            style: TextStyle(
                              fontSize: 13,
                              color: secondary,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ],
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
