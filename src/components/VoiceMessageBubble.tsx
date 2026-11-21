import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  GestureResponderEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Attachment } from '../types/attachment';
import { Message } from '../types/message';
import { voicePlayer, VoicePlayerState } from '../services/audio/voicePlayer';
import { formatAudioDuration, resampleWaveform, WAVEFORM_BARS_COUNT } from '../services/audio/waveformUtils';
import { mediaTransport } from '../services/media/mediaTransport';
import { useTheme } from '../theme';

interface VoiceMessageBubbleProps {
  message: Message;
  attachment: Attachment;
  isOutgoing: boolean;
  timeStr?: string;
  onRetryUpload?: () => void;
  onCancelUpload?: () => void;
  onRetryDownload?: () => void;
  onCancelDownload?: () => void;
}

export const VoiceMessageBubble: React.FC<VoiceMessageBubbleProps> = ({
  message,
  attachment,
  isOutgoing,
  timeStr,
  onRetryUpload,
  onCancelUpload,
  onRetryDownload,
  onCancelDownload,
}) => {
  const [playerState, setPlayerState] = useState<VoicePlayerState>(voicePlayer.getState());

  useEffect(() => {
    const unsubscribe = voicePlayer.subscribe((state) => {
      setPlayerState(state);
    });
    return unsubscribe;
  }, []);

  const isCurrentPlaying =
    playerState.currentAttachmentId === attachment.id && playerState.isPlaying;
  const isCurrentActive =
    playerState.currentAttachmentId === attachment.id;

  const currentProgress = isCurrentActive ? playerState.progress : 0;

  // Waveform data: use stored 48-bar waveform or synthesize natural-looking bars
  const waveformBars = useMemo(() => {
    return resampleWaveform(attachment.waveform || [], WAVEFORM_BARS_COUNT);
  }, [attachment.waveform]);

  // Compute file size display
  const sizeText = useMemo(() => {
    const bytes = attachment.sizeBytes || 0;
    if (bytes <= 0) return '0 KB';
    return `${Math.round(bytes / 1024)} KB`;
  }, [attachment.sizeBytes]);

  // Total duration display: show running time while playing; show total file duration when paused/idle
  const durationText = useMemo(() => {
    if (isCurrentPlaying && playerState.durationSec > 0) {
      return formatAudioDuration(playerState.currentTimeSec, true);
    }
    const ms = attachment.durationMs || 0;
    return formatAudioDuration(ms);
  }, [isCurrentPlaying, playerState.currentTimeSec, playerState.durationSec, attachment.durationMs]);

  // Speed text
  const speedText = `${playerState.speed}x`;

  const handlePlayToggle = async () => {
    if (!attachment.localPath) {
      if (attachment.status === 'remote' || attachment.status === 'upload_failed') {
        if (onRetryDownload) {
          onRetryDownload();
        } else {
          mediaTransport.downloadMedia(message.id).catch(() => {});
        }
      }
      return;
    }
    await voicePlayer.togglePlay(attachment.id, attachment.localPath);
  };

  const handleSpeedCycle = () => {
    voicePlayer.cycleSpeed();
  };

  const handleWaveformTouch = (e: GestureResponderEvent) => {
    if (!isCurrentActive || !attachment.localPath) {
      handlePlayToggle();
      return;
    }
    const { locationX } = e.nativeEvent;
    // Track width is approx 130-150px
    const trackWidth = 135;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    voicePlayer.seekToRatio(ratio);
  };

  // State checks
  const isDownloading = attachment.status === 'downloading';
  const isUploading = attachment.status === 'uploading';
  const isRemote = attachment.status === 'remote' && !attachment.localPath;
  const isFailed = attachment.status === 'upload_failed';
  const isExpired = attachment.status === 'expired';

  const { colors, isDark } = useTheme();

  // Colors adapted for light and dark themes
  const bubbleBg = isOutgoing ? colors.accent : (isDark ? '#1E2026' : '#EAE8E1');
  const bubbleBorder = isOutgoing ? 'transparent' : (isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.06)');
  const playBtnBg = isOutgoing ? 'rgba(255, 255, 255, 0.25)' : colors.accent;
  const playIconColor = '#FFFFFF';
  const activeBarColor = isOutgoing ? '#FFFFFF' : colors.accent;
  const inactiveBarColor = isOutgoing
    ? 'rgba(255, 255, 255, 0.42)'
    : isDark
    ? 'rgba(146, 147, 155, 0.35)'
    : 'rgba(32, 33, 36, 0.22)';
  const metaTextColor = isOutgoing
    ? 'rgba(255, 255, 255, 0.88)'
    : isDark
    ? '#92939B'
    : '#6B6C72';
  const speedBtnBg = isOutgoing
    ? 'rgba(255, 255, 255, 0.22)'
    : isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(0, 0, 0, 0.06)';
  const speedTextColor = isOutgoing
    ? '#FFFFFF'
    : isDark
    ? '#F5F5F5'
    : colors.text;
  const voiceTagColor = isOutgoing
    ? 'rgba(255, 255, 255, 0.75)'
    : isDark
    ? '#92939B'
    : '#6B6C72';
  const metaBorderTopColor = isOutgoing
    ? 'rgba(255, 255, 255, 0.15)'
    : isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(0, 0, 0, 0.07)';
  const timeTextColor = isDark ? '#92939B' : '#707176';

  return (
    <View style={styles.outerWrap}>
      <View
        style={[
          styles.bubbleContainer,
          {
            backgroundColor: bubbleBg,
            borderColor: bubbleBorder,
            borderTopRightRadius: isOutgoing ? 4 : 18,
            borderTopLeftRadius: isOutgoing ? 18 : 4,
          },
        ]}
      >
        {/* Upper Control Row: Play Button, Waveform, Speed Toggle */}
        <View style={styles.topRow}>
        {/* Play / Action Button */}
        {isUploading || isDownloading ? (
          <View style={[styles.playButton, { backgroundColor: playBtnBg }]}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : isFailed ? (
          <TouchableOpacity
            style={[styles.playButton, { backgroundColor: '#EF4444' }]}
            onPress={onRetryUpload}
            activeOpacity={0.7}
          >
            <Ionicons name="reload" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        ) : isRemote ? (
          <TouchableOpacity
            style={[styles.playButton, { backgroundColor: playBtnBg }]}
            onPress={onRetryDownload || (() => mediaTransport.downloadMedia(message.id))}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-down" size={17} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.playButton, { backgroundColor: playBtnBg }]}
            onPress={handlePlayToggle}
            activeOpacity={0.7}
            aria-label={isCurrentPlaying ? 'Pause voice message' : 'Play voice message'}
          >
            <Ionicons
              name={isCurrentPlaying ? 'pause' : 'play'}
              size={17}
              color={playIconColor}
              style={!isCurrentPlaying ? { marginLeft: 2 } : undefined}
            />
          </TouchableOpacity>
        )}

        {/* Waveform Scrubber Track */}
        <TouchableOpacity
          style={styles.waveformContainer}
          activeOpacity={0.8}
          onPress={handleWaveformTouch}
        >
          <View style={styles.waveformBarsRow}>
            {waveformBars.map((sample, idx) => {
              const barRatio = idx / (waveformBars.length - 1 || 1);
              const isPlayed = isCurrentActive && barRatio <= currentProgress;
              // Map sample (0..255) to height (4..22 px)
              const barHeight = Math.max(4, Math.min(22, Math.round((sample / 255) * 22)));

              return (
                <View
                  key={idx}
                  style={[
                    styles.waveformBar,
                    {
                      height: barHeight,
                      backgroundColor: isPlayed ? activeBarColor : inactiveBarColor,
                    },
                  ]}
                />
              );
            })}
          </View>
        </TouchableOpacity>

        {/* Playback Speed Pill */}
        <TouchableOpacity
          style={[styles.speedPill, { backgroundColor: speedBtnBg }]}
          onPress={handleSpeedCycle}
          activeOpacity={0.7}
        >
          <Text style={[styles.speedText, { color: speedTextColor }]}>
            {speedText}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Metadata Bottom Row: Duration, File Size, VOICE badge, Unplayed dot */}
      <View style={[styles.metaRow, { borderTopColor: metaBorderTopColor }]}>
        <View style={styles.metaLeft}>
          {!isOutgoing && !attachment.isListened && (
            <View style={styles.unreadDot} />
          )}
          <Text style={[styles.metaText, { color: metaTextColor }]}>
            {durationText}
          </Text>
          <Text style={[styles.metaBullet, { color: metaTextColor }]}>•</Text>
          <Text style={[styles.metaText, { color: metaTextColor }]}>
            {sizeText}
          </Text>
        </View>

        <Text style={[styles.voiceTag, { color: voiceTagColor }]}>
          VOICE
        </Text>
      </View>
    </View>

    {timeStr ? (
      <View style={[styles.bottomInfoRow, isOutgoing ? styles.bottomInfoRight : styles.bottomInfoLeft]}>
        <Text style={[styles.bottomTimeText, { color: timeTextColor }]}>{timeStr}</Text>
        {isOutgoing ? (
          <View style={styles.bottomTick}>
            {message.status === 'pending' ? (
              <Ionicons name="time-outline" size={12} color="#92939B" />
            ) : message.status === 'sent' ? (
              <Ionicons name="checkmark-outline" size={13} color="#92939B" />
            ) : message.status === 'delivered' ? (
              <Ionicons name="checkmark-done-outline" size={13} color="#92939B" />
            ) : message.status === 'read' ? (
              <Ionicons name="checkmark-done" size={13} color="#E58B6D" />
            ) : (
              <Ionicons name="alert-circle" size={12} color="#EF4444" />
            )}
          </View>
        ) : null}
      </View>
    ) : null}
  </View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    maxWidth: 270,
  },
  bottomInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  bottomInfoRight: {
    justifyContent: 'flex-end',
    marginRight: 4,
  },
  bottomInfoLeft: {
    justifyContent: 'flex-start',
    marginLeft: 4,
  },
  bottomTimeText: {
    fontSize: 10,
    color: '#92939B',
    fontWeight: '500',
  },
  bottomTick: {
    marginLeft: 3,
  },
  bubbleContainer: {
    width: 270,
    borderRadius: 18,
    padding: 10,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  waveformContainer: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  waveformBarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 24,
  },
  waveformBar: {
    width: 2.2,
    borderRadius: 1.5,
  },
  speedPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
    marginLeft: 8,
  },
  speedText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: 1,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  unreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#38BDF8',
    marginRight: 5,
  },
  metaText: {
    fontSize: 10,
    fontWeight: '500',
  },
  metaBullet: {
    fontSize: 10,
    marginHorizontal: 4,
  },
  voiceTag: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
