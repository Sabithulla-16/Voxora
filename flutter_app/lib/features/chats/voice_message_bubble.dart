import 'package:flutter/material.dart';

import '../../services/audio/voice_player_service.dart';
import '../../services/audio/waveform_utils.dart';
import 'attachments_repository.dart';

class VoiceMessageBubble extends StatelessWidget {
  const VoiceMessageBubble({
    required this.attachment,
    required this.playerState,
    required this.isOutgoing,
    required this.onTogglePlay,
    required this.onSeekRatio,
    required this.onCycleSpeed,
    this.transferProgress,
    this.onDownload,
    this.onRetryUpload,
    super.key,
  });

  final LocalAttachment attachment;
  final VoicePlayerState playerState;
  final bool isOutgoing;
  final VoidCallback onTogglePlay;
  final ValueChanged<double> onSeekRatio;
  final VoidCallback onCycleSpeed;
  final double? transferProgress;
  final VoidCallback? onDownload;
  final VoidCallback? onRetryUpload;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isCurrentActive = playerState.currentAttachmentId == attachment.id;
    final isCurrentPlaying = isCurrentActive && playerState.isPlaying;
    final currentProgress = isCurrentActive ? playerState.progress : 0.0;

    final isUploading = attachment.status == 'uploading';
    final isDownloading = attachment.status == 'downloading';
    final isFailed = attachment.status == 'upload_failed';
    final isExpired = attachment.status == 'expired';
    final isRemote =
        attachment.status == 'remote' && attachment.localPath == null;

    final bars = resampleWaveform(
      attachment.waveform ?? const [],
      targetLength: waveformBarsCount,
    );

    final durationText =
        isCurrentPlaying && playerState.duration.inMilliseconds > 0
        ? formatAudioDurationMs(playerState.position.inMilliseconds)
        : formatAudioDurationMs(
            attachment.durationMs ??
                (isCurrentActive ? playerState.duration.inMilliseconds : 0),
          );
    final sizeKb = attachment.sizeBytes > 0
        ? '${(attachment.sizeBytes / 1024).round()} KB'
        : '0 KB';

    final foregroundColor = isOutgoing ? Colors.white : colors.onSurface;
    final activeBarColor = isOutgoing ? Colors.white : colors.primary;
    final inactiveBarColor = isOutgoing
        ? Colors.white.withValues(alpha: 0.42)
        : foregroundColor.withValues(alpha: 0.24);
    final metaColor = isOutgoing
        ? Colors.white.withValues(alpha: 0.88)
        : foregroundColor.withValues(alpha: 0.72);
    final playButtonBg = isFailed
        ? colors.error
        : isExpired
        ? foregroundColor.withValues(alpha: 0.16)
        : (isOutgoing ? Colors.white.withValues(alpha: 0.25) : colors.primary);

    return SizedBox(
      width: 244,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _ActionCircleButton(
                backgroundColor: playButtonBg,
                isLoading:
                    isUploading || isDownloading || transferProgress != null,
                progress: transferProgress,
                icon: isFailed
                    ? Icons.refresh_rounded
                    : isRemote
                    ? Icons.download_rounded
                    : isExpired
                    ? Icons.block_rounded
                    : isCurrentPlaying
                    ? Icons.pause_rounded
                    : Icons.play_arrow_rounded,
                tooltip: isFailed
                    ? 'Retry voice upload'
                    : isRemote
                    ? 'Download voice message'
                    : isExpired
                    ? 'Voice message unavailable'
                    : isCurrentPlaying
                    ? 'Pause voice message'
                    : 'Play voice message',
                onPressed: isUploading || isDownloading || isExpired
                    ? null
                    : isFailed
                    ? onRetryUpload
                    : isRemote
                    ? onDownload
                    : onTogglePlay,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    return GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTapDown:
                          isUploading || isDownloading || isRemote || isExpired
                          ? null
                          : (details) {
                              if (!isCurrentActive ||
                                  attachment.localPath == null) {
                                onTogglePlay();
                                return;
                              }
                              final width = constraints.maxWidth;
                              if (width <= 0) return;
                              final ratio = (details.localPosition.dx / width)
                                  .clamp(0.0, 1.0);
                              onSeekRatio(ratio);
                            },
                      child: SizedBox(
                        height: 28,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            for (var i = 0; i < bars.length; i++)
                              Container(
                                width: 2,
                                height: ((bars[i] / 255) * 22).clamp(4.0, 22.0),
                                decoration: BoxDecoration(
                                  color:
                                      isCurrentActive &&
                                          (i /
                                                  (bars.length - 1 == 0
                                                      ? 1
                                                      : bars.length - 1)) <=
                                              currentProgress
                                      ? activeBarColor
                                      : inactiveBarColor,
                                  borderRadius: BorderRadius.circular(1.5),
                                ),
                              ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(width: 8),
              InkWell(
                onTap: onCycleSpeed,
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: foregroundColor.withValues(
                      alpha: isDark ? 0.14 : 0.08,
                    ),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    playerState.speed.label,
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                      color: foregroundColor,
                      fontWeight: FontWeight.w700,
                      fontSize: 10,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Container(
            padding: const EdgeInsets.only(top: 4),
            decoration: BoxDecoration(
              border: Border(
                top: BorderSide(color: foregroundColor.withValues(alpha: 0.12)),
              ),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (!isOutgoing && !attachment.isListened) ...[
                      Container(
                        width: 6,
                        height: 6,
                        margin: const EdgeInsets.only(right: 5),
                        decoration: const BoxDecoration(
                          color: Color(0xFF38BDF8),
                          shape: BoxShape.circle,
                        ),
                      ),
                    ],
                    Text(
                      durationText,
                      style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: metaColor,
                        fontSize: 10,
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Text(
                        '•',
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(
                          color: metaColor,
                          fontSize: 10,
                        ),
                      ),
                    ),
                    Text(
                      sizeKb,
                      style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: metaColor,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ),
                Text(
                  'VOICE',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: metaColor,
                    fontSize: 9,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.6,
                  ),
                ),
              ],
            ),
          ),
          if (isFailed) ...[
            const SizedBox(height: 4),
            Text(
              attachment.errorReason ??
                  'Upload failed. Retry to send this voice message.',
              style: Theme.of(
                context,
              ).textTheme.labelSmall?.copyWith(color: colors.error),
            ),
          ] else if (isExpired) ...[
            const SizedBox(height: 4),
            Text(
              'This voice message is no longer available.',
              style: Theme.of(
                context,
              ).textTheme.labelSmall?.copyWith(color: metaColor),
            ),
          ],
        ],
      ),
    );
  }
}

class _ActionCircleButton extends StatelessWidget {
  const _ActionCircleButton({
    required this.backgroundColor,
    required this.isLoading,
    required this.icon,
    required this.tooltip,
    this.progress,
    this.onPressed,
  });

  final Color backgroundColor;
  final bool isLoading;
  final double? progress;
  final IconData icon;
  final String tooltip;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: backgroundColor,
        shape: const CircleBorder(),
        child: InkWell(
          onTap: onPressed,
          customBorder: const CircleBorder(),
          child: SizedBox(
            width: 36,
            height: 36,
            child: Center(
              child: isLoading
                  ? SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        value: progress != null && progress! > 0
                            ? progress
                            : null,
                        color: Colors.white,
                      ),
                    )
                  : Icon(icon, size: 19, color: Colors.white),
            ),
          ),
        ),
      ),
    );
  }
}
