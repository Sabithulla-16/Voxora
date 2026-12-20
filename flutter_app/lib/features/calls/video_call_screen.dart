import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../onboarding/number_rules.dart';
import 'active_call_screen.dart';

class VideoCallScreen extends StatelessWidget {
  const VideoCallScreen({
    required this.remoteNumber,
    required this.status,
    required this.onEndCall,
    required this.onToggleMute,
    required this.onToggleCamera,
    required this.onSwitchCamera,
    required this.onToggleSpeaker,
    this.remoteName,
    this.isMuted = false,
    this.isCameraOff = false,
    this.isSpeakerOn = true,
    this.durationSeconds = 0,
    this.localRenderer,
    this.remoteRenderer,
    this.hasLocalVideo = false,
    this.hasRemoteVideo = false,
    this.statusNote,
    super.key,
  });

  final String remoteNumber;
  final String? remoteName;
  final CallUiStatus status;
  final bool isMuted;
  final bool isCameraOff;
  final bool isSpeakerOn;
  final int durationSeconds;
  final RTCVideoRenderer? localRenderer;
  final RTCVideoRenderer? remoteRenderer;
  final bool hasLocalVideo;
  final bool hasRemoteVideo;
  final String? statusNote;
  final VoidCallback onEndCall;
  final VoidCallback onToggleMute;
  final VoidCallback onToggleCamera;
  final VoidCallback onSwitchCamera;
  final VoidCallback onToggleSpeaker;

  @override
  Widget build(BuildContext context) {
    const bg = Color(0xFF101114);
    const surface = Color(0xFF1A1B20);
    const border = Color(0xFF292A30);
    const accent = Color(0xFFE58B6D);
    const danger = Color(0xFFEF4444);

    final title = remoteName?.isNotEmpty == true
        ? remoteName!
        : formatVoxoraNumber(remoteNumber);
    final m = (durationSeconds ~/ 60).toString().padLeft(2, '0');
    final s = (durationSeconds % 60).toString().padLeft(2, '0');
    final statusText = status == CallUiStatus.connected
        ? '$m:$s'
        : (statusNote ??
              switch (status) {
                CallUiStatus.calling => 'Calling…',
                CallUiStatus.ringing => 'Ringing…',
                CallUiStatus.connecting => 'Connecting…',
                CallUiStatus.ended => 'Call ended',
                CallUiStatus.connected => '$m:$s',
              });

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Stack(
          children: [
            // Remote Video or Ambient Placeholder
            if (hasRemoteVideo && remoteRenderer != null)
              Positioned.fill(
                child: RTCVideoView(
                  remoteRenderer!,
                  objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                ),
              )
            else
              Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 88,
                      height: 88,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: surface,
                        border: Border.all(
                          color: accent.withValues(alpha: 0.35),
                          width: 2,
                        ),
                      ),
                      alignment: Alignment.center,
                      child: const Icon(
                        Icons.videocam_rounded,
                        size: 38,
                        color: accent,
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      title,
                      style: const TextStyle(
                        color: Color(0xFFF5F5F5),
                        fontSize: 24,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      statusText,
                      style: const TextStyle(
                        color: accent,
                        fontSize: 15,
                        fontWeight: FontWeight.w500,
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
              ),

            // Top Left Overlay Chip (Caller + Timer + Lock)
            Positioned(
              top: 16,
              left: 16,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.52),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.white12),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.lock_rounded, size: 12, color: accent),
                    const SizedBox(width: 6),
                    Text(
                      statusText,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // Top Right Self PiP Preview
            Positioned(
              top: 16,
              right: 16,
              child: Container(
                width: 96,
                height: 136,
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  color: surface,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.white24, width: 1.5),
                ),
                alignment: Alignment.center,
                child: hasLocalVideo && localRenderer != null
                    ? RTCVideoView(
                        localRenderer!,
                        mirror: true,
                        objectFit:
                            RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                      )
                    : Icon(
                        isCameraOff
                            ? Icons.videocam_off_rounded
                            : Icons.person_rounded,
                        color: Colors.white54,
                        size: 32,
                      ),
              ),
            ),

            // Bottom Frosted Control Dock
            Align(
              alignment: Alignment.bottomCenter,
              child: Container(
                margin: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: surface.withValues(alpha: 0.90),
                  borderRadius: BorderRadius.circular(32),
                  border: Border.all(color: border),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    _VideoBtn(
                      tooltip: isMuted ? 'Unmute' : 'Mute',
                      onPressed: onToggleMute,
                      active: isMuted,
                      icon: isMuted ? Icons.mic_off_rounded : Icons.mic_rounded,
                    ),
                    _VideoBtn(
                      tooltip: isCameraOff
                          ? 'Turn camera on'
                          : 'Turn camera off',
                      onPressed: onToggleCamera,
                      active: isCameraOff,
                      icon: isCameraOff
                          ? Icons.videocam_off_rounded
                          : Icons.videocam_rounded,
                    ),
                    _VideoBtn(
                      tooltip: 'Switch camera',
                      onPressed: onSwitchCamera,
                      icon: Icons.cameraswitch_rounded,
                    ),
                    _VideoBtn(
                      tooltip: 'Speaker',
                      onPressed: onToggleSpeaker,
                      active: isSpeakerOn,
                      icon: isSpeakerOn
                          ? Icons.volume_up_rounded
                          : Icons.volume_down_rounded,
                    ),
                    Material(
                      color: danger,
                      shape: const CircleBorder(),
                      child: InkWell(
                        customBorder: const CircleBorder(),
                        onTap: onEndCall,
                        child: const SizedBox(
                          width: 48,
                          height: 48,
                          child: Icon(
                            Icons.call_end_rounded,
                            color: Colors.white,
                            size: 22,
                          ),
                        ),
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

class _VideoBtn extends StatelessWidget {
  const _VideoBtn({
    required this.tooltip,
    required this.onPressed,
    required this.icon,
    this.active = false,
  });

  final String tooltip;
  final VoidCallback onPressed;
  final IconData icon;
  final bool active;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: tooltip,
      onPressed: onPressed,
      style: IconButton.styleFrom(
        backgroundColor: active
            ? const Color(0xFFE58B6D)
            : const Color(0xFF292A30),
        foregroundColor: Colors.white,
        fixedSize: const Size(48, 48),
      ),
      icon: Icon(icon, size: 22),
    );
  }
}
