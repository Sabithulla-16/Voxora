import React, { useState, useEffect, useCallback, useMemo, memo } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Animated,
  ListRenderItemInfo,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Line } from 'react-native-svg';
import { Screen, AppText, Avatar } from '../../../src/components';
import { useTheme } from '../../../src/theme';
import { conversationsRepository } from '../../../src/database/repositories/conversationsRepository';
import { ConversationSummary, MessageDeliveryStatus } from '../../../src/types';
import { SecureStorage } from '../../../src/services';
import { presenceService } from '../../../src/services/presence/presenceService';

// -------------------------------------------------------------
// Delivery Tick Component for Outgoing Messages
// -------------------------------------------------------------
const DeliveryTick = memo(({ status, accentColor, secondaryColor }: { status?: MessageDeliveryStatus; accentColor: string; secondaryColor: string }) => {
  if (!status) return null;

  switch (status) {
    case 'pending':
      return <Ionicons name="time-outline" size={13} color={secondaryColor} style={styles.tickIcon} />;
    case 'sent':
      return <Ionicons name="checkmark" size={14} color={secondaryColor} style={styles.tickIcon} />;
    case 'delivered':
      return <Ionicons name="checkmark-done" size={14} color={secondaryColor} style={styles.tickIcon} />;
    case 'read':
      return <Ionicons name="checkmark-done" size={14} color={accentColor} style={styles.tickIcon} />;
    default:
      return null;
  }
});

// -------------------------------------------------------------
// Individual Conversation Row Component (Memoized)
// -------------------------------------------------------------
interface ConversationRowProps {
  item: ConversationSummary;
  onPress: (item: ConversationSummary) => void;
  colors: ReturnType<typeof useTheme>['colors'];
  radii: ReturnType<typeof useTheme>['radii'];
  spacing: ReturnType<typeof useTheme>['spacing'];
}

const ConversationRow = memo(({ item, onPress, colors, radii, spacing }: ConversationRowProps) => {
  const [isTyping, setIsTyping] = useState(() =>
    item.phoneNumber ? presenceService.getPresence(item.phoneNumber).isTyping : false
  );

  useEffect(() => {
    if (!item.phoneNumber) return;
    const unsub = presenceService.onAnyTypingChange((number, typing) => {
      const clean1 = number.replace(/\D/g, '');
      const clean2 = item.phoneNumber!.replace(/\D/g, '');
      const n1 = clean1.length >= 10 ? clean1.slice(-10) : clean1;
      const n2 = clean2.length >= 10 ? clean2.slice(-10) : clean2;
      if (n1 && n2 && n1 === n2) {
        setIsTyping(typing);
      }
    });
    return () => unsub();
  }, [item.phoneNumber]);

  const handlePress = useCallback(() => {
    onPress(item);
  }, [onPress, item]);

  const hasUnread = item.unreadCount > 0;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={handlePress}
      style={[
        styles.rowContainer,
        {
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.md - 2,
        },
      ]}
    >
      {/* Avatar Container with Online Indicator */}
      <View style={styles.avatarWrapper}>
        <Avatar
          name={item.name}
          imageUri={item.avatarUri}
          size={48}
        />
        {item.isOnline ? (
          <View
            style={[
              styles.onlineBadge,
              {
                backgroundColor: '#10B981', // Emerald green
                borderColor: colors.bg,
              },
            ]}
          />
        ) : null}
      </View>

      {/* Middle Text Details */}
      <View style={styles.detailsCol}>
        {/* Top Details Row: Name + Badges + Time */}
        <View style={styles.topDetailsRow}>
          <View style={styles.nameBadgesGroup}>
            <AppText
              variant="body"
              weight="semibold"
              color="text"
              numberOfLines={1}
              style={styles.contactName}
            >
              {item.name}
            </AppText>
            {item.isMuted ? (
              <Ionicons
                name="volume-mute"
                size={13}
                color={colors.secondary}
                style={{ marginLeft: 4, opacity: 0.8 }}
              />
            ) : null}
            {item.isEncrypted ? (
              <Ionicons
                name="lock-closed"
                size={12}
                color={colors.accent}
                style={{ marginLeft: 4 }}
              />
            ) : null}
          </View>

          <AppText
            variant="caption"
            weight={hasUnread ? 'semibold' : 'regular'}
            color={hasUnread ? 'accent' : 'secondary'}
            style={{ marginLeft: spacing.xs }}
          >
            {item.lastMessageTime}
          </AppText>
        </View>

        {/* Bottom Details Row: Last message preview + Delivery tick + Unread badge */}
        <View style={styles.bottomDetailsRow}>
          <View style={styles.previewGroup}>
            {item.isOutgoing ? (
              <DeliveryTick
                status={item.deliveryStatus}
                accentColor={colors.accent}
                secondaryColor={colors.secondary}
              />
            ) : null}
            {isTyping ? (
              <AppText
                variant="subhead"
                color="accent"
                weight="medium"
                numberOfLines={1}
                style={{ flex: 1, fontStyle: 'italic' }}
              >
                typing…
              </AppText>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                {(item.lastMessage?.startsWith('📷') || item.lastMessage === 'Photo' || item.lastMessage?.toLowerCase().startsWith('photo')) ? (
                  <Ionicons name="image-outline" size={14} color={colors.accent} style={{ marginRight: 4 }} />
                ) : (item.lastMessage?.startsWith('📄') || item.lastMessage === 'Document' || item.lastMessage?.toLowerCase().startsWith('document:') || item.lastMessage?.toLowerCase().endsWith('.pdf') || item.lastMessage?.toLowerCase().startsWith('doc_')) ? (
                  <Ionicons name="document-text-outline" size={14} color={colors.accent} style={{ marginRight: 4 }} />
                ) : (item.lastMessage?.startsWith('🎤') || item.lastMessage?.toLowerCase().includes('voice message')) ? (
                  <Ionicons name="mic-outline" size={14} color={colors.accent} style={{ marginRight: 4 }} />
                ) : null}
                <AppText
                  variant="subhead"
                  color={hasUnread ? 'text' : 'secondary'}
                  weight={hasUnread ? 'medium' : 'regular'}
                  numberOfLines={1}
                  style={{ flex: 1 }}
                >
                  {(item.lastMessage || '')
                    .replace(/^📷\s*/, '')
                    .replace(/^📄\s*/, '')
                    .replace(/^🎤\s*/, '')}
                </AppText>
              </View>
            )}
          </View>

          {hasUnread ? (
            <View
              style={[
                styles.unreadBadge,
                {
                  backgroundColor: colors.accent,
                  borderRadius: radii.full,
                },
              ]}
            >
              <AppText variant="caption" weight="bold" customColor="#FFFFFF" style={styles.unreadText}>
                {item.unreadCount}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
});

// -------------------------------------------------------------
// Skeleton Loading Row Component
// -------------------------------------------------------------
const SkeletonRow = memo(({ colors, radii, spacing }: { colors: any; radii: any; spacing: any }) => {
  return (
    <View style={[styles.rowContainer, { paddingHorizontal: spacing.md, paddingVertical: spacing.md }]}>
      <View
        style={[
          styles.skeletonAvatar,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.full,
          },
        ]}
      />
      <View style={styles.detailsCol}>
        <View style={styles.topDetailsRow}>
          <View
            style={[
              styles.skeletonText,
              {
                width: 120,
                height: 14,
                backgroundColor: colors.surface,
                borderRadius: radii.sm,
              },
            ]}
          />
          <View
            style={[
              styles.skeletonText,
              {
                width: 45,
                height: 12,
                backgroundColor: colors.surface,
                borderRadius: radii.sm,
              },
            ]}
          />
        </View>
        <View style={[styles.bottomDetailsRow, { marginTop: 6 }]}>
          <View
            style={[
              styles.skeletonText,
              {
                width: 210,
                height: 12,
                backgroundColor: colors.surface,
                borderRadius: radii.sm,
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
});

// -------------------------------------------------------------
// Main Chats Dashboard Screen
// -------------------------------------------------------------
export default function ChatsDashboardScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark, setMode } = useTheme();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [userInitials, setUserInitials] = useState('YR');

  // Load user initials for profile badge
  useEffect(() => {
    SecureStorage.getItem('display_name').then((name) => {
      if (name && name.trim().length > 0) {
        const parts = name.trim().split(' ');
        const inits = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0].slice(0, 2);
        setUserInitials(inits.toUpperCase());
      }
    });
  }, []);

  // Fetch conversations from the repository without flickering loading states on updates
  const loadConversations = useCallback(async (query = '', showLoading = false) => {
    try {
      if (showLoading) {
        setIsLoading(true);
      }
      setErrorMessage(null);
      const data = query.trim()
        ? await conversationsRepository.searchConversations(query)
        : await conversationsRepository.getConversations();
      setConversations(data);
    } catch (err: unknown) {
      setErrorMessage((err as Error)?.message || 'Unable to load conversations');
    } finally {
      if (showLoading) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    // Show loading skeleton only on the very first mount
    loadConversations('', true);
    const unsubscribe = conversationsRepository.subscribe(() => {
      loadConversations(searchQuery, false);
    });
    return unsubscribe;
  }, [loadConversations, searchQuery]);

  // Search input handler with local filtering
  const handleSearchChange = useCallback(
    (text: string) => {
      setSearchQuery(text);
      conversationsRepository.searchConversations(text).then((filtered) => {
        setConversations(filtered);
      });
    },
    []
  );

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    loadConversations('');
  }, [loadConversations]);

  // Navigate to Individual Chat
  const handleConversationPress = useCallback(
    (item: ConversationSummary) => {
      router.push({
        pathname: '/(tabs)/chats/[number]',
        params: { number: item.phoneNumber || item.name },
      });
    },
    [router]
  );

  // Navigate to New Message
  const handleNewMessagePress = useCallback(() => {
    router.push('/(tabs)/chats/new-message');
  }, [router]);

  const toggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  // FlatList Key Extractor
  const keyExtractor = useCallback((item: ConversationSummary, index: number) => item.id ? `${item.id}_${index}` : `conv_${index}`, []);

  // Item separator
  const renderItemSeparator = useCallback(
    () => <View style={[styles.separator, { backgroundColor: colors.border }]} />,
    [colors.border]
  );

  // Render conversation row
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ConversationSummary>) => (
      <ConversationRow
        item={item}
        onPress={handleConversationPress}
        colors={colors}
        radii={radii}
        spacing={spacing}
      />
    ),
    [handleConversationPress, colors, radii, spacing]
  );

  // End of list reassurance token
  const renderFooter = useMemo(() => {
    if (conversations.length === 0 || isLoading) return undefined;

    return (
      <View style={styles.listFooter}>
        <View
          style={[
            styles.encryptedPill,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.full,
            },
          ]}
        >
          <Ionicons name="lock-closed" size={11} color={colors.accent} style={{ marginRight: 5 }} />
          <AppText variant="caption" color="secondary" weight="medium" style={{ fontSize: 11 }}>
            Direct messaging on Voxora
          </AppText>
        </View>
      </View>
    );
  }, [conversations.length, isLoading, colors, radii]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Header: Voxora Logo + Theme Switcher + Profile Avatar */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.xs }]}>
          {/* Left: Geometric Soundwave Glyph + Wordmark */}
          <View style={styles.brandRow}>
            <View style={styles.soundwaveMark}>
              <View style={[styles.glyphBar, { height: 10, backgroundColor: colors.accent }]} />
              <View style={[styles.glyphBar, { height: 16, backgroundColor: colors.accent }]} />
              <View style={[styles.glyphBar, { height: 8, backgroundColor: colors.accent }]} />
            </View>
            <View style={styles.wordmarkGroup}>
              <AppText variant="title" weight="bold" color="text" letterSpacing={-0.5}>
                Voxora
              </AppText>
              <View style={[styles.brandDot, { backgroundColor: colors.accent }]} />
            </View>
          </View>

          {/* Right: Theme Toggle & User Profile Avatar */}
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={toggleTheme}
              activeOpacity={0.7}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.full,
                },
              ]}
              aria-label="Toggle Theme"
            >
              <Ionicons
                name={isDark ? 'moon' : 'sunny'}
                size={16}
                color={colors.secondary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/(tabs)/settings')}
              style={[
                styles.userAvatarBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.full,
                },
              ]}
            >
              <AppText variant="caption" weight="bold" color="text">
                {userInitials}
              </AppText>
              <View
                style={[
                  styles.onlineBadgeSmall,
                  {
                    backgroundColor: '#10B981',
                    borderColor: colors.bg,
                  },
                ]}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Headline & Editorial Intro */}
        <View style={[styles.introSection, { paddingHorizontal: spacing.lg }]}>
          <AppText variant="display" weight="bold" color="text" letterSpacing={-0.6}>
            Messages
          </AppText>
          <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
            Your conversations, all in one place.
          </AppText>
        </View>

        {/* Search Bar */}
        <View style={[styles.searchSection, { paddingHorizontal: spacing.lg }]}>
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.xl,
              },
            ]}
          >
            <Ionicons name="search-outline" size={17} color={colors.secondary} style={{ marginRight: 8 }} />
            <TextInput
              value={searchQuery}
              onChangeText={handleSearchChange}
              placeholder="Search conversations"
              placeholderTextColor={colors.secondary}
              style={[styles.searchInput, { color: colors.text }]}
              returnKeyType="search"
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity onPress={handleClearSearch} activeOpacity={0.7} style={styles.clearSearchBtn}>
                <Ionicons name="close-circle" size={16} color={colors.secondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Content Area */}
        <View style={styles.listContainer}>
          {isLoading ? (
            // Loading Skeleton Rows
            <View style={{ paddingTop: spacing.xs }}>
              {[1, 2, 3, 4, 5].map((key) => (
                <SkeletonRow key={key} colors={colors} radii={radii} spacing={spacing} />
              ))}
            </View>
          ) : errorMessage ? (
            // Error State with Retry
            <View style={styles.centerState}>
              <View
                style={[
                  styles.stateIconCircle,
                  { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)' },
                ]}
              >
                <Ionicons name="alert-circle-outline" size={32} color={colors.error} />
              </View>
              <AppText variant="body" weight="semibold" color="text" align="center" style={{ marginTop: spacing.md }}>
                Failed to load conversations
              </AppText>
              <AppText variant="caption" color="secondary" align="center" style={{ marginTop: 4, maxWidth: 260 }}>
                {errorMessage}
              </AppText>
              <TouchableOpacity
                onPress={() => loadConversations(searchQuery)}
                activeOpacity={0.8}
                style={[styles.retryBtn, { backgroundColor: colors.accent, borderRadius: radii.full, marginTop: spacing.lg }]}
              >
                <Ionicons name="refresh" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                <AppText variant="caption" weight="bold" customColor="#FFFFFF">
                  Tap to Retry
                </AppText>
              </TouchableOpacity>
            </View>
          ) : conversations.length === 0 ? (
            // Empty State (from Stitch Screen 07 State B)
            <View style={styles.centerState}>
              {/* Geometric Sound-wave Ambient Identity Icon */}
              <View style={styles.emptyIllustrationBox}>
                <View
                  style={[
                    styles.ambientCircle,
                    {
                      borderColor: colors.accent,
                      opacity: 0.25,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.illustrationInner,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderRadius: radii.full,
                    },
                  ]}
                >
                  <View style={styles.illustrationSoundwave}>
                    <View style={[styles.emptyWaveBar, { height: 16, backgroundColor: colors.accent }]} />
                    <View style={[styles.emptyWaveBar, { height: 30, backgroundColor: colors.accent }]} />
                    <View style={[styles.emptyWaveBar, { height: 42, width: 4.5, backgroundColor: colors.accent }]} />
                    <View style={[styles.emptyWaveBar, { height: 26, backgroundColor: colors.accent }]} />
                    <View style={[styles.emptyWaveBar, { height: 14, backgroundColor: colors.accent }]} />
                  </View>
                </View>
                <View style={[styles.illustrationDot, { backgroundColor: colors.accent, borderColor: colors.bg }]} />
              </View>

              <AppText variant="title" weight="bold" color="text" align="center" style={{ marginTop: spacing.md }}>
                Your conversations <AppText variant="title" weight="bold" color="accent">start here.</AppText>
              </AppText>
              <AppText
                variant="caption"
                color="secondary"
                align="center"
                style={{ marginTop: spacing.xs, maxWidth: 260, lineHeight: 18 }}
              >
                {searchQuery
                  ? `No conversations matching "${searchQuery}".`
                  : 'Find people you know on Voxora and start your first private conversation.'}
              </AppText>

              <TouchableOpacity
                onPress={handleNewMessagePress}
                activeOpacity={0.85}
                style={[
                  styles.emptyCtaBtn,
                  {
                    backgroundColor: colors.accent,
                    borderRadius: radii.full,
                    marginTop: spacing.lg,
                  },
                ]}
              >
                <Ionicons name="add" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                <AppText variant="caption" weight="bold" customColor="#FFFFFF">
                  Start a Conversation
                </AppText>
              </TouchableOpacity>
            </View>
          ) : (
            // Populated Conversations List
            <FlatList
              data={conversations}
              keyExtractor={keyExtractor}
              renderItem={renderItem}
              ItemSeparatorComponent={renderItemSeparator}
              ListFooterComponent={renderFooter}
              contentContainerStyle={{ paddingBottom: 100 }}
              showsVerticalScrollIndicator={false}
              removeClippedSubviews={false}
              maxToRenderPerBatch={10}
              windowSize={5}
            />
          )}
        </View>

        {/* Floating Action Button (FAB) for New Message */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleNewMessagePress}
          style={[
            styles.fab,
            {
              backgroundColor: colors.accent,
              borderRadius: radii.full,
              shadowColor: colors.accent,
            },
          ]}
          aria-label="Start new conversation"
        >
          <Ionicons name="chatbubble-ellipses" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 4,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  soundwaveMark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 18,
  },
  glyphBar: {
    width: 3,
    borderRadius: 1.5,
  },
  wordmarkGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginLeft: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  userAvatarBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    position: 'relative',
  },
  onlineBadgeSmall: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  introSection: {
    paddingTop: 12,
    paddingBottom: 10,
  },
  searchSection: {
    marginBottom: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  listContainer: {
    flex: 1,
  },
  rowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 14,
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2,
  },
  detailsCol: {
    flex: 1,
    justifyContent: 'center',
  },
  topDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  nameBadgesGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  contactName: {
    fontSize: 14.5,
  },
  bottomDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  tickIcon: {
    marginRight: 4,
  },
  unreadBadge: {
    minWidth: 19,
    height: 19,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    fontSize: 10.5,
  },
  separator: {
    height: 1,
    marginLeft: 74,
    opacity: 0.35,
  },
  listFooter: {
    paddingTop: 24,
    paddingBottom: 16,
    alignItems: 'center',
  },
  encryptedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
  },
  skeletonAvatar: {
    width: 48,
    height: 48,
    borderWidth: 1,
    marginRight: 14,
  },
  skeletonText: {
    opacity: 0.5,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 40,
  },
  stateIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  emptyIllustrationBox: {
    position: 'relative',
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  ambientCircle: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
  },
  illustrationInner: {
    width: 76,
    height: 76,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationSoundwave: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
  },
  emptyWaveBar: {
    width: 3,
    borderRadius: 1.5,
  },
  illustrationDot: {
    position: 'absolute',
    top: 6,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  emptyCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
    zIndex: 40,
  },
});
