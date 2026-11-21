import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { useTheme } from '../../src/theme';
import { showDialog, confirm } from '../../src/components/feedback';
import { conversationsRepository } from '../../src/database/repositories/conversationsRepository';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { messagesRepository, getConversationId } from '../../src/database/repositories/messagesRepository';
import { blockedRepository } from '../../src/database/repositories/blockedRepository';
import { attachmentsRepository } from '../../src/database/repositories/attachmentsRepository';
import { mediaTransport } from '../../src/services/media/mediaTransport';
import { wsTransport } from '../../src/services/messaging/wsTransport';
import { ConversationSummary } from '../../src/types/conversation';
import { Contact } from '../../src/types';
import { Message } from '../../src/types/message';

interface ForwardRecipientItem {
  id: string; // phone number or conv id
  name: string;
  phoneNumber: string;
  avatarInitials?: string;
  isOnline?: boolean;
  isRecentChat: boolean;
  isBlocked?: boolean;
}

const MAX_RECIPIENTS = 5;

export default function ForwardMessageScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, spacing, radii, isDark } = useTheme();
  const params = useLocalSearchParams<{
    messageIds?: string;
    attachmentId?: string;
    fromNumber?: string;
  }>();

  const messageIds = useMemo(() => {
    if (!params.messageIds) return [];
    return params.messageIds.split(',').filter(Boolean);
  }, [params.messageIds]);

  const [originalMessages, setOriginalMessages] = useState<Message[]>([]);
  const [recipients, setRecipients] = useState<ForwardRecipientItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isForwarding, setIsForwarding] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  }, []);

  // 1. Load original messages to forward
  useEffect(() => {
    async function loadOriginal() {
      const msgs: Message[] = [];
      if (params.attachmentId) {
        const att = await attachmentsRepository.getAttachmentById(params.attachmentId);
        if (att) {
          const found = await messagesRepository.getMessageById(att.messageId);
          if (found) {
            msgs.push(found);
          } else {
            msgs.push({
              id: att.messageId || att.id,
              conversationId: att.conversationId,
              senderNumber: 'me',
              type: 'media',
              body: att.fileName || '',
              createdAt: att.createdAt,
              status: 'sent',
            });
          }
        }
      }
      for (const id of messageIds) {
        const found = await messagesRepository.getMessageById(id);
        if (found) msgs.push(found);
      }
      setOriginalMessages(msgs);
    }
    loadOriginal();
  }, [messageIds, params.attachmentId]);

  // 2. Load recent chats and contacts, checking blocked status
  useEffect(() => {
    async function loadDirectory() {
      try {
        setIsLoading(true);
        const [recentConvs, allContacts, blockedList] = await Promise.all([
          conversationsRepository.getConversations(),
          contactsRepository.getContacts(),
          blockedRepository.getBlockedNumbers(),
        ]);

        const blockedSet = new Set(
          blockedList.map((num: string) => num.replace(/\D/g, '').slice(-10))
        );

        const items: ForwardRecipientItem[] = [];
        const seenNumbers = new Set<string>();

        // Recent Chats First
        for (const conv of recentConvs) {
          const rawNum = conv.phoneNumber || conv.name;
          const clean10 = rawNum.replace(/\D/g, '').slice(-10);
          if (clean10 && seenNumbers.has(clean10)) continue;
          if (clean10) seenNumbers.add(clean10);

          const isBlocked = clean10 ? blockedSet.has(clean10) : false;
          items.push({
            id: conv.phoneNumber || conv.id,
            name: conv.name,
            phoneNumber: conv.phoneNumber || '',
            avatarInitials: conv.avatarInitials,
            isOnline: conv.isOnline,
            isRecentChat: true,
            isBlocked,
          });
        }

        // Remaining Contacts
        for (const c of allContacts) {
          const clean10 = c.phoneNumber.replace(/\D/g, '').slice(-10);
          if (seenNumbers.has(clean10)) continue;
          seenNumbers.add(clean10);

          const isBlocked = blockedSet.has(clean10);
          items.push({
            id: c.phoneNumber,
            name: c.name,
            phoneNumber: c.phoneNumber,
            avatarInitials: c.avatarInitials,
            isOnline: c.isOnline,
            isRecentChat: false,
            isBlocked,
          });
        }

        setRecipients(items);
      } catch {
        // Fallback
      } finally {
        setIsLoading(false);
      }
    }
    loadDirectory();
  }, []);

  // Filter recipients based on search query
  const filteredRecipients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter((r) => {
      const nameMatch = r.name.toLowerCase().includes(q);
      const numMatch = r.phoneNumber.toLowerCase().includes(q);
      return nameMatch || numMatch;
    });
  }, [recipients, searchQuery]);

  const toggleSelectRecipient = useCallback(
    (item: ForwardRecipientItem) => {
      if (item.isBlocked) {
        showToast(`${item.name} is blocked`);
        return;
      }

      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) {
          next.delete(item.id);
        } else {
          if (next.size >= MAX_RECIPIENTS) {
            showDialog({
              title: 'Limit reached',
              message: `You can only forward to up to ${MAX_RECIPIENTS} chats at once.`,
            });
            return prev;
          }
          next.add(item.id);
        }
        return next;
      });
    },
    [showToast]
  );

  // Perform Forward Action
  const handleForward = useCallback(async () => {
    if (selectedIds.size === 0 || originalMessages.length === 0 || isForwarding) return;

    if (selectedIds.size > 1) {
      const ok = await confirm({
        title: 'Forward to Multiple Chats',
        message: `Forward selected message${originalMessages.length > 1 ? 's' : ''} to ${selectedIds.size} chats?`,
        confirmLabel: 'Forward',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
    }

    setIsForwarding(true);
    let forwardedCount = 0;
    let skippedMedia = 0;

    try {
      const selectedRecipients = recipients.filter((r) => selectedIds.has(r.id));

      for (const recipient of selectedRecipients) {
        const targetPhoneNumber = recipient.phoneNumber || recipient.id;
        const targetConvId = getConversationId(targetPhoneNumber);

        for (const orig of originalMessages) {
          // If media, check if local decrypted file is present
          const isMedia = orig.type === 'image' || orig.type === 'document' || orig.type === 'media' || orig.type === 'voice';
          if (isMedia) {
            let att = params.attachmentId
              ? await attachmentsRepository.getAttachmentById(params.attachmentId)
              : await attachmentsRepository.getAttachmentByMessageId(orig.id);
            if (!att) {
              att = await attachmentsRepository.getAttachmentByMessageId(orig.id);
            }
            if (att && (!att.localPath || att.status !== 'downloaded')) {
              const convAtts = await attachmentsRepository.getAttachmentsForConversation(orig.conversationId);
              const match = convAtts.find((a) => (a.messageId === orig.id || a.id === orig.id) && a.localPath);
              if (match) att = match;
            }
            if (!att || !att.localPath) {
              skippedMedia++;
              continue;
            }

            try {
              await mediaTransport.forwardMedia(targetConvId, targetPhoneNumber, att.id);
              forwardedCount++;
            } catch (fwdErr) {
              console.warn('[Forward] Media forward failed:', fwdErr);
              skippedMedia++;
            }
            continue;
          }

          // Otherwise forward text message
          try {
            const fwdMsg: Message = {
              id: Crypto.randomUUID(),
              conversationId: targetConvId,
              senderNumber: 'me',
              type: 'text',
              body: orig.body,
              createdAt: new Date().toISOString(),
              status: 'pending',
              isForwarded: true,
            };
            await wsTransport.sendMessage(fwdMsg);
            forwardedCount++;
          } catch {
            skippedMedia++;
          }
        }
      }

      if (skippedMedia > 0) {
        showToast('Original media no longer on device');
      }

      // Return to originating chat with confirmation
      setTimeout(() => {
        if (router.canGoBack()) {
          router.back();
        } else if (params.fromNumber) {
          router.replace(`/chats/${params.fromNumber}`);
        } else {
          router.replace('/(tabs)/chats');
        }
      }, 400);
    } catch {
      showToast('Could not complete forward');
      setIsForwarding(false);
    }
  }, [
    selectedIds,
    originalMessages,
    isForwarding,
    recipients,
    showToast,
    router,
    params.fromNumber,
  ]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/chats');
    }
  }, [router]);

  // Preview snippet text
  const previewSummary = useMemo(() => {
    if (originalMessages.length === 0) return 'No message selected';
    if (originalMessages.length === 1) {
      return originalMessages[0].body;
    }
    return `${originalMessages.length} messages selected`;
  }, [originalMessages]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={handleBack}
            style={styles.backButton}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <View style={styles.titleIconRow}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>Forward Message</Text>
              <Ionicons
                name="arrow-redo"
                size={14}
                color={colors.accent}
                style={{ marginLeft: 6 }}
              />
            </View>
            <Text style={[styles.headerSubtitle, { color: colors.secondary }]}>
              Choose recipients (max {MAX_RECIPIENTS})
            </Text>
          </View>
        </View>

        {selectedIds.size > 0 ? (
          <View
            style={[
              styles.selectedCountBadge,
              {
                backgroundColor: 'rgba(229, 139, 109, 0.15)',
                borderColor: colors.accent,
              },
            ]}
          >
            <Text style={[styles.selectedCountText, { color: colors.accent }]}>
              {selectedIds.size} selected
            </Text>
          </View>
        ) : null}
      </View>

      {/* Message Preview Card (Screen 30 design) */}
      <View style={styles.previewCardWrap}>
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.lg,
            },
          ]}
        >
          <View style={styles.previewCardHeader}>
            <View
              style={[
                styles.previewIconBox,
                { backgroundColor: 'rgba(229, 139, 109, 0.15)' },
              ]}
            >
              <Ionicons name="chatbubble-ellipses" size={17} color={colors.accent} />
            </View>
            <View style={styles.previewTextWrap}>
              <Text style={[styles.previewMetaTitle, { color: colors.secondary }]}>
                FORWARDING {originalMessages.length}{' '}
                {originalMessages.length === 1 ? 'MESSAGE' : 'MESSAGES'}
              </Text>
              <Text style={[styles.previewBody, { color: colors.text }]} numberOfLines={2}>
                "{previewSummary}"
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Search Input Box */}
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.md,
            },
          ]}
        >
          <Ionicons
            name="search-outline"
            size={18}
            color={colors.secondary}
            style={{ marginRight: 8 }}
          />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search name or Voxora number"
            placeholderTextColor={colors.secondary}
            style={[styles.searchInput, { color: colors.text }]}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={16} color={colors.secondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Directory Section Header */}
      <View style={styles.directoryHeader}>
        <Text style={[styles.directoryTitle, { color: colors.secondary }]}>
          RECIPIENTS DIRECTORY
        </Text>
        <Text style={[styles.directoryCount, { color: colors.secondary }]}>
          {filteredRecipients.length} available
        </Text>
      </View>

      {/* Recipients List */}
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : filteredRecipients.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="search-outline" size={32} color={colors.secondary} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No contacts found</Text>
          <Text style={[styles.emptySubtitle, { color: colors.secondary }]}>
            Try searching a different name or number
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredRecipients}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 90 },
          ]}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const isSelected = selectedIds.has(item.id);
            const initials =
              item.avatarInitials ||
              item.name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() ||
              'VU';

            return (
              <TouchableOpacity
                onPress={() => toggleSelectRecipient(item)}
                activeOpacity={item.isBlocked ? 1 : 0.7}
                style={[
                  styles.recipientRow,
                  {
                    backgroundColor: isSelected
                      ? 'rgba(229, 139, 109, 0.12)'
                      : colors.surface,
                    borderColor: isSelected ? colors.accent : colors.border,
                    borderRadius: radii.md,
                    opacity: item.isBlocked ? 0.45 : 1,
                  },
                ]}
              >
                {/* Avatar with Online or Blocked badge */}
                <View style={styles.avatarWrap}>
                  <View
                    style={[
                      styles.avatarBox,
                      {
                        backgroundColor: isDark ? '#27272A' : '#E4E4E7',
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.avatarText,
                        { color: isDark ? '#F4F4F5' : '#18181B' },
                      ]}
                    >
                      {initials}
                    </Text>
                  </View>
                  {item.isOnline && !item.isBlocked ? (
                    <View style={styles.onlineBadge} />
                  ) : null}
                </View>

                {/* Details */}
                <View style={styles.recipientInfo}>
                  <View style={styles.nameRow}>
                    <Text
                      style={[styles.recipientName, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    {item.isRecentChat ? (
                      <View
                        style={[
                          styles.recentPill,
                          { backgroundColor: 'rgba(229, 139, 109, 0.12)' },
                        ]}
                      >
                        <Text style={[styles.recentPillText, { color: colors.accent }]}>
                          Recent
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[styles.recipientNumber, { color: colors.secondary }]}
                    numberOfLines={1}
                  >
                    {item.isBlocked ? 'Blocked contact' : item.phoneNumber || 'Voxora user'}
                  </Text>
                </View>

                {/* Circular Selection Checkbox (Screen 30 design) */}
                <View style={styles.checkboxSlot}>
                  <View
                    style={[
                      styles.checkbox,
                      isSelected
                        ? {
                            backgroundColor: colors.accent,
                            borderColor: colors.accent,
                          }
                        : {
                            backgroundColor: 'transparent',
                            borderColor: isDark ? '#3F3F46' : '#D4D4D8',
                          },
                    ]}
                  >
                    {isSelected ? (
                      <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                    ) : null}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Floating Bottom Send / Action Bar */}
      <View
        style={[
          styles.bottomActionBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <TouchableOpacity
          onPress={handleForward}
          disabled={selectedIds.size === 0 || isForwarding}
          activeOpacity={0.8}
          style={[
            styles.forwardButton,
            {
              backgroundColor: colors.accent,
              opacity: selectedIds.size === 0 || isForwarding ? 0.45 : 1,
              borderRadius: radii.lg,
            },
          ]}
        >
          {isForwarding ? (
            <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
          ) : (
            <Ionicons name="send" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
          )}
          <Text style={styles.forwardButtonText}>
            {isForwarding
              ? 'Forwarding...'
              : selectedIds.size === 0
              ? 'Select recipients'
              : selectedIds.size === 1
              ? 'Forward to 1 chat'
              : `Forward to ${selectedIds.size} chats`}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Toast Overlay */}
      {toastMessage ? (
        <View style={styles.toastWrap} pointerEvents="none">
          <View
            style={[
              styles.toastBox,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.toastText, { color: colors.text }]}>{toastMessage}</Text>
          </View>
        </View>
      ) : null}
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    marginLeft: 8,
  },
  titleIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  selectedCountBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  selectedCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  previewCardWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  previewCard: {
    borderWidth: 1,
    padding: 12,
  },
  previewCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  previewIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  previewTextWrap: {
    flex: 1,
  },
  previewMetaTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  previewBody: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
    lineHeight: 18,
  },
  searchWrap: {
    paddingHorizontal: 16,
    marginTop: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    height: 42,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  directoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 8,
  },
  directoryTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  directoryCount: {
    fontSize: 11.5,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 2,
  },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderWidth: 1,
    marginBottom: 8,
  },
  avatarWrap: {
    position: 'relative',
    marginRight: 12,
  },
  avatarBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: '#101114',
  },
  recipientInfo: {
    flex: 1,
    marginRight: 10,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recipientName: {
    fontSize: 14,
    fontWeight: '600',
    maxWidth: '75%',
  },
  recentPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 8,
    marginLeft: 6,
  },
  recentPillText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  recipientNumber: {
    fontSize: 12,
    marginTop: 2,
  },
  checkboxSlot: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 12.5,
    marginTop: 3,
  },
  bottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: -3 },
    elevation: 8,
  },
  forwardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
  },
  forwardButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  toastWrap: {
    position: 'absolute',
    top: 60,
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastBox: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  toastText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
