import React, { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  TextInput,
  Modal,
  AppState,
  Image,
  Linking,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { Screen, AppText, VoiceMessageBubble, Avatar } from '../../src/components';
import { showDialog, confirm } from '../../src/components/feedback';
import { voiceRecorder, RecorderState } from '../../src/services/audio/voiceRecorder';
import { voicePlayer } from '../../src/services/audio/voicePlayer';
import { formatAudioDuration } from '../../src/services/audio/waveformUtils';
import { useTheme } from '../../src/theme';
import { hapticFeedback } from '../../src/services/haptics';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { blockedRepository } from '../../src/database/repositories/blockedRepository';
import { settingsRepository } from '../../src/database/repositories/settingsRepository';
import { messagesRepository, getConversationId } from '../../src/database/repositories/messagesRepository';
import { conversationsRepository } from '../../src/database/repositories/conversationsRepository';
import { attachmentsRepository } from '../../src/database/repositories/attachmentsRepository';
import { mediaTransport } from '../../src/services/media/mediaTransport';
import { securityService } from '../../src/services/security/securityService';
import { accountScope } from '../../src/services/accounts/accountScope';
import { Attachment } from '../../src/types/attachment';
import { wsTransport } from '../../src/services/messaging/wsTransport';
import { presenceService, PresenceInfo, formatLastSeen } from '../../src/services/presence/presenceService';
import { linkPreviewService } from '../../src/services/preview/linkPreviewService';
import { apiClient } from '../../src/services/api/client';
import { NumbersApi } from '../../src/services/api/numbers';
import { callManager } from '../../src/services/calling/callManager';
import { Message } from '../../src/types/message';
import { Contact } from '../../src/types';

const PAGE_SIZE = 30;

function formatMessageTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getDateSeparatorLabel(isoString: string): string {
  try {
    const msgDate = new Date(isoString);
    const now = new Date();

    const isToday =
      msgDate.getFullYear() === now.getFullYear() &&
      msgDate.getMonth() === now.getMonth() &&
      msgDate.getDate() === now.getDate();

    if (isToday) return 'Today';

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      msgDate.getFullYear() === yesterday.getFullYear() &&
      msgDate.getMonth() === yesterday.getMonth() &&
      msgDate.getDate() === yesterday.getDate();

    if (isYesterday) return 'Yesterday';

    return msgDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: msgDate.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return 'Older';
  }
}

function getDayKey(isoString: string): string {
  try {
    const d = new Date(isoString);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  } catch {
    return isoString;
  }
}

// -------------------------------------------------------------
// MEMOIZED MESSAGE BUBBLE COMPONENT
// Optimized for 60fps scrolling & zero list-wide re-render on status updates
// -------------------------------------------------------------
interface MessageBubbleProps {
  item: Message;
  attachment?: Attachment;
  onDownloadMedia?: (messageId: string) => void;
  onCancelUpload?: (attachmentId: string) => void;
  onCancelDownload?: (attachmentId: string) => void;
  onRetryUpload?: (attachmentId: string) => void;
  onOpenImage?: (attachment: Attachment) => void;
  onOpenDocument?: (attachment: Attachment) => void;
  isSentByMe: boolean;
  timeStr: string;
  isFirstOfDay: boolean;
  dateLabel: string | null;
  isPreviousSameSender: boolean;
  isNextSameSender: boolean;
  isSelected: boolean;
  isHighlighted?: boolean;
  readReceiptsEnabled?: boolean;
  onLongPress: (message: Message) => void;
  onRetry: (message: Message) => void;
  onCallBack?: () => void;
  colors: any;
  isDark: boolean;
}

const MessageBubble = memo<MessageBubbleProps>(
  ({
    item,
    attachment,
    onDownloadMedia,
    onCancelUpload,
    onCancelDownload,
    onRetryUpload,
    onOpenImage,
    onOpenDocument,
    isSentByMe,
    timeStr,
    isFirstOfDay,
    dateLabel,
    isPreviousSameSender,
    isNextSameSender,
    isSelected,
    isHighlighted,
    readReceiptsEnabled = true,
    onLongPress,
    onRetry,
    onCallBack,
    colors,
    isDark,
  }) => {
    const isFailed = item.status === 'failed';

    // Consecutive message corner radii:
    // Tail is ONLY rendered on the chronologically LAST message of a group (i.e. !isNextSameSender)
    const bubbleCornerStyle = useMemo(() => {
      if (isSentByMe) {
        return {
          borderTopRightRadius: isPreviousSameSender ? 6 : 18,
          borderBottomRightRadius: isNextSameSender ? 18 : 4, // Tail on last
          borderTopLeftRadius: 18,
          borderBottomLeftRadius: 18,
        };
      } else {
        return {
          borderTopLeftRadius: isPreviousSameSender ? 6 : 18,
          borderBottomLeftRadius: isNextSameSender ? 18 : 4, // Tail on last
          borderTopRightRadius: 18,
          borderBottomRightRadius: 18,
        };
      }
    }, [isSentByMe, isPreviousSameSender, isNextSameSender]);

    return (
      <View
        style={[
          styles.messageRowContainer,
          {
            marginBottom: isNextSameSender ? 3 : 10,
          },
        ]}
      >
        {/* Date Separator above day's first message */}
        {dateLabel ? (
          <View style={styles.dateSeparatorWrap}>
            <View
              style={[
                styles.dateSeparatorPill,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.dateSeparatorText, { color: colors.secondary }]}>
                {dateLabel}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Message Bubble Container */}
        <View
          style={[
            styles.bubbleWrapper,
            isSentByMe ? styles.bubbleWrapperSent : styles.bubbleWrapperReceived,
          ]}
        >
          {item.type === 'call' ? (
            <View
              style={[
                styles.callBubbleCard,
                {
                  backgroundColor: item.body.includes('Missed') || item.body.includes('Unanswered')
                    ? isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)'
                    : isDark ? '#1E2026' : '#EAE8E1',
                  borderColor: item.body.includes('Missed') || item.body.includes('Unanswered')
                    ? isDark ? 'rgba(239, 68, 68, 0.3)' : 'rgba(239, 68, 68, 0.22)'
                    : isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
                },
              ]}
            >
              <View style={styles.callBubbleLeft}>
                <View
                  style={[
                    styles.callBubbleIconCircle,
                    {
                      backgroundColor: item.body.includes('Missed') || item.body.includes('Unanswered')
                        ? '#EF4444'
                        : isSentByMe
                        ? colors.accent
                        : '#10B981',
                    },
                  ]}
                >
                  <Ionicons
                    name={item.body.toLowerCase().includes('video') ? 'videocam' : 'call'}
                    size={16}
                    color="#FFFFFF"
                    style={!item.body.toLowerCase().includes('video') && (item.body.includes('Missed') || item.body.includes('Unanswered')) ? { transform: [{ rotate: '135deg' }] } : undefined}
                  />
                </View>

                <View style={styles.callBubbleInfo}>
                  <Text
                    style={[
                      styles.callBubbleTitle,
                      {
                        color: item.body.includes('Missed') || item.body.includes('Unanswered') ? '#EF4444' : colors.text,
                      },
                    ]}
                  >
                    {item.body}
                  </Text>
                  <Text style={[styles.callBubbleSub, { color: colors.secondary }]}>
                    {item.body.includes('Missed') || item.body.includes('Unanswered')
                      ? 'Missed call'
                      : isSentByMe
                      ? 'Outgoing call'
                      : 'Incoming call'}{' '}
                    • {timeStr}
                  </Text>
                </View>
              </View>

              {onCallBack ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={onCallBack}
                  style={[
                    styles.callBubbleBackBtn,
                    {
                      backgroundColor: item.body.includes('Missed') || item.body.includes('Unanswered')
                        ? '#EF4444'
                        : isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(0, 0, 0, 0.06)',
                      borderColor: item.body.includes('Missed') || item.body.includes('Unanswered') ? '#EF4444' : colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={item.body.toLowerCase().includes('video') ? 'videocam' : 'call'}
                    size={13}
                    color={item.body.includes('Missed') || item.body.includes('Unanswered') ? '#FFFFFF' : colors.accent}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.callBubbleBackText,
                      {
                        color: item.body.includes('Missed') || item.body.includes('Unanswered') ? '#FFFFFF' : colors.accent,
                      },
                    ]}
                  >
                    Call back
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : attachment && attachment.kind === 'voice' ? (
            <VoiceMessageBubble
              message={item}
              attachment={attachment}
              isOutgoing={isSentByMe}
              timeStr={timeStr}
              onRetryUpload={() => onRetryUpload && onRetryUpload(attachment.id)}
              onCancelUpload={() => onCancelUpload && onCancelUpload(attachment.id)}
              onRetryDownload={() => onDownloadMedia && onDownloadMedia(item.id)}
              onCancelDownload={() => onCancelDownload && onCancelDownload(attachment.id)}
            />
          ) : (
            <TouchableOpacity
              activeOpacity={0.85}
              onLongPress={() => onLongPress(item)}
              onPress={() => {
                if (isFailed) {
                  onRetry(item);
                }
              }}
              delayLongPress={300}
              style={[
                styles.bubbleBase,
                bubbleCornerStyle,
                isSentByMe
                  ? [
                      styles.bubbleSent,
                      {
                        backgroundColor: isFailed
                          ? isDark
                            ? '#381818'
                            : '#FEE2E2'
                          : colors.accent,
                        borderWidth: isFailed || isSelected || isHighlighted ? 1.5 : 0,
                        borderColor: isFailed
                          ? '#EF4444'
                          : isHighlighted
                          ? '#FFFFFF'
                          : isSelected
                          ? colors.primary
                          : 'transparent',
                      },
                    ]
                  : [
                      styles.bubbleReceived,
                      {
                        backgroundColor: isDark ? '#1E2026' : '#EAE8E1',
                        borderWidth: isSelected || isHighlighted ? 1.5 : 1,
                        borderColor: isHighlighted
                          ? colors.accent
                          : isSelected
                          ? colors.accent
                          : isDark
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(0,0,0,0.05)',
                      },
                    ],
                (isSelected || isHighlighted) && styles.bubbleSelectedShadow,
              ]}
            >
            {/* Forwarded Header Indicator */}
            {item.isForwarded ? (
              <View style={styles.forwardedRow}>
                <Ionicons
                  name="arrow-redo"
                  size={11}
                  color={isSentByMe ? 'rgba(255, 255, 255, 0.78)' : colors.secondary}
                />
                <Text
                  style={[
                    styles.forwardedText,
                    { color: isSentByMe ? 'rgba(255, 255, 255, 0.85)' : colors.secondary },
                  ]}
                >
                  Forwarded
                </Text>
              </View>
            ) : null}

            {/* Bubble Text Body and Metadata */}
            <View style={styles.bubbleContent}>
              {/* Optional Link Preview Card (Sender-fetched, receiver renders what was sent) */}
              {item.linkPreview ? (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    if (item.linkPreview?.url) {
                      Linking.openURL(item.linkPreview.url).catch(() => {});
                    }
                  }}
                  style={[
                    styles.previewCardWrap,
                    {
                      backgroundColor: isSentByMe
                        ? 'rgba(0, 0, 0, 0.18)'
                        : isDark
                        ? 'rgba(255, 255, 255, 0.07)'
                        : 'rgba(0, 0, 0, 0.05)',
                      borderColor: isSentByMe
                        ? 'rgba(255, 255, 255, 0.15)'
                        : isDark
                        ? 'rgba(255, 255, 255, 0.1)'
                        : 'rgba(0, 0, 0, 0.08)',
                    },
                  ]}
                >
                  {item.linkPreview.imageUrl ? (
                    <Image
                      source={{ uri: item.linkPreview.imageUrl }}
                      style={styles.previewImage}
                      resizeMode="cover"
                    />
                  ) : null}
                  <View style={styles.previewMeta}>
                    <View style={styles.previewDomainRow}>
                      <Ionicons
                        name="link-outline"
                        size={11}
                        color={isSentByMe ? 'rgba(255, 255, 255, 0.7)' : colors.secondary}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.previewDomainText,
                          { color: isSentByMe ? 'rgba(255, 255, 255, 0.75)' : colors.secondary },
                        ]}
                        numberOfLines={1}
                      >
                        {(() => {
                          try {
                            return new URL(item.linkPreview.url).hostname.replace(/^www\./, '');
                          } catch {
                            return item.linkPreview.url;
                          }
                        })()}
                      </Text>
                    </View>
                    {item.linkPreview.title ? (
                      <Text
                        style={[
                          styles.previewTitleText,
                          { color: isSentByMe ? '#FFFFFF' : colors.text },
                        ]}
                        numberOfLines={2}
                      >
                        {item.linkPreview.title}
                      </Text>
                    ) : null}
                    {item.linkPreview.description ? (
                      <Text
                        style={[
                          styles.previewDescText,
                          { color: isSentByMe ? 'rgba(255, 255, 255, 0.85)' : colors.secondary },
                        ]}
                        numberOfLines={2}
                      >
                        {item.linkPreview.description}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              ) : null}

              {/* Media Attachment Card (if present) */}
              {attachment ? (
                <View style={styles.mediaContainer}>
                  {attachment.kind === 'image' ? (
                    <View style={styles.imageCard}>
                      {isSentByMe && attachment.status === 'uploading' ? (
                        /* SENDER UPLOADING: IMMEDIATE LOCAL IMAGE + DIMMED OVERLAY + PROGRESS RING + CANCEL */
                        <View style={styles.senderUploadingWrap}>
                          {attachment.localPath ? (
                            <Image
                              source={{ uri: attachment.localPath }}
                              style={[
                                styles.mediaImage,
                                {
                                  opacity: 0.75,
                                  aspectRatio:
                                    attachment.width && attachment.height
                                      ? Math.max(0.75, Math.min(1.8, attachment.width / attachment.height))
                                      : 1.2,
                                },
                              ]}
                              resizeMode="cover"
                            />
                          ) : (
                            <View style={[styles.thumbnailWrap, { backgroundColor: isDark ? '#1F2937' : '#E5E7EB' }]} />
                          )}
                          <View style={styles.mediaOverlay}>
                            <View style={[styles.downloadPill, { backgroundColor: 'rgba(0, 0, 0, 0.72)' }]}>
                              <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                              <Text style={styles.downloadPillText}>Uploading…</Text>
                              <TouchableOpacity
                                onPress={() => onCancelUpload && onCancelUpload(attachment.id)}
                                style={styles.cancelBubbleBtn}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <Ionicons name="close-circle" size={18} color="#FFFFFF" />
                              </TouchableOpacity>
                            </View>
                          </View>
                        </View>
                      ) : isSentByMe && attachment.status === 'upload_failed' ? (
                        /* SENDER UPLOAD FAILED: LOCAL IMAGE + RETRY OVERLAY */
                        <View style={styles.senderUploadingWrap}>
                          {attachment.localPath ? (
                            <Image
                              source={{ uri: attachment.localPath }}
                              style={[
                                styles.mediaImage,
                                {
                                  opacity: 0.5,
                                  aspectRatio:
                                    attachment.width && attachment.height
                                      ? Math.max(0.75, Math.min(1.8, attachment.width / attachment.height))
                                      : 1.2,
                                },
                              ]}
                              resizeMode="cover"
                            />
                          ) : null}
                          <View style={styles.mediaOverlay}>
                            <TouchableOpacity
                              onPress={() => onRetryUpload && onRetryUpload(attachment.id)}
                              style={[styles.downloadPill, { backgroundColor: 'rgba(239, 68, 68, 0.92)' }]}
                              activeOpacity={0.8}
                            >
                              <Ionicons name="refresh" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                              <Text style={styles.downloadPillText}>
                                {attachment.errorReason === 'Cancelled by user'
                                  ? 'Cancelled · Tap to retry'
                                  : (attachment.errorReason || 'Upload Failed · Retry')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : attachment.status === 'downloaded' && attachment.localPath ? (
                        /* DOWNLOADED SHARP IMAGE: TAP TO OPEN VIEWER */
                        <TouchableOpacity
                          activeOpacity={0.9}
                          onPress={() => onOpenImage && onOpenImage(attachment)}
                        >
                          <Image
                            source={{ uri: attachment.localPath }}
                            style={[
                              styles.mediaImage,
                              {
                                aspectRatio:
                                  attachment.width && attachment.height
                                    ? Math.max(0.75, Math.min(1.8, attachment.width / attachment.height))
                                    : 1.2,
                              },
                            ]}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      ) : (
                        /* RECEIVER NOT DOWNLOADED / DOWNLOADING / EXPIRED */
                        <View
                          style={[
                            styles.thumbnailWrap,
                            { backgroundColor: isDark ? '#1F2937' : '#E5E7EB' },
                          ]}
                        >
                          {attachment.thumbBase64 ? (
                            <Image
                              source={{ uri: attachment.thumbBase64 }}
                              style={styles.thumbnailImage}
                              blurRadius={Platform.OS === 'android' ? 6 : 10}
                              resizeMode="cover"
                            />
                          ) : null}

                          <View style={styles.mediaOverlay}>
                            {attachment.status === 'remote' ? (
                              <TouchableOpacity
                                style={[styles.downloadPill, { backgroundColor: 'rgba(0, 0, 0, 0.72)' }]}
                                activeOpacity={0.8}
                                onPress={() => onDownloadMedia && onDownloadMedia(item.id)}
                              >
                                <Ionicons
                                  name={attachment.errorReason ? 'refresh' : 'arrow-down-circle'}
                                  size={18}
                                  color="#FFFFFF"
                                  style={{ marginRight: 6 }}
                                />
                                <Text style={styles.downloadPillText}>
                                  {attachment.errorReason
                                    ? 'Retry Download'
                                    : attachment.sizeBytes
                                    ? `${(attachment.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                                    : 'Download'}
                                </Text>
                              </TouchableOpacity>
                            ) : attachment.status === 'downloading' ? (
                              <View style={[styles.downloadPill, { backgroundColor: 'rgba(0, 0, 0, 0.76)' }]}>
                                <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                                <Text style={styles.downloadPillText}>Downloading…</Text>
                                <TouchableOpacity
                                  onPress={() => onCancelDownload && onCancelDownload(attachment.id)}
                                  style={styles.cancelBubbleBtn}
                                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                >
                                  <Ionicons name="close-circle" size={18} color="#FFFFFF" />
                                </TouchableOpacity>
                              </View>
                            ) : attachment.status === 'expired' ? (
                              <View style={[styles.downloadPill, { backgroundColor: 'rgba(107, 114, 128, 0.88)' }]}>
                                <Ionicons name="alert-circle" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
                                <Text style={styles.downloadPillText}>No longer available</Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                      )}
                    </View>
                  ) : (
                    /* Document Card */
                    <TouchableOpacity
                      activeOpacity={attachment.status === 'downloaded' || attachment.status === 'upload_failed' ? 0.8 : 1}
                      onPress={() => {
                        if (attachment.status === 'downloaded') {
                          onOpenDocument && onOpenDocument(attachment);
                        } else if (attachment.status === 'upload_failed') {
                          onRetryUpload && onRetryUpload(attachment.id);
                        }
                      }}
                      style={[
                        styles.docCard,
                        {
                          backgroundColor: isSentByMe
                            ? 'rgba(0, 0, 0, 0.2)'
                            : isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(0, 0, 0, 0.06)',
                        },
                      ]}
                    >
                      <View style={styles.docIconWrap}>
                        <Ionicons
                          name={
                            attachment.fileName.toLowerCase().endsWith('.pdf')
                              ? 'document-text'
                              : 'document-outline'
                          }
                          size={28}
                          color={isSentByMe ? '#FFFFFF' : colors.accent}
                        />
                      </View>
                      <View style={{ flex: 1, marginHorizontal: 8 }}>
                        <Text
                          style={[styles.docNameText, { color: isSentByMe ? '#FFFFFF' : colors.text }]}
                          numberOfLines={1}
                        >
                          {attachment.fileName}
                        </Text>
                        <Text
                          style={[
                            styles.docMetaText,
                            { color: isSentByMe ? 'rgba(255, 255, 255, 0.75)' : colors.secondary },
                          ]}
                        >
                          {attachment.sizeBytes
                            ? `${(attachment.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                            : ''}
                        </Text>
                      </View>
                      {attachment.status === 'remote' ? (
                        <TouchableOpacity
                          onPress={() => onDownloadMedia && onDownloadMedia(item.id)}
                          style={styles.docDownloadBtn}
                        >
                          <Ionicons
                            name={attachment.errorReason ? 'refresh' : 'arrow-down-circle'}
                            size={24}
                            color={isSentByMe ? '#FFFFFF' : colors.accent}
                          />
                        </TouchableOpacity>
                      ) : attachment.status === 'downloading' || attachment.status === 'uploading' ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <ActivityIndicator
                            size="small"
                            color={isSentByMe ? '#FFFFFF' : colors.accent}
                            style={{ marginRight: 6 }}
                          />
                          <TouchableOpacity
                            onPress={() => {
                              if (attachment.status === 'uploading') {
                                onCancelUpload && onCancelUpload(attachment.id);
                              } else {
                                onCancelDownload && onCancelDownload(attachment.id);
                              }
                            }}
                          >
                            <Ionicons
                              name="close-circle"
                              size={20}
                              color={isSentByMe ? '#FFFFFF' : colors.accent}
                            />
                          </TouchableOpacity>
                        </View>
                      ) : attachment.status === 'upload_failed' ? (
                        <TouchableOpacity
                          onPress={() => onRetryUpload && onRetryUpload(attachment.id)}
                        >
                          <Ionicons name="refresh" size={22} color="#EF4444" />
                        </TouchableOpacity>
                      ) : (
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color={isSentByMe ? 'rgba(255,255,255,0.7)' : colors.secondary}
                        />
                      )}
                    </TouchableOpacity>
                  )}
                </View>
              ) : (item.type === 'image' || item.type === 'document' || item.type === 'media') ? (
                /* Media message pending attachment record */
                <View style={[styles.skeletonMediaWrap, { backgroundColor: isDark ? '#1F2937' : '#E5E7EB' }]}>
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text style={[styles.skeletonMediaText, { color: colors.secondary }]}>Loading media…</Text>
                </View>
              ) : null}

              {/* Text body / caption (NEVER show raw filename or JSON) */}
              {(item.body &&
                item.body.trim().length > 0 &&
                item.body !== attachment?.fileName &&
                !item.body.startsWith('{') &&
                !/\.(jpg|jpeg|png|webp|gif|pdf|docx?|xlsx?)$/i.test(item.body.trim())) ? (
                <Text
                  style={[
                    styles.bubbleBodyText,
                    {
                      color: isSentByMe
                        ? isFailed
                          ? isDark
                            ? '#FCA5A5'
                            : '#DC2626'
                          : '#FFFFFF'
                        : colors.text,
                    },
                  ]}
                >
                  {item.body}
                </Text>
              ) : null}

              {/* Time and Delivery Indicators Inside the Bubble at Bottom-Right */}
              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.metaTimeInside,
                    {
                      color: isSentByMe
                        ? isFailed
                          ? '#FCA5A5'
                          : 'rgba(255, 255, 255, 0.78)'
                        : colors.secondary,
                    },
                  ]}
                >
                  {timeStr}
                </Text>

                {isSentByMe ? (
                  <View style={styles.tickInsideBubble}>
                    {item.status === 'pending' ? (
                      <Ionicons
                        name="time-outline"
                        size={11.5}
                        color={isFailed ? '#FCA5A5' : 'rgba(255, 255, 255, 0.78)'}
                      />
                    ) : item.status === 'sent' ? (
                      <Ionicons
                        name="checkmark-outline"
                        size={12.5}
                        color="rgba(255, 255, 255, 0.88)"
                      />
                    ) : item.status === 'delivered' ? (
                      <Ionicons
                        name="checkmark-done-outline"
                        size={12.5}
                        color="rgba(255, 255, 255, 0.95)"
                      />
                    ) : item.status === 'read' ? (
                      <Ionicons
                        name={readReceiptsEnabled ? "checkmark-done" : "checkmark-done-outline"}
                        size={13}
                        color={readReceiptsEnabled ? "#38BDF8" : "rgba(255, 255, 255, 0.95)"}
                      />
                    ) : item.status === 'failed' ? (
                      <Ionicons
                        name="alert-circle"
                        size={12.5}
                        color="#EF4444"
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          </TouchableOpacity>
        )}

          {/* Tap to Retry prompt for failed messages */}
          {isSentByMe && isFailed && (!attachment || attachment.kind !== 'voice') ? (
            <TouchableOpacity
              onPress={() => onRetry(item)}
              style={styles.retryPromptWrap}
              activeOpacity={0.7}
            >
              <Ionicons name="refresh-outline" size={12} color="#EF4444" style={{ marginRight: 3 }} />
              <Text style={styles.retryPromptText}>Failed • Tap to retry</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.item.id === nextProps.item.id &&
      prevProps.item.status === nextProps.item.status &&
      prevProps.item.body === nextProps.item.body &&
      prevProps.item.isForwarded === nextProps.item.isForwarded &&
      JSON.stringify(prevProps.item.linkPreview) === JSON.stringify(nextProps.item.linkPreview) &&
      prevProps.attachment?.id === nextProps.attachment?.id &&
      prevProps.attachment?.status === nextProps.attachment?.status &&
      prevProps.attachment?.localPath === nextProps.attachment?.localPath &&
      prevProps.attachment?.progress === nextProps.attachment?.progress &&
      prevProps.attachment?.errorReason === nextProps.attachment?.errorReason &&
      prevProps.attachment?.isListened === nextProps.attachment?.isListened &&
      prevProps.isSelected === nextProps.isSelected &&
      prevProps.isHighlighted === nextProps.isHighlighted &&
      prevProps.isFirstOfDay === nextProps.isFirstOfDay &&
      prevProps.dateLabel === nextProps.dateLabel &&
      prevProps.isPreviousSameSender === nextProps.isPreviousSameSender &&
      prevProps.isNextSameSender === nextProps.isNextSameSender &&
      prevProps.isDark === nextProps.isDark &&
      prevProps.colors === nextProps.colors
    );
  }
);

MessageBubble.displayName = 'MessageBubble';

// -------------------------------------------------------------
// MAIN INDIVIDUAL CHAT SCREEN
// -------------------------------------------------------------
export default function IndividualChatScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ number: string; highlightMessageId?: string; fromNotification?: string }>();
  const contactNumber = useMemo(() => {
    try {
      return decodeURIComponent(params.number || '');
    } catch {
      return params.number || '';
    }
  }, [params.number]);
  const insets = useSafeAreaInsets();
  const { colors, spacing, radii, typography, isDark } = useTheme();

  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => {
        setKeyboardHeight(e.endCoordinates?.height || 0);
        setIsKeyboardVisible(true);
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setKeyboardHeight(0);
        setIsKeyboardVisible(false);
      }
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const [contact, setContact] = useState<Contact | null>(null);
  const [serverProfile, setServerProfile] = useState<{ displayName: string | null; about: string | null; avatar?: any } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [highlightedId, setHighlightedId] = useState<string | null>(params.highlightMessageId || null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [hasError, setHasError] = useState(false);

  // Composer Input Bar State
  const [inputText, setInputText] = useState('');
  const [inputHeight, setInputHeight] = useState(38);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const inputRef = useRef<any>(null);
  const flatListRef = useRef<FlatList<Message>>(null);

  // Voice Recording State
  const [recorderState, setRecorderState] = useState<RecorderState>('idle');
  const [recordingDurationMs, setRecordingDurationMs] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(15);
  const [isNearCap, setIsNearCap] = useState(false);
  const [remainingCapSec, setRemainingCapSec] = useState(300);
  const [isSlideToCancelActive, setIsSlideToCancelActive] = useState(false);
  const [isLockedHandsFree, setIsLockedHandsFree] = useState(false);
  const micTouchStartRef = useRef<{ x: number; y: number; time: number }>({ x: 0, y: 0, time: 0 });

  // Blocked Contact State
  const [isContactBlocked, setIsContactBlocked] = useState(false);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);

  // Message Actions Sheet State
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [isActionsSheetVisible, setIsActionsSheetVisible] = useState(false);

  // Attachment Sheet State
  const [isAttachmentSheetVisible, setIsAttachmentSheetVisible] = useState(false);

  const messagesRef = useRef<Message[]>([]);
  const isLoadingMoreRef = useRef(false);
  const hasMoreRef = useRef(true);

  useEffect(() => {
    messagesRef.current = messages;
    isLoadingMoreRef.current = isLoadingMore;
    hasMoreRef.current = hasMore;
  }, [messages, isLoadingMore, hasMore]);

  // Overflow Menu & Toast
  const [isOverflowVisible, setIsOverflowVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const conversationId = useMemo(() => getConversationId(contactNumber), [contactNumber]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  }, []);

  // Load Contact information & sync server profile
  useEffect(() => {
    if (!contactNumber) return;
    contactsRepository.getContact(contactNumber).then((found) => {
      setContact(found);
      NumbersApi.lookupNumber(contactNumber)
        .then(async (res) => {
          if (res.exists && res.profile) {
            setServerProfile(res.profile);
            if (res.profile.avatar) {
              await contactsRepository.updateProfileMetadata(contactNumber, {
                about: res.profile.about || undefined,
                avatarKind: res.profile.avatar.kind,
                avatarValue: res.profile.avatar.value,
              });
              await conversationsRepository.updateAvatar(
                contactNumber,
                res.profile.avatar.kind,
                res.profile.avatar.value
              );
            }
          }
        })
        .catch(() => {});
    });
  }, [contactNumber]);

  // Sync blocked status for this contact
  useEffect(() => {
    if (!contactNumber) return;
    let isMounted = true;
    const checkBlocked = () => {
      blockedRepository.isBlocked(contactNumber).then((blocked) => {
        if (isMounted) setIsContactBlocked(blocked);
      });
    };
    checkBlocked();
    const unsubscribe = blockedRepository.subscribe(checkBlocked);
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [contactNumber]);

  // Load and subscribe to privacy settings (read receipts)
  useEffect(() => {
    let isMounted = true;
    const loadPrivacy = () => {
      settingsRepository.getPrivacySettings().then((p) => {
        if (isMounted) setReadReceiptsEnabled(p.readReceipts);
      });
    };
    loadPrivacy();
    const unsubscribe = settingsRepository.subscribe(loadPrivacy);
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Live Presence & Typing Subscription
  const [presence, setPresence] = useState<PresenceInfo>(() =>
    presenceService.getPresence(contactNumber)
  );

  useEffect(() => {
    if (!contactNumber) return;
    const unsubscribe = presenceService.subscribePresence(contactNumber, (info) => {
      setPresence(info);
    });
    return () => {
      unsubscribe();
      presenceService.sendTypingStop(contactNumber);
    };
  }, [contactNumber]);

  const headerStatus = useMemo(() => {
    if (presence.isTyping) return 'typing…';
    if (presence.online) return 'online';
    if (presence.lastSeen) return formatLastSeen(presence.lastSeen);
    return '';
  }, [presence]);

  // Load newest messages (only shows full loading skeleton on initial screen mount)
  const loadInitialMessages = useCallback(
    async (isInitial = false) => {
      if (isInitial) {
        setIsLoading(true);
      }
      setHasError(false);
      try {
        const data = await messagesRepository.getMessages(conversationId, { limit: PAGE_SIZE });
        setMessages(data);
        const more = data.length === PAGE_SIZE;
        hasMoreRef.current = more;
        setHasMore(more);
      } catch {
        setHasError(true);
      } finally {
        if (isInitial) {
          setIsLoading(false);
        }
      }
    },
    [conversationId]
  );

  useEffect(() => {
    void Promise.resolve().then(() => {
      loadInitialMessages(true);
    });
    const unsubscribe = messagesRepository.subscribe(() => {
      loadInitialMessages(false);
    });
    return unsubscribe;
  }, [loadInitialMessages]);

  // Media Attachments State & Subscription
  const [attachmentsMap, setAttachmentsMap] = useState<Record<string, Attachment>>({});

  useEffect(() => {
    let isMounted = true;
    const loadAttachments = async () => {
      try {
        const list = await attachmentsRepository.getAttachmentsForConversation(conversationId);
        if (!isMounted) return;
        const map: Record<string, Attachment> = {};
        for (const a of list) {
          const current = map[a.messageId];
          if (!current) {
            map[a.messageId] = a;
          } else if (current.status !== 'downloaded' && a.status === 'downloaded' && a.localPath) {
            map[a.messageId] = a;
          }
        }
        setAttachmentsMap(map);
      } catch {
        // Ignore
      }
    };

    void loadAttachments();
    const unsubscribe = attachmentsRepository.subscribe(loadAttachments);
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [conversationId]);

  const handleDownloadMedia = useCallback(async (msgId: string) => {
    try {
      const updated = await mediaTransport.downloadMedia(msgId);
      if (updated) {
        setAttachmentsMap((prev) => ({
          ...prev,
          [msgId]: updated,
        }));
      }
    } catch (err: any) {
      if (err?.message?.includes('cancel') || err?.message?.includes('abort') || err?.message?.includes('Cancelled')) {
        return;
      }
      console.warn('[Chat] Download failed silently for retry:', err?.message || err);
    }
  }, []);

  const handleCancelUpload = useCallback(async (attId: string) => {
    try {
      setAttachmentsMap((prev) => {
        const found = Object.values(prev).find((a) => a.id === attId);
        if (found) {
          return {
            ...prev,
            [found.messageId]: {
              ...found,
              status: 'upload_failed',
              errorReason: 'Cancelled by user',
            },
          };
        }
        return prev;
      });
      await mediaTransport.cancelUpload(attId);
    } catch {
      // ignore silently
    }
  }, []);

  const handleCancelDownload = useCallback(async (attId: string) => {
    try {
      await mediaTransport.cancelDownload(attId);
    } catch {
      // ignore
    }
  }, []);

  const handleRetryUpload = useCallback(async (attId: string) => {
    try {
      showToast('Retrying upload…');
      setAttachmentsMap((prev) => {
        const found = Object.values(prev).find((a) => a.id === attId);
        if (found) {
          return {
            ...prev,
            [found.messageId]: {
              ...found,
              status: 'uploading',
              progress: 0,
              errorReason: null,
            },
          };
        }
        return prev;
      });
      await mediaTransport.retryUpload(attId);
    } catch (err: any) {
      console.warn('[Chat] Retry upload error:', err?.message || err);
    }
  }, [showToast]);

  const handleOpenImage = useCallback((att: Attachment) => {
    router.push({
      pathname: '/chats/media-viewer',
      params: {
        attachmentId: att.id,
        conversationId,
      },
    });
  }, [conversationId, router]);

  const handleOpenDocument = useCallback(async (att: Attachment) => {
    router.push({
      pathname: '/chats/document-preview',
      params: {
        attachmentId: att.id,
      },
    });
  }, [router]);

  // Subscribe to transport status changes to update message delivery indicators in real time
  // and manage active conversation tracking across focus and app state changes.
  useEffect(() => {
    // Notify transport that user is actively viewing this chat (suppresses notifications and clears unread badge)
    wsTransport.setActiveConversation(conversationId, contactNumber);
    wsTransport.markConversationAsRead(conversationId, contactNumber);

    const unsubscribeStatus = wsTransport.onStatusUpdate((event) => {
      if (event.conversationId === conversationId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === event.messageId ? { ...m, status: event.status } : m))
        );
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        wsTransport.setActiveConversation(conversationId, contactNumber);
        wsTransport.markConversationAsRead(conversationId, contactNumber);
      } else {
        wsTransport.setActiveConversation(null);
      }
    });

    return () => {
      wsTransport.setActiveConversation(null);
      unsubscribeStatus();
      appStateSub.remove();
    };
  }, [conversationId, contactNumber]);

  // Load older messages when scrolling upwards (inverted list end reached)
  const handleLoadMore = useCallback(async () => {
    if (isLoadingMoreRef.current || !hasMoreRef.current || messagesRef.current.length === 0) return;

    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const currentList = messagesRef.current;
      const oldestMessage = currentList[currentList.length - 1];
      const olderData = await messagesRepository.getMessages(conversationId, {
        limit: PAGE_SIZE,
        before: oldestMessage.createdAt,
      });

      if (olderData.length > 0) {
        setMessages((prev) => [...prev, ...olderData]);
        const more = olderData.length === PAGE_SIZE;
        hasMoreRef.current = more;
        setHasMore(more);
      } else {
        hasMoreRef.current = false;
        setHasMore(false);
      }
    } catch {
      // Ignore pagination errors
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [conversationId]);

  // Contact display name and initials (Precedence: saved contact nickname > server profile name > formatted number)
  const displayName = useMemo(() => {
    if (contact?.name) return contact.name;
    if (serverProfile?.displayName) return serverProfile.displayName;
    const digits = contactNumber.replace(/\D/g, '');
    if (digits.length === 10) {
      return `+91 ${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
    }
    return contactNumber || 'Conversation';
  }, [contact, serverProfile, contactNumber]);

  const handleBack = useCallback(() => {
    hapticFeedback.navigation();
    if (params.fromNotification === '1') {
      router.replace('/(tabs)/chats');
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/chats');
    }
  }, [router, params.fromNotification]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isAttachmentSheetVisible) {
        setIsAttachmentSheetVisible(false);
        return true;
      }
      if (isActionsSheetVisible) {
        setIsActionsSheetVisible(false);
        return true;
      }
      if (isOverflowVisible) {
        setIsOverflowVisible(false);
        return true;
      }
      if (recorderState !== 'idle') {
        voiceRecorder.cancelRecording();
        setRecorderState('idle');
        return true;
      }
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [isAttachmentSheetVisible, isActionsSheetVisible, isOverflowVisible, recorderState, handleBack]);

  const displayInitials = useMemo(() => {
    if (contact?.avatarInitials) return contact.avatarInitials;
    if (contact?.name) {
      const parts = contact.name.trim().split(' ');
      return (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0].slice(0, 2)).toUpperCase();
    }
    return 'VU';
  }, [contact]);

  // Navigate to Contact Profile
  const handleOpenProfile = useCallback(() => {
    if (!contactNumber) return;
    router.push({
      pathname: '/contacts/[number]',
      params: { number: contactNumber },
    });
  }, [router, contactNumber]);

  // Block / Unblock Contact
  const handleToggleBlock = useCallback(async () => {
    setIsOverflowVisible(false);
    if (isContactBlocked) {
      const ok = await confirm({
        title: 'Unblock Contact',
        message: `Unblock ${displayName}? You will be able to send and receive messages with this contact.`,
        confirmLabel: 'Unblock',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
      try {
        await blockedRepository.unblock(contactNumber);
        setIsContactBlocked(false);
        showToast(`${displayName} unblocked`);
      } catch {
        showToast('Failed to unblock contact');
      }
    } else {
      const ok = await confirm({
        title: 'Block Contact',
        message: `Block ${displayName}? Blocked contacts cannot call or send you messages.`,
        confirmLabel: 'Block',
        destructive: true,
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
      try {
        await blockedRepository.block(contactNumber);
        setIsContactBlocked(true);
        showToast(`${displayName} blocked`);
      } catch {
        showToast('Failed to block contact');
      }
    }
  }, [isContactBlocked, displayName, contactNumber, showToast]);

  // Header Actions
  const handleVoiceCall = useCallback(() => {
    if (contactNumber) {
      callManager.startCall(contactNumber, 'voice');
    }
  }, [contactNumber]);

  const handleVideoCall = useCallback(() => {
    if (contactNumber) {
      callManager.startCall(contactNumber, 'video');
    }
  }, [contactNumber]);

  // Retry sending a failed message
  const handleRetry = useCallback(
    async (failedMessage: Message) => {
      // If it is a media message, route through handleRetryUpload so the media is re-uploaded
      const att = attachmentsMap[failedMessage.id];
      if (att && att.status === 'upload_failed') {
        await handleRetryUpload(att.id);
        return;
      }

      const retryingMsg: Message = { ...failedMessage, status: 'pending' };
      setMessages((prev) =>
        prev.map((m) => (m.id === failedMessage.id ? retryingMsg : m))
      );
      await messagesRepository.updateMessageStatus(failedMessage.id, 'pending');
      await conversationsRepository.updateDeliveryStatus(failedMessage.conversationId, 'pending');

      try {
        await wsTransport.sendMessage(retryingMsg);
      } catch {
        await messagesRepository.updateMessageStatus(failedMessage.id, 'failed');
        await conversationsRepository.updateDeliveryStatus(failedMessage.conversationId, 'failed');
        setMessages((prev) =>
          prev.map((m) => (m.id === failedMessage.id ? { ...m, status: 'failed' } : m))
        );
      }
    },
    [attachmentsMap, handleRetryUpload]
  );

  // Send message handler
  const handleSend = useCallback(async () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;

    // Clear input field immediately and keep keyboard open
    setInputText('');
    setInputHeight(38);
    presenceService.sendTypingStop(contactNumber);

    // Fetch link preview if enabled and URL present (sender-side only)
    const previewData = await linkPreviewService.getOrFetchPreview(trimmed, contactNumber);

    const messageId = Crypto.randomUUID();
    const newMessage: Message = {
      id: messageId,
      conversationId,
      senderNumber: 'me',
      type: 'text',
      body: trimmed,
      createdAt: new Date().toISOString(),
      status: 'pending',
      linkPreview: previewData,
    };

    // Optimistically prepend to messages
    setMessages((prev) => [newMessage, ...prev]);

    // Scroll to bottom (offset 0 in inverted FlatList)
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });

    // Update in-memory repositories immediately
    await messagesRepository.addMessage(newMessage);
    await conversationsRepository.updateLastMessage({
      conversationId,
      phoneNumber: contactNumber,
      name: displayName,
      message: trimmed,
      status: 'pending',
      isOutgoing: true,
      incrementUnread: false,
    });

    // Send through transport
    try {
      await wsTransport.sendMessage(newMessage);
    } catch {
      // Mark failed upon rejection
      await messagesRepository.updateMessageStatus(newMessage.id, 'failed');
      await conversationsRepository.updateDeliveryStatus(conversationId, 'failed');
      setMessages((prev) =>
        prev.map((m) => (m.id === newMessage.id ? { ...m, status: 'failed' } : m))
      );
    }
  }, [inputText, conversationId, contactNumber, displayName]);

  // Voice Recording Handlers
  const handleFinalizeAndSendVoice = useCallback(async () => {
    try {
      setRecorderState('idle');
      setIsLockedHandsFree(false);
      setIsSlideToCancelActive(false);
      const result = await voiceRecorder.stopAndFinalize();
      if (result) {
        await mediaTransport.sendMedia({
          conversationId,
          recipientNumber: contactNumber,
          localUri: result.uri,
          mimeType: 'audio/m4a',
          fileName: `VOICE_${Date.now()}.m4a`,
          kind: 'voice',
          durationMs: result.durationMs,
          waveform: result.waveform,
        });
      }
    } catch (e: any) {
      console.warn('[Chat] Voice message send failed:', e?.message || e);
    }
  }, [conversationId, contactNumber]);

  const handleDiscardRecording = useCallback(async () => {
    setRecorderState('idle');
    setIsLockedHandsFree(false);
    setIsSlideToCancelActive(false);
    await voiceRecorder.cancelRecording();
    showToast('Discarded');
  }, [showToast]);

  const handleTogglePauseRecording = useCallback(() => {
    if (recorderState === 'paused') {
      voiceRecorder.resumeRecording();
    } else {
      voiceRecorder.pauseRecording();
    }
  }, [recorderState]);

  const handleStartVoiceRecording = useCallback(async () => {
    try {
      setIsSlideToCancelActive(false);
      setIsLockedHandsFree(true);
      await voiceRecorder.startRecording();
    } catch (e: any) {
      console.warn('[Chat] Failed to start voice recording:', e?.message || e);
    }
  }, []);

  const handleMicTouchMove = useCallback((e: any) => {
    if (recorderState === 'idle') return;
    const pageX = e.nativeEvent.pageX || 0;
    const pageY = e.nativeEvent.pageY || 0;
    const dx = pageX - micTouchStartRef.current.x;
    const dy = pageY - micTouchStartRef.current.y;

    if (dx < -55 && !isLockedHandsFree) {
      setIsSlideToCancelActive(true);
    } else {
      setIsSlideToCancelActive(false);
    }

    if (dy < -55 && !isLockedHandsFree) {
      voiceRecorder.lockHandsFree();
      setIsLockedHandsFree(true);
      setIsSlideToCancelActive(false);
    }
  }, [recorderState, isLockedHandsFree]);

  const handleMicTouchEnd = useCallback(async (e: any) => {
    const elapsed = Date.now() - micTouchStartRef.current.time;

    if (isLockedHandsFree) {
      // In hands-free mode: do not finalize on finger lift
      return;
    }

    const pageX = e.nativeEvent?.pageX || 0;
    const dx = pageX - micTouchStartRef.current.x;

    if (isSlideToCancelActive || dx < -55) {
      await voiceRecorder.cancelRecording();
      setIsSlideToCancelActive(false);
      showToast('Cancelled');
      return;
    }

    if (elapsed < 1000) {
      // Short tap: discard silently with hint
      await voiceRecorder.cancelRecording();
      showToast('Hold to record');
      return;
    }

    if (recorderState === 'idle') return;

    await handleFinalizeAndSendVoice();
  }, [recorderState, isLockedHandsFree, isSlideToCancelActive, handleFinalizeAndSendVoice, showToast]);

  const handleMicTouchCancel = useCallback(async () => {
    if (recorderState !== 'idle' && !isLockedHandsFree) {
      await voiceRecorder.cancelRecording();
      setIsSlideToCancelActive(false);
    }
  }, [recorderState, isLockedHandsFree]);

  useEffect(() => {
    voiceRecorder.setHardCapListener(async () => {
      showToast('Maximum recording time (5m) reached');
      await handleFinalizeAndSendVoice();
    });
    voiceRecorder.setProgressListener((prog) => {
      setRecorderState(prog.state);
      setRecordingDurationMs(prog.durationMs);
      setRecordingMetering(prog.currentMetering);
      setIsNearCap(prog.isNearCap);
      setRemainingCapSec(prog.remainingSeconds);
    });
    return () => {
      voiceRecorder.setHardCapListener(null);
      voiceRecorder.setProgressListener(null);
      voicePlayer.stop();
      voiceRecorder.cancelRecording();
    };
  }, [handleFinalizeAndSendVoice, showToast]);

  // Long Press on Message Bubble
  const handleLongPressMessage = useCallback((message: Message) => {
    setSelectedMessage(message);
    setIsActionsSheetVisible(true);
  }, []);

  const closeActionsSheet = useCallback(() => {
    setIsActionsSheetVisible(false);
    setSelectedMessage(null);
  }, []);

  // Action: Copy Message
  const handleCopyMessage = useCallback(async () => {
    if (!selectedMessage) return;
    await Clipboard.setStringAsync(selectedMessage.body);
    showToast('Message copied to clipboard');
    closeActionsSheet();
  }, [selectedMessage, closeActionsSheet, showToast]);

  // Action: Forward Message -> Navigate to /chats/forward?messageIds=...
  const handleForwardMessage = useCallback(() => {
    if (!selectedMessage) return;
    const msgId = selectedMessage.id;
    closeActionsSheet();
    router.push({
      pathname: '/chats/forward',
      params: { messageIds: msgId, fromNumber: contactNumber },
    });
  }, [selectedMessage, closeActionsSheet, router, contactNumber]);

  // Action: Message Info (Sent only) -> Navigate to /chats/[number]/info?messageId=...
  const handleMessageInfo = useCallback(() => {
    if (!selectedMessage) return;
    const msgId = selectedMessage.id;
    closeActionsSheet();
    router.push({
      pathname: '/chats/[number]/info',
      params: { number: contactNumber, messageId: msgId },
    });
  }, [selectedMessage, closeActionsSheet, router, contactNumber]);

  // Action: Delete Message
  const handleDeleteMessage = useCallback(async () => {
    if (!selectedMessage) return;
    const msgId = selectedMessage.id;
    closeActionsSheet();

    const ok = await confirm({
      title: 'Delete Message?',
      message: 'This message will be deleted for you on this device.',
      confirmLabel: 'Delete',
      destructive: true,
      cancelLabel: 'Cancel',
    });
    if (!ok) return;

    const att = attachmentsMap[msgId];
    if (att?.localPath) {
      await FileSystem.deleteAsync(att.localPath, { idempotent: true }).catch(() => {});
    }
    await messagesRepository.deleteMessage(msgId);
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    showToast('Message deleted');
  }, [selectedMessage, attachmentsMap, closeActionsSheet, showToast]);

  // Action: Save to Device
  const handleSaveMessageToDevice = useCallback(async () => {
    if (!selectedMessage) return;
    const att = attachmentsMap[selectedMessage.id];
    closeActionsSheet();

    if (!att || !att.localPath) {
      showToast('Media file not available locally');
      return;
    }

    try {
      if (att.kind === 'image') {
        if (Platform.OS === 'android') {
          try {
            const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
            if (permissions.granted) {
              const mimeType = att.mime || 'image/jpeg';
              const newFileUri = await FileSystem.StorageAccessFramework.createFileAsync(
                permissions.directoryUri,
                att.fileName,
                mimeType
              );
              const base64Data = await FileSystem.readAsStringAsync(att.localPath, {
                encoding: FileSystem.EncodingType.Base64,
              });
              await FileSystem.writeAsStringAsync(newFileUri, base64Data, {
                encoding: FileSystem.EncodingType.Base64,
              });
              showToast('Saved to device storage');
              return;
            }
          } catch (safErr) {
            console.warn('[Chat] SAF save fallback:', safErr);
          }
        }
        const targetUri = `${FileSystem.documentDirectory}${att.fileName}`;
        await FileSystem.copyAsync({ from: att.localPath, to: targetUri });
        showToast('Saved to device storage');
      } else {
        const targetUri = `${FileSystem.documentDirectory}${att.fileName}`;
        await FileSystem.copyAsync({ from: att.localPath, to: targetUri });
        showToast(`Saved to ${att.fileName}`);
      }
    } catch (err: any) {
      showDialog({
        title: 'Save Failed',
        message: err?.message || 'Could not save file to device',
      });
    }
  }, [selectedMessage, attachmentsMap, closeActionsSheet, showToast]);

  // Attachment Options
  const handleAttachmentOption = useCallback(
    async (type: 'photos' | 'camera' | 'document') => {
      setIsAttachmentSheetVisible(false);
      // Wait for modal to cleanly unmount on Android before launching system activities
      await new Promise((resolve) => setTimeout(resolve, 150));

      if (type === 'photos') {
        try {
          const result = await securityService.withSystemPicker(() =>
            ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsMultipleSelection: false,
              allowsEditing: false,
              quality: 0.7,
              base64: true,
            })
          );
          if (!result.canceled && result.assets && result.assets.length > 0) {
            // Check for unsupported videos
            const hasVideo = result.assets.some(
              (a: any) => a.type === 'video' || a.mimeType?.startsWith('video/')
            );
            if (hasVideo) {
              showDialog({
                title: 'Notice',
                message: "Video isn't supported yet",
              });
              return;
            }

            const assetsToSend = result.assets.slice(0, 10);
            showToast(`Encrypting & uploading ${assetsToSend.length} photo${assetsToSend.length > 1 ? 's' : ''}…`);
            for (const asset of assetsToSend) {
              try {
                await mediaTransport.sendMedia({
                  conversationId,
                  recipientNumber: contactNumber,
                  localUri: asset.uri,
                  mimeType: asset.mimeType || 'image/jpeg',
                  fileName: asset.fileName || `IMG_${Date.now()}.jpg`,
                  base64: asset.base64 || undefined,
                });
              } catch (err: any) {
                console.warn('[Chat] Image upload failed or cancelled:', err?.message || err);
              }
            }
          }
        } catch (err: any) {
          showDialog({
            title: 'Photo Selection Failed',
            message: err?.message || 'Failed to select photo',
          });
        }
      } else if (type === 'camera') {
        try {
          const { status } = await ImagePicker.requestCameraPermissionsAsync();
          if (status !== 'granted') {
            showDialog({
              title: 'Permission Denied',
              message: 'Camera permission is required to capture photos.',
            });
            return;
          }
          const result = await securityService.withSystemPicker(() =>
            ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              allowsEditing: false,
              quality: 0.7,
              base64: true,
            })
          );
          if (!result.canceled && result.assets && result.assets.length > 0) {
            const asset = result.assets[0];
            showToast('Encrypting & uploading photo…');
            try {
              await mediaTransport.sendMedia({
                conversationId,
                recipientNumber: contactNumber,
                localUri: asset.uri,
                mimeType: asset.mimeType || 'image/jpeg',
                fileName: asset.fileName || `CAM_${Date.now()}.jpg`,
                base64: asset.base64 || undefined,
              });
              showToast('Photo sent');
            } catch (err: any) {
              console.warn('[Chat] Photo send failed or cancelled:', err?.message || err);
            }
          }
        } catch (err: any) {
          showDialog({
            title: 'Camera Error',
            message: err?.message || 'Camera error',
          });
        }
      } else if (type === 'document') {
        try {
          const { File } = await import('expo-file-system');
          const pickResult = await securityService.withSystemPicker(() =>
            File.pickFileAsync({
              multipleFiles: false,
              mimeTypes: ['*/*'],
            })
          );
          if (!pickResult.canceled && pickResult.result) {
            const pickedFile = Array.isArray(pickResult.result) ? pickResult.result[0] : pickResult.result;
            if (!pickedFile) return;

            let rawName = pickedFile.name || '';
            const detectedMime = (pickedFile as any).type || (pickedFile as any).mimeType || '';
            let ext = pickedFile.extension?.toLowerCase() || '';
            if (!ext && rawName.includes('.')) {
              ext = '.' + rawName.split('.').pop()!.toLowerCase();
            }

            let docMime = detectedMime || 'application/octet-stream';
            if (rawName.startsWith('image:') || detectedMime.startsWith('image/')) {
              if (!ext) ext = '.jpg';
              if (docMime === 'application/octet-stream') docMime = 'image/jpeg';
            } else if (rawName.startsWith('document:') || detectedMime === 'application/pdf') {
              if (!ext) ext = '.pdf';
              if (docMime === 'application/octet-stream') docMime = 'application/pdf';
            } else if (ext === '.pdf') {
              docMime = 'application/pdf';
            } else if (['.jpg', '.jpeg'].includes(ext)) {
              docMime = 'image/jpeg';
            } else if (ext === '.png') {
              docMime = 'image/png';
            } else if (ext === '.txt') {
              docMime = 'text/plain';
            } else if (ext === '.json') {
              docMime = 'application/json';
            }

            const isVideo = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'].includes(ext);
            if (isVideo) {
              showDialog({
                title: 'Notice',
                message: "Video isn't supported yet",
              });
              return;
            }

            let originalName = rawName;
            if (!originalName || originalName.startsWith('image:') || originalName.startsWith('document:')) {
              const prefix = docMime.startsWith('image/') ? 'IMG' : 'DOC';
              originalName = `${prefix}_${Date.now()}${ext.startsWith('.') ? ext : (ext ? '.' + ext : '')}`;
            } else if (ext && !originalName.toLowerCase().endsWith(ext)) {
              originalName = `${originalName}${ext.startsWith('.') ? ext : '.' + ext}`;
            }

            // Copy to local app storage immediately so localPath is permanent and readable
            let permanentLocalUri = pickedFile.uri;
            if (pickedFile.uri.startsWith('content://')) {
              const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
              const scope = accountScope.getActiveScope();
              const destDir = scope ? `${scope.mediaDirectory}${conversationId}/` : `${FileSystem.documentDirectory}media/${conversationId}/`;
              await FileSystem.makeDirectoryAsync(destDir, { intermediates: true }).catch(() => {});
              const finalPath = `${destDir}${Date.now()}_${safeName}`;
              await FileSystem.copyAsync({
                from: pickedFile.uri,
                to: finalPath,
              });
              permanentLocalUri = finalPath;
            }

            showToast('Encrypting & uploading document…');
            try {
              await mediaTransport.sendMedia({
                conversationId,
                recipientNumber: contactNumber,
                localUri: permanentLocalUri,
                mimeType: docMime,
                fileName: originalName,
              });
              showToast('Document sent');
            } catch (err: any) {
              console.warn('[Chat] Document send failed or cancelled:', err?.message || err);
            }
          }
        } catch (err: any) {
          showDialog({
            title: 'Document Selection Failed',
            message: err?.message || 'Failed to select document',
          });
        }
      }
    },
    [conversationId, contactNumber, showToast]
  );

  // Render individual item in FlatList
  const renderItem = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      const isSentByMe = item.senderNumber === 'me';
      const timeStr = formatMessageTime(item.createdAt);

      // In an inverted list (newest at index 0):
      // Chronologically older is at index + 1
      // Chronologically newer is at index - 1
      const olderMsg = messages[index + 1];
      const newerMsg = messages[index - 1];

      const isFirstOfDay =
        index === messages.length - 1 ||
        (olderMsg && getDayKey(item.createdAt) !== getDayKey(olderMsg.createdAt));

      const dateLabel = isFirstOfDay ? getDateSeparatorLabel(item.createdAt) : null;

      // Grouping: same sender and same day
      const isPreviousSameSender =
        !!olderMsg &&
        olderMsg.senderNumber === item.senderNumber &&
        getDayKey(olderMsg.createdAt) === getDayKey(item.createdAt);

      const isNextSameSender =
        !!newerMsg &&
        newerMsg.senderNumber === item.senderNumber &&
        getDayKey(newerMsg.createdAt) === getDayKey(item.createdAt);

      const isSelected = selectedMessage?.id === item.id;
      const isHighlighted = highlightedId === item.id;

      return (
        <MessageBubble
          item={item}
          attachment={attachmentsMap[item.id]}
          onDownloadMedia={handleDownloadMedia}
          onCancelUpload={handleCancelUpload}
          onCancelDownload={handleCancelDownload}
          onRetryUpload={handleRetryUpload}
          onOpenImage={handleOpenImage}
          onOpenDocument={handleOpenDocument}
          isSentByMe={isSentByMe}
          timeStr={timeStr}
          isFirstOfDay={isFirstOfDay}
          dateLabel={dateLabel}
          isPreviousSameSender={isPreviousSameSender}
          isNextSameSender={isNextSameSender}
          isSelected={isSelected}
          isHighlighted={isHighlighted}
          onLongPress={handleLongPressMessage}
          onRetry={handleRetry}
          onCallBack={() => item.body.toLowerCase().includes('video') ? handleVideoCall() : handleVoiceCall()}
          colors={colors}
          isDark={isDark}
          readReceiptsEnabled={readReceiptsEnabled}
        />
      );
    },
    [
      messages,
      attachmentsMap,
      handleDownloadMedia,
      handleCancelUpload,
      handleCancelDownload,
      handleRetryUpload,
      handleOpenImage,
      handleOpenDocument,
      selectedMessage,
      highlightedId,
      handleLongPressMessage,
      handleRetry,
      colors,
      isDark,
      readReceiptsEnabled,
      handleVoiceCall,
    ]
  );

  const hasTypedText = inputText.trim().length > 0;

  return (
    <Screen edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {/* ----------------------------------------------------------- */}
        {/* COMPACT CHAT HEADER                                         */}
        {/* ----------------------------------------------------------- */}
        <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.bg }]}>
          {/* Left: Back button & Tappable Profile Trigger */}
          <View style={styles.headerLeft}>
            <TouchableOpacity
              onPress={handleBack}
              style={[styles.backBtn, { backgroundColor: colors.subtle }]}
              activeOpacity={0.7}
              aria-label="Back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleOpenProfile}
              activeOpacity={0.75}
              style={styles.profileTrigger}
            >
              <View style={styles.avatarWrap}>
                <Avatar
                  name={displayName}
                  imageUri={contact?.avatarUri}
                  avatarKind={contact?.avatarKind || serverProfile?.avatar?.kind}
                  avatarValue={contact?.avatarValue || serverProfile?.avatar?.value}
                  size={36}
                />
                {presence.online && !presence.isTyping ? (
                  <View
                    style={[
                      styles.onlineDot,
                      {
                        backgroundColor: '#10B981',
                        borderColor: colors.bg,
                      },
                    ]}
                  />
                ) : null}
              </View>

              <View style={styles.nameColumn}>
                <Text style={[styles.headerName, { color: colors.text }]} numberOfLines={1}>
                  {displayName}
                </Text>
                {headerStatus ? (
                  <Text
                    style={[
                      styles.statusLine,
                      { color: presence.isTyping ? colors.accent : colors.secondary },
                    ]}
                    numberOfLines={1}
                  >
                    {headerStatus}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          </View>

          {/* Right: Voice Call, Video Call, Overflow Menu */}
          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={handleVoiceCall}
              style={styles.headerIconBtn}
              activeOpacity={0.7}
              aria-label="Voice Call"
            >
              <Ionicons name="call-outline" size={18} color={colors.secondary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleVideoCall}
              style={styles.headerIconBtn}
              activeOpacity={0.7}
              aria-label="Video Call"
            >
              <Ionicons name="videocam-outline" size={19} color={colors.secondary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setIsOverflowVisible((prev) => !prev)}
              style={styles.headerIconBtn}
              activeOpacity={0.7}
              aria-label="Chat Options"
            >
              <Ionicons name="ellipsis-vertical" size={18} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* MAIN CONVERSATION MESSAGES AREA (INVERTED FLATLIST)         */}
        {/* ----------------------------------------------------------- */}
        {isLoading ? (
          <View style={styles.stateCenter}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : hasError ? (
          <View style={styles.stateCenter}>
            <Ionicons name="alert-circle-outline" size={32} color={colors.error} style={{ marginBottom: 8 }} />
            <Text style={[styles.stateTitle, { color: colors.text }]}>Could not load messages</Text>
            <TouchableOpacity
              onPress={() => loadInitialMessages(true)}
              style={[styles.retryBtn, { backgroundColor: colors.accent }]}
              activeOpacity={0.8}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.emptyContainer}>
            {/* Privacy Shield Pill */}
            <View
              style={[
                styles.privacyBadge,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="lock-closed" size={13} color={colors.accent} style={{ marginRight: 6 }} />
              <Text style={[styles.privacyBadgeText, { color: colors.secondary }]}>
                Your conversations stay on your devices.
              </Text>
            </View>

            <View style={styles.emptyIllustrationWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: colors.subtle }]}>
                <Ionicons name="chatbubbles-outline" size={36} color={colors.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No messages yet</Text>
              <Text style={[styles.emptySubtitle, { color: colors.secondary }]}>
                Send a message to start this conversation with {displayName}.
              </Text>
            </View>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            extraData={attachmentsMap}
            inverted
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            removeClippedSubviews={Platform.OS === 'android'}
            initialNumToRender={15}
            maxToRenderPerBatch={10}
            windowSize={7}
            updateCellsBatchingPeriod={40}
            contentContainerStyle={[
              styles.messagesListContent,
              { paddingHorizontal: spacing.lg },
            ]}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.3}
            ListFooterComponent={
              isLoadingMore ? (
                <View style={styles.loadingMoreWrap}>
                  <ActivityIndicator size="small" color={colors.accent} />
                </View>
              ) : (
                /* Privacy Badge at the very top of conversation */
                <View style={styles.privacyBadgeTopWrap}>
                  <View
                    style={[
                      styles.privacyBadge,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Ionicons name="lock-closed" size={13} color={colors.accent} style={{ marginRight: 6 }} />
                    <Text style={[styles.privacyBadgeText, { color: colors.secondary }]}>
                      Your conversations stay on your devices.
                    </Text>
                  </View>
                </View>
              )
            }
          />
        )}

        {/* ----------------------------------------------------------- */}
        {/* MESSAGE COMPOSER INPUT BAR (OR BLOCKED CONTACT BANNER)      */}
        {/* ----------------------------------------------------------- */}
        {isContactBlocked ? (
          <View
            style={[
              styles.blockedContainer,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                paddingBottom: isKeyboardVisible ? 12 : Math.max(12, insets.bottom),
              },
            ]}
          >
            <View style={styles.blockedContent}>
              <Ionicons name="ban-outline" size={20} color="#F43F5E" style={{ marginRight: 10 }} />
              <Text
                style={[
                  styles.blockedBannerText,
                  { color: colors.secondary },
                ]}
              >
                You blocked this contact. Unblock to send messages.
              </Text>
            </View>
            <TouchableOpacity
              style={[
                styles.unblockButton,
                { backgroundColor: colors.accent },
              ]}
              onPress={handleToggleBlock}
              activeOpacity={0.8}
            >
              <Text style={styles.unblockButtonText}>Unblock</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View
            style={[
              styles.composerContainer,
              {
                backgroundColor: colors.bg,
                borderTopColor: colors.border,
                paddingBottom: isKeyboardVisible ? 8 : Math.max(8, insets.bottom),
              },
            ]}
          >
            {recorderState !== 'idle' ? (
              <View
                style={[
                  styles.recordingModeBar,
                  {
                    backgroundColor: isDark ? '#1A1B20' : '#FFFFFF',
                    borderColor: isDark ? '#292A30' : '#E8E6E0',
                  },
                ]}
              >
                {/* Left: Red/Amber Dot & Timer */}
                <View style={styles.recTimerWrap}>
                  <View
                    style={[
                      styles.recRedDot,
                      recorderState === 'paused' && { backgroundColor: '#F59E0B' },
                    ]}
                  />
                  <Text
                    style={[
                      styles.recTimerText,
                      { color: isNearCap ? '#EF4444' : isDark ? '#F5F5F5' : '#202124' },
                    ]}
                  >
                    {isNearCap
                      ? `0:${remainingCapSec.toString().padStart(2, '0')}`
                      : formatAudioDuration(recordingDurationMs)}
                  </Text>
                </View>

                {/* Center: Live Soundwave / Metering Bars */}
                <View style={styles.recWaveformWrap}>
                  {Array.from({ length: 12 }).map((_, i) => {
                    const factor = ((i * 37) % 10) / 10;
                    const h = recorderState === 'paused'
                      ? 4
                      : Math.max(4, Math.min(24, Math.round((recordingMetering / 255) * 24 * (0.5 + factor * 0.5))));
                    return (
                      <View
                        key={i}
                        style={[
                          styles.recWaveformBar,
                          {
                            height: h,
                            backgroundColor: colors.accent,
                          },
                        ]}
                      />
                    );
                  })}
                </View>

                {/* Right: Delete (Trash), Pause/Resume, and Send Controls */}
                <View style={styles.recLockedControls}>
                  <TouchableOpacity
                    onPress={handleDiscardRecording}
                    style={styles.recIconBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    aria-label="Discard recording"
                  >
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleTogglePauseRecording}
                    style={styles.recIconBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    aria-label={recorderState === 'paused' ? 'Resume recording' : 'Pause recording'}
                  >
                    <Ionicons
                      name={recorderState === 'paused' ? 'mic-outline' : 'pause-circle-outline'}
                      size={22}
                      color={colors.secondary}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleFinalizeAndSendVoice}
                    style={[styles.recSendBtn, { backgroundColor: colors.accent }]}
                    activeOpacity={0.8}
                    aria-label="Send voice message"
                  >
                    <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.composerRow}>
                {/* Attachment Button (Paperclip) */}
                <TouchableOpacity
                  onPress={() => setIsAttachmentSheetVisible(true)}
                  style={styles.composerIconBtn}
                  activeOpacity={0.7}
                  aria-label="Attachments"
                >
                  <Ionicons name="attach" size={22} color={colors.secondary} />
                </TouchableOpacity>

                {/* Rounded Multiline Text Input */}
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isInputFocused ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <TextInput
                    ref={inputRef}
                    style={[
                      styles.textInput,
                      {
                        color: colors.text,
                        height: Math.max(38, Math.min(110, inputHeight)),
                      },
                    ]}
                    placeholder="Message..."
                    placeholderTextColor={colors.secondary}
                    value={inputText}
                    onChangeText={(text) => {
                      hapticFeedback.typing();
                      setInputText(text);
                      if (text.trim().length > 0) {
                        presenceService.handleUserKeystroke(contactNumber);
                      } else {
                        presenceService.sendTypingStop(contactNumber);
                      }
                    }}
                    onContentSizeChange={(e) => {
                      setInputHeight(e.nativeEvent.contentSize.height);
                    }}
                    multiline
                    blurOnSubmit={false}
                    onFocus={() => setIsInputFocused(true)}
                    onBlur={() => {
                      setIsInputFocused(false);
                      presenceService.sendTypingStop(contactNumber);
                    }}
                    returnKeyType="default"
                  />
                </View>

                {/* Dynamic Action Button: Voice Message (mic) when empty, Send when typed */}
                {hasTypedText ? (
                  <TouchableOpacity
                    onPress={handleSend}
                    style={[styles.composerActionBtn, { backgroundColor: colors.accent, borderWidth: 0 }]}
                    activeOpacity={0.8}
                    aria-label="Send message"
                  >
                    <Ionicons name="arrow-up" size={19} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={handleStartVoiceRecording}
                    style={[
                      styles.composerActionBtn,
                      { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
                    ]}
                    activeOpacity={0.7}
                    aria-label="Voice message"
                  >
                    <Ionicons name="mic" size={20} color={colors.accent} />
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}

        {/* ----------------------------------------------------------- */}
        {/* MESSAGE ACTIONS BOTTOM SHEET (LONG-PRESS)                   */}
        {/* ----------------------------------------------------------- */}
        {isActionsSheetVisible && selectedMessage ? (
          <Modal
            transparent
            animationType="fade"
            visible={isActionsSheetVisible}
            onRequestClose={closeActionsSheet}
          >
            <TouchableOpacity
              style={styles.modalBackdrop}
              activeOpacity={1}
              onPress={closeActionsSheet}
            >
              <View
                style={[
                  styles.bottomSheetCard,
                  {
                    backgroundColor: colors.surface,
                    borderTopColor: colors.border,
                  },
                ]}
              >
                {/* Drag Handle Pill */}
                <View style={styles.sheetHandleWrap}>
                  <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
                </View>

                {/* Header & Message Snippet */}
                <View style={styles.sheetHeader}>
                  <Text style={[styles.sheetTitle, { color: colors.secondary }]}>MESSAGE OPTIONS</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                    {attachmentsMap[selectedMessage.id]?.kind === 'image' ? (
                      <>
                        <Ionicons name="image-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                        <Text style={[styles.sheetSnippet, { color: colors.text }]}>Photo</Text>
                      </>
                    ) : attachmentsMap[selectedMessage.id]?.kind === 'document' ? (
                      <>
                        <Ionicons name="document-text-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                        <Text style={[styles.sheetSnippet, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                          {attachmentsMap[selectedMessage.id]?.fileName || 'Document'}
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.sheetSnippet, { color: colors.text }]} numberOfLines={2}>
                        &ldquo;{selectedMessage.body}&rdquo;
                      </Text>
                    )}
                  </View>
                </View>

                {/* Action Items List */}
                <View style={styles.sheetActionsList}>
                  {/* Copy Text */}
                  {selectedMessage.body && !attachmentsMap[selectedMessage.id] ? (
                    <TouchableOpacity
                      onPress={handleCopyMessage}
                      style={styles.sheetActionItem}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.actionIconBox, { backgroundColor: colors.subtle }]}>
                        <Ionicons name="copy-outline" size={18} color={colors.text} />
                      </View>
                      <Text style={[styles.actionLabel, { color: colors.text }]}>Copy Text</Text>
                    </TouchableOpacity>
                  ) : null}

                  {/* Save to Device (for downloaded attachments) */}
                  {attachmentsMap[selectedMessage.id]?.localPath ? (
                    <TouchableOpacity
                      onPress={handleSaveMessageToDevice}
                      style={styles.sheetActionItem}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.actionIconBox, { backgroundColor: 'rgba(229, 139, 109, 0.15)' }]}>
                        <Ionicons name="download-outline" size={18} color={colors.accent} />
                      </View>
                      <Text style={[styles.actionLabel, { color: colors.text }]}>
                        {attachmentsMap[selectedMessage.id]?.kind === 'image' ? 'Save to Gallery' : 'Save to Downloads'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {/* Forward */}
                  <TouchableOpacity
                    onPress={handleForwardMessage}
                    style={styles.sheetActionItem}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.actionIconBox, { backgroundColor: colors.subtle }]}>
                      <Ionicons name="arrow-redo-outline" size={18} color={colors.text} />
                    </View>
                    <Text style={[styles.actionLabel, { color: colors.text }]}>Forward</Text>
                  </TouchableOpacity>

                  {/* Message Info (Only for messages sent by me) */}
                  {selectedMessage.senderNumber === 'me' ? (
                    <TouchableOpacity
                      onPress={handleMessageInfo}
                      style={styles.sheetActionItem}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.actionIconBox, { backgroundColor: colors.subtle }]}>
                        <Ionicons name="information-circle-outline" size={18} color={colors.text} />
                      </View>
                      <Text style={[styles.actionLabel, { color: colors.text }]}>Message Info</Text>
                    </TouchableOpacity>
                  ) : null}

                  {/* Delete (Destructive) */}
                  <TouchableOpacity
                    onPress={handleDeleteMessage}
                    style={[styles.sheetActionItem, { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 4, paddingTop: 12 }]}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.actionIconBox, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}>
                      <Ionicons name="trash-outline" size={18} color="#EF4444" />
                    </View>
                    <Text style={[styles.actionLabel, { color: '#EF4444', fontWeight: '600' }]}>Delete Message</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          </Modal>
        ) : null}

        {/* ----------------------------------------------------------- */}
        {/* ATTACHMENT BOTTOM SHEET (PAPERCLIP)                         */}
        {/* ----------------------------------------------------------- */}
        {isAttachmentSheetVisible ? (
          <Modal
            transparent
            animationType="fade"
            visible={isAttachmentSheetVisible}
            onRequestClose={() => setIsAttachmentSheetVisible(false)}
          >
            <TouchableOpacity
              style={styles.modalBackdrop}
              activeOpacity={1}
              onPress={() => setIsAttachmentSheetVisible(false)}
            >
              <View
                style={[
                  styles.bottomSheetCard,
                  {
                    backgroundColor: colors.surface,
                    borderTopColor: colors.border,
                  },
                ]}
              >
                {/* Drag Handle Pill */}
                <View style={styles.sheetHandleWrap}>
                  <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
                </View>

                {/* Title & Close */}
                <View style={styles.attachmentSheetHeader}>
                  <Text style={[styles.sheetTitle, { color: colors.secondary }]}>SHARE CONTENT</Text>
                  <TouchableOpacity
                    onPress={() => setIsAttachmentSheetVisible(false)}
                    style={{ padding: 4 }}
                  >
                    <Text style={[styles.sheetCloseText, { color: colors.secondary }]}>Close</Text>
                  </TouchableOpacity>
                </View>

                {/* 4 Grid Options Matching Stitch Screen 10 */}
                <View style={styles.attachmentGrid}>
                  {/* Photos */}
                  <TouchableOpacity
                    onPress={() => handleAttachmentOption('photos')}
                    style={styles.attachmentGridItem}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.attachmentIconCircle,
                        {
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Ionicons name="images" size={24} color={colors.accent} />
                    </View>
                    <Text style={[styles.attachmentItemLabel, { color: colors.text }]}>Photos</Text>
                  </TouchableOpacity>

                  {/* Camera */}
                  <TouchableOpacity
                    onPress={() => handleAttachmentOption('camera')}
                    style={styles.attachmentGridItem}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.attachmentIconCircle,
                        {
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Ionicons name="camera" size={24} color={colors.accent} />
                    </View>
                    <Text style={[styles.attachmentItemLabel, { color: colors.text }]}>Camera</Text>
                  </TouchableOpacity>

                  {/* Document */}
                  <TouchableOpacity
                    onPress={() => handleAttachmentOption('document')}
                    style={styles.attachmentGridItem}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.attachmentIconCircle,
                        {
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Ionicons name="document-text" size={24} color={colors.accent} />
                    </View>
                    <Text style={[styles.attachmentItemLabel, { color: colors.text }]}>Document</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          </Modal>
        ) : null}

        {/* ----------------------------------------------------------- */}
        {/* OVERFLOW MENU POPOVER                                       */}
        {/* ----------------------------------------------------------- */}
        {isOverflowVisible ? (
          <TouchableOpacity
            style={styles.overflowBackdrop}
            activeOpacity={1}
            onPress={() => setIsOverflowVisible(false)}
          >
            <View
              style={[
                styles.overflowBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <TouchableOpacity
                onPress={() => {
                  setIsOverflowVisible(false);
                  handleOpenProfile();
                }}
                style={styles.overflowItem}
                activeOpacity={0.7}
              >
                <Ionicons name="person-outline" size={16} color={colors.text} style={{ marginRight: 10 }} />
                <Text style={[styles.overflowItemText, { color: colors.text }]}>View Contact</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setIsOverflowVisible(false);
                  router.push({
                    pathname: '/chats/[number]/search',
                    params: { number: contactNumber },
                  });
                }}
                style={styles.overflowItem}
                activeOpacity={0.7}
              >
                <Ionicons name="search-outline" size={16} color={colors.text} style={{ marginRight: 10 }} />
                <Text style={[styles.overflowItemText, { color: colors.text }]}>Search in Chat</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setIsOverflowVisible(false);
                  router.push(`/chats/shared-media?number=${encodeURIComponent(contactNumber)}`);
                }}
                style={styles.overflowItem}
                activeOpacity={0.7}
              >
                <Ionicons name="images-outline" size={16} color={colors.text} style={{ marginRight: 10 }} />
                <Text style={[styles.overflowItemText, { color: colors.text }]}>Shared Media</Text>
              </TouchableOpacity>

              <View style={[styles.overflowDivider, { backgroundColor: colors.border }]} />

              <TouchableOpacity
                onPress={handleToggleBlock}
                style={styles.overflowItem}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={isContactBlocked ? 'shield-checkmark-outline' : 'ban-outline'}
                  size={16}
                  color={isContactBlocked ? colors.accent : '#F43F5E'}
                  style={{ marginRight: 10 }}
                />
                <Text
                  style={[
                    styles.overflowItemText,
                    { color: isContactBlocked ? colors.accent : '#F43F5E' },
                  ]}
                >
                  {isContactBlocked ? 'Unblock Contact' : 'Block Contact'}
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        ) : null}

        {/* ----------------------------------------------------------- */}
        {/* TOAST OVERLAY                                               */}
        {/* ----------------------------------------------------------- */}
        {toastMessage ? (
          <View style={styles.toastWrap} pointerEvents="none">
            <View
              style={[
                styles.toastBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.toastText, { color: colors.text }]}>{toastMessage}</Text>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 56,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  backBtn: {
    minWidth: 44,
    minHeight: 44,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  profileTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatarWrap: {
    position: 'relative',
    marginRight: 10,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: -0.3,
  },
  onlineDot: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  nameColumn: {
    flex: 1,
  },
  headerName: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  statusLine: {
    fontSize: 11,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconBtn: {
    minWidth: 44,
    minHeight: 44,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  stateCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 12,
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  messagesListContent: {
    paddingTop: 12,
    paddingBottom: 8,
  },
  messageRowContainer: {
    // Dynamically governed by grouping
  },
  dateSeparatorWrap: {
    alignItems: 'center',
    marginVertical: 14,
  },
  dateSeparatorPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  dateSeparatorText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  bubbleWrapper: {
    maxWidth: '78%', // Matches Stitch Screen 10 max-w-[78%]
  },
  bubbleWrapperSent: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  bubbleWrapperReceived: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  callBubbleCard: {
    minWidth: 220,
    maxWidth: 290,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'column',
    gap: 8,
  },
  callBubbleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  callBubbleIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBubbleInfo: {
    flex: 1,
  },
  callBubbleTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  callBubbleSub: {
    fontSize: 11,
  },
  callBubbleBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 2,
    alignSelf: 'flex-start',
  },
  callBubbleBackText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bubbleBase: {
    minWidth: 78,
    paddingHorizontal: 12,
    paddingTop: 7,
    paddingBottom: 6,
  },
  bubbleSent: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  bubbleReceived: {
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  bubbleSelectedShadow: {
    shadowColor: '#E58B6D',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  bubbleContent: {
    flexDirection: 'column',
  },
  mediaContainer: {
    marginBottom: 6,
    borderRadius: 10,
    overflow: 'hidden',
  },
  imageCard: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  mediaImage: {
    width: 220,
    maxHeight: 260,
    borderRadius: 10,
  },
  thumbnailWrap: {
    width: 220,
    height: 160,
    borderRadius: 10,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  mediaOverlay: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  senderUploadingWrap: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBubbleBtn: {
    marginLeft: 6,
  },
  skeletonMediaWrap: {
    width: 220,
    height: 100,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  skeletonMediaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  downloadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  downloadPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    minWidth: 200,
    maxWidth: 260,
  },
  docIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  docNameText: {
    fontSize: 13,
    fontWeight: '600',
  },
  docMetaText: {
    fontSize: 11,
    marginTop: 2,
  },
  docDownloadBtn: {
    padding: 4,
  },
  previewCardWrap: {
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 6,
    maxWidth: 280,
  },
  previewImage: {
    width: '100%',
    height: 120,
    backgroundColor: 'rgba(0,0,0,0.1)',
  },
  previewMeta: {
    padding: 8,
  },
  previewDomainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  previewDomainText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  previewTitleText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
    marginBottom: 2,
  },
  previewDescText: {
    fontSize: 11,
    lineHeight: 15,
  },
  forwardedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  forwardedText: {
    fontSize: 10.5,
    fontStyle: 'italic',
    marginLeft: 3,
  },
  bubbleBodyText: {
    fontSize: 14.5,
    lineHeight: 20,
    flexWrap: 'wrap',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    marginTop: 2,
    marginLeft: 10,
  },
  metaTimeInside: {
    fontSize: 10,
    fontWeight: '500',
  },
  tickInsideBubble: {
    marginLeft: 3,
    justifyContent: 'center',
  },
  retryPromptWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    paddingHorizontal: 2,
  },
  retryPromptText: {
    fontSize: 11,
    color: '#EF4444',
    fontWeight: '600',
  },
  privacyBadgeTopWrap: {
    alignItems: 'center',
    marginVertical: 16,
  },
  privacyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  privacyBadgeText: {
    fontSize: 11.5,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyIllustrationWrap: {
    alignItems: 'center',
    marginTop: 40,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 280,
  },
  loadingMoreWrap: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  voiceTypingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    marginRight: 8,
  },
  voiceTypingText: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  voiceStopBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  voiceStopText: {
    fontSize: 12,
    fontWeight: '500',
  },
  blockedContainer: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  blockedContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 12,
  },
  blockedBannerText: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
    fontWeight: '500',
  },
  unblockButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unblockButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  composerContainer: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  recordingModeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    minHeight: 46,
  },
  recTimerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 50,
  },
  recRedDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#EF4444',
    marginRight: 6,
  },
  recTimerText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  recWaveformWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 26,
    marginHorizontal: 8,
  },
  recWaveformBar: {
    width: 2.4,
    borderRadius: 1.5,
    marginHorizontal: 1.5,
  },
  recLockedControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recIconBtn: {
    padding: 6,
    marginRight: 4,
  },
  recSendBtn: {
    minWidth: 44,
    minHeight: 44,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recHoldHintWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recSlideHint: {
    fontSize: 12,
    fontWeight: '500',
  },
  composerIconBtn: {
    minWidth: 44,
    minHeight: 44,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  inputWrapper: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    marginHorizontal: 6,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 6 : 2,
    justifyContent: 'center',
    minHeight: 40,
  },
  textInput: {
    fontSize: 14,
    lineHeight: 20,
    paddingTop: Platform.OS === 'ios' ? 4 : 2,
    paddingBottom: Platform.OS === 'ios' ? 4 : 2,
  },
  composerActionBtn: {
    minWidth: 44,
    minHeight: 44,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  bottomSheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 12,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingVertical: 6,
    marginBottom: 6,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  sheetHeader: {
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sheetTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  sheetSnippet: {
    fontSize: 13.5,
    fontStyle: 'italic',
    lineHeight: 18,
    opacity: 0.9,
  },
  sheetActionsList: {
    gap: 2,
  },
  sheetActionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  actionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  actionLabel: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  attachmentSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sheetCloseText: {
    fontSize: 13,
    fontWeight: '600',
  },
  attachmentGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  attachmentGridItem: {
    alignItems: 'center',
    flex: 1,
  },
  attachmentIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  attachmentItemLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  overflowBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
  },
  overflowBox: {
    position: 'absolute',
    top: 56,
    right: 12,
    width: 210,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  overflowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  overflowItemText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  overflowDivider: {
    height: 1,
    marginVertical: 4,
  },
  toastWrap: {
    position: 'absolute',
    bottom: 80,
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 200,
  },
  toastBox: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
  },
  toastText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
});
