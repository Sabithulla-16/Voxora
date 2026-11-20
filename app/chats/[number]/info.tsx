import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../src/theme';
import { messagesRepository } from '../../../src/database/repositories/messagesRepository';
import { contactsRepository } from '../../../src/database/repositories/contactsRepository';
import { Message } from '../../../src/types/message';
import { Contact } from '../../../src/types';

function formatTimestamp(isoString?: string | null): string {
  if (!isoString) return 'Not yet';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Not recorded';

    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const today = new Date();
    const isToday =
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear();

    if (isToday) {
      return `Today at ${time}`;
    }

    const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `${dateStr} at ${time}`;
  } catch {
    return 'Not recorded';
  }
}

export default function MessageInfoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, spacing, radii, isDark } = useTheme();
  const { number, messageId } = useLocalSearchParams<{ number: string; messageId: string }>();

  const [message, setMessage] = useState<Message | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load message and contact
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      if (!messageId) {
        setIsLoading(false);
        return;
      }
      try {
        const msg = await messagesRepository.getMessageById(messageId);
        if (isMounted) {
          setMessage(msg);
        }
        if (number) {
          const c = await contactsRepository.getContact(number);
          if (isMounted) {
            setContact(c);
          }
        }
      } catch {
        // Fallback
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [messageId, number]);

  const displayName = useMemo(() => {
    if (contact?.name) return contact.name;
    const cleanDigits = (number || '').replace(/\D/g, '');
    if (cleanDigits.length === 10) {
      return `+91 ${cleanDigits.slice(0, 4)} ${cleanDigits.slice(4, 7)} ${cleanDigits.slice(7)}`;
    }
    return number || 'Conversation';
  }, [contact, number]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(`/(tabs)/chats/${number}`);
    }
  }, [router, number]);

  const sentTimestamp = useMemo(() => {
    if (!message) return '—';
    if (message.status === 'failed') return 'Failed to send';
    if (message.sentAt) return formatTimestamp(message.sentAt);
    if (message.status === 'pending') return 'Not yet';
    // If message is sent/delivered/read but has no recorded sentAt (created before migration 2)
    return formatTimestamp(message.createdAt);
  }, [message]);

  const deliveredTimestamp = useMemo(() => {
    if (!message) return '—';
    if (message.deliveredAt) return formatTimestamp(message.deliveredAt);
    if (message.status === 'delivered' || message.status === 'read') {
      return 'Not recorded';
    }
    return 'Not yet';
  }, [message]);

  const readTimestamp = useMemo(() => {
    if (!message) return '—';
    // TODO: When user or recipient read-receipts privacy toggle is added,
    // check if read receipts are disabled and return "Read receipts disabled".
    const readReceiptsDisabled = false;
    if (readReceiptsDisabled) {
      return 'Read receipts disabled';
    }

    if (message.readAt) return formatTimestamp(message.readAt);
    if (message.status === 'read') {
      return 'Not recorded';
    }
    return 'Not yet';
  }, [message]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Message Info</Text>
          <Text style={[styles.headerSubtitle, { color: colors.secondary }]}>
            To {displayName}
          </Text>
        </View>
        <View style={styles.headerRightSpacer} />
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : !message ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={36} color={colors.secondary} />
          <Text style={[styles.errorTitle, { color: colors.text }]}>Message not found</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Message Bubble Preview Section */}
          <View style={styles.previewContainer}>
            <View
              style={[
                styles.bubblePreview,
                {
                  backgroundColor: colors.accent,
                  borderRadius: radii.lg,
                  borderBottomRightRadius: radii.xs,
                },
              ]}
            >
              {message.isForwarded ? (
                <View style={styles.forwardedRow}>
                  <Ionicons name="arrow-redo" size={11} color="rgba(255, 255, 255, 0.78)" />
                  <Text style={styles.forwardedText}>Forwarded</Text>
                </View>
              ) : null}
              <Text style={styles.bubbleBodyText}>{message.body}</Text>
              <Text style={styles.bubbleTimeText}>
                {new Date(message.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>
          </View>

          {/* Delivery Lifecycle Timeline Card */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.lg,
              },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.secondary }]}>DELIVERY STATUS</Text>

            {/* Stage: Read */}
            <View style={styles.stageRow}>
              <View
                style={[
                  styles.stageIconWrap,
                  {
                    backgroundColor:
                      message.status === 'read' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(146, 147, 155, 0.12)',
                  },
                ]}
              >
                <Ionicons
                  name="checkmark-done"
                  size={18}
                  color={message.status === 'read' ? '#38BDF8' : colors.secondary}
                />
              </View>
              <View style={styles.stageContent}>
                <Text style={[styles.stageName, { color: colors.text }]}>Read</Text>
                <Text
                  style={[
                    styles.stageTime,
                    {
                      color:
                        message.status === 'read'
                          ? colors.text
                          : colors.secondary,
                    },
                  ]}
                >
                  {readTimestamp}
                </Text>
              </View>
            </View>

            <View style={[styles.stageDivider, { backgroundColor: colors.border }]} />

            {/* Stage: Delivered */}
            <View style={styles.stageRow}>
              <View
                style={[
                  styles.stageIconWrap,
                  {
                    backgroundColor:
                      message.status === 'delivered' || message.status === 'read'
                        ? 'rgba(229, 139, 109, 0.15)'
                        : 'rgba(146, 147, 155, 0.12)',
                  },
                ]}
              >
                <Ionicons
                  name="checkmark-done-outline"
                  size={18}
                  color={
                    message.status === 'delivered' || message.status === 'read'
                      ? colors.accent
                      : colors.secondary
                  }
                />
              </View>
              <View style={styles.stageContent}>
                <Text style={[styles.stageName, { color: colors.text }]}>Delivered</Text>
                <Text style={[styles.stageTime, { color: colors.secondary }]}>
                  {deliveredTimestamp}
                </Text>
              </View>
            </View>

            <View style={[styles.stageDivider, { backgroundColor: colors.border }]} />

            {/* Stage: Sent */}
            <View style={styles.stageRow}>
              <View
                style={[
                  styles.stageIconWrap,
                  {
                    backgroundColor:
                      message.status === 'failed'
                        ? 'rgba(239, 68, 68, 0.15)'
                        : message.status !== 'pending'
                        ? 'rgba(229, 139, 109, 0.15)'
                        : 'rgba(146, 147, 155, 0.12)',
                  },
                ]}
              >
                <Ionicons
                  name={
                    message.status === 'failed'
                      ? 'alert-circle'
                      : message.status === 'pending'
                      ? 'time-outline'
                      : 'checkmark-outline'
                  }
                  size={18}
                  color={
                    message.status === 'failed'
                      ? '#EF4444'
                      : message.status !== 'pending'
                      ? colors.accent
                      : colors.secondary
                  }
                />
              </View>
              <View style={styles.stageContent}>
                <Text style={[styles.stageName, { color: colors.text }]}>Sent</Text>
                <Text
                  style={[
                    styles.stageTime,
                    { color: message.status === 'failed' ? '#EF4444' : colors.secondary },
                  ]}
                >
                  {sentTimestamp}
                </Text>
              </View>
            </View>
          </View>

          {/* Technical Message Details Card */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.lg,
                marginTop: 16,
              },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.secondary }]}>MESSAGE DETAILS</Text>

            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: colors.secondary }]}>Identifier</Text>
              <Text style={[styles.metaValueMono, { color: colors.text }]} numberOfLines={1}>
                {message.id}
              </Text>
            </View>

            <View style={[styles.stageDivider, { backgroundColor: colors.border }]} />

            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: colors.secondary }]}>Type</Text>
              <Text style={[styles.metaValue, { color: colors.text }]}>
                Text message ({message.body.length} chars)
              </Text>
            </View>

            <View style={[styles.stageDivider, { backgroundColor: colors.border }]} />

            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: colors.secondary }]}>Privacy</Text>
              <View style={styles.privacyPill}>
                <Ionicons name="lock-closed" size={11} color="#10B981" style={{ marginRight: 4 }} />
                <Text style={styles.privacyPillText}>Encrypted on device</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    marginLeft: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },
  headerRightSpacer: {
    width: 36,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 10,
  },
  content: {
    padding: 16,
  },
  previewContainer: {
    alignItems: 'flex-end',
    marginBottom: 20,
    marginTop: 4,
  },
  bubblePreview: {
    maxWidth: '82%',
    minWidth: 100,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  forwardedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  forwardedText: {
    fontSize: 10.5,
    fontStyle: 'italic',
    color: 'rgba(255, 255, 255, 0.85)',
    marginLeft: 3,
  },
  bubbleBodyText: {
    fontSize: 15,
    lineHeight: 21,
    color: '#FFFFFF',
  },
  bubbleTimeText: {
    fontSize: 10.5,
    color: 'rgba(255, 255, 255, 0.78)',
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  card: {
    borderWidth: 1,
    padding: 16,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  stageIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  stageContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stageName: {
    fontSize: 14,
    fontWeight: '600',
  },
  stageTime: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  stageDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  metaLabel: {
    fontSize: 13,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '500',
  },
  metaValueMono: {
    fontSize: 11.5,
    fontFamily: 'monospace',
    maxWidth: '65%',
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  privacyPillText: {
    fontSize: 11,
    color: '#10B981',
    fontWeight: '600',
  },
});
