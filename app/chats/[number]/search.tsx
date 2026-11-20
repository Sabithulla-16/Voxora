import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
import { useTheme } from '../../../src/theme';
import { messagesRepository, getConversationId } from '../../../src/database/repositories/messagesRepository';
import { contactsRepository } from '../../../src/database/repositories/contactsRepository';
import { Message } from '../../../src/types/message';
import { Contact } from '../../../src/types';

const PAGE_SIZE = 25;

function formatSearchDate(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    const today = new Date();
    const isToday =
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear();

    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (isToday) return `Today, ${time}`;

    const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `${dateStr}, ${time}`;
  } catch {
    return '';
  }
}

/**
 * Renders snippet text with matched query characters highlighted in accent color.
 */
function HighlightedSnippet({
  text,
  query,
  textColor,
  accentColor,
}: {
  text: string;
  query: string;
  textColor: string;
  accentColor: string;
}) {
  const trimmedQ = query.trim();
  if (!trimmedQ) {
    return <Text style={[styles.snippetText, { color: textColor }]}>{text}</Text>;
  }

  const lowerText = text.toLowerCase();
  const lowerQ = trimmedQ.toLowerCase();
  const parts: { str: string; match: boolean }[] = [];
  let currentIndex = 0;

  while (currentIndex < text.length) {
    const matchIndex = lowerText.indexOf(lowerQ, currentIndex);
    if (matchIndex === -1) {
      parts.push({ str: text.slice(currentIndex), match: false });
      break;
    }
    if (matchIndex > currentIndex) {
      parts.push({ str: text.slice(currentIndex, matchIndex), match: false });
    }
    parts.push({
      str: text.slice(matchIndex, matchIndex + trimmedQ.length),
      match: true,
    });
    currentIndex = matchIndex + trimmedQ.length;
  }

  return (
    <Text style={[styles.snippetText, { color: textColor }]} numberOfLines={3}>
      {parts.map((p, idx) => (
        <Text
          key={idx}
          style={
            p.match
              ? [styles.matchedSnippet, { color: accentColor, backgroundColor: 'rgba(229, 139, 109, 0.18)' }]
              : undefined
          }
        >
          {p.str}
        </Text>
      ))}
    </Text>
  );
}

export default function SearchInChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, spacing, radii, isDark } = useTheme();
  const { number } = useLocalSearchParams<{ number: string }>();

  const [contact, setContact] = useState<Contact | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const inputRef = useRef<any>(null);
  const conversationId = useMemo(() => getConversationId(number || ''), [number]);

  // Load contact
  useEffect(() => {
    if (number) {
      contactsRepository.getContact(number).then(setContact);
    }
  }, [number]);

  // Auto-focus input on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 150);
    return () => clearTimeout(timer);
  }, []);

  // 300ms Debounce on query change
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Execute Search on debounced query
  useEffect(() => {
    let isCancelled = false;

    async function runSearch() {
      const q = debouncedQuery.trim();
      if (!q) {
        setResults([]);
        setIsLoading(false);
        setHasMore(false);
        return;
      }

      setIsLoading(true);
      try {
        const data = await messagesRepository.searchMessages(conversationId, q, {
          limit: PAGE_SIZE,
        });
        if (!isCancelled) {
          setResults(data);
          setHasMore(data.length === PAGE_SIZE);
        }
      } catch {
        if (!isCancelled) setResults([]);
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }

    runSearch();

    return () => {
      isCancelled = true;
    };
  }, [debouncedQuery, conversationId]);

  // Pagination: Load older search matches
  const handleLoadMore = useCallback(async () => {
    const q = debouncedQuery.trim();
    if (!q || isLoadingMore || !hasMore || results.length === 0) return;

    setIsLoadingMore(true);
    try {
      const oldest = results[results.length - 1];
      const olderData = await messagesRepository.searchMessages(conversationId, q, {
        limit: PAGE_SIZE,
        before: oldest.createdAt,
      });

      if (olderData.length > 0) {
        setResults((prev) => [...prev, ...olderData]);
        setHasMore(olderData.length === PAGE_SIZE);
      } else {
        setHasMore(false);
      }
    } catch {
      // Ignore
    } finally {
      setIsLoadingMore(false);
    }
  }, [debouncedQuery, isLoadingMore, hasMore, results, conversationId]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(`/(tabs)/chats/${number}`);
    }
  }, [router, number]);

  // Tap result -> Navigate back to chat and highlight message
  const handleSelectResult = useCallback(
    (item: Message) => {
      router.replace({
        pathname: '/(tabs)/chats/[number]',
        params: {
          number: number || '',
          highlightMessageId: item.id,
        },
      });
    },
    [router, number]
  );

  const displayName = useMemo(() => {
    if (contact?.name) return contact.name;
    const clean = (number || '').replace(/\D/g, '');
    if (clean.length === 10) {
      return `+91 ${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
    }
    return number || 'Conversation';
  }, [contact, number]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* Top Search Bar Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>

        <View
          style={[
            styles.inputBox,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.md,
            },
          ]}
        >
          <Ionicons
            name="search"
            size={17}
            color={colors.secondary}
            style={{ marginRight: 8 }}
          />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder={`Search with ${displayName}...`}
            placeholderTextColor={colors.secondary}
            style={[styles.input, { color: colors.text }]}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <TouchableOpacity
              onPress={() => setQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={17} color={colors.secondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Main Body States */}
      {!debouncedQuery.trim() ? (
        <View style={styles.centerBox}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: 'rgba(229, 139, 109, 0.12)' },
            ]}
          >
            <Ionicons name="search-outline" size={30} color={colors.accent} />
          </View>
          <Text style={[styles.stateTitle, { color: colors.text }]}>Search in Chat</Text>
          <Text style={[styles.stateSubtitle, { color: colors.secondary }]}>
            Type any word or phrase to find messages in this conversation.
          </Text>
        </View>
      ) : isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={[styles.stateSubtitle, { color: colors.secondary, marginTop: 12 }]}>
            Searching messages...
          </Text>
        </View>
      ) : results.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="document-text-outline" size={34} color={colors.secondary} />
          <Text style={[styles.stateTitle, { color: colors.text, marginTop: 12 }]}>
            No results found
          </Text>
          <Text style={[styles.stateSubtitle, { color: colors.secondary }]}>
            No messages matched "{debouncedQuery}" in this chat.
          </Text>
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 20 },
          ]}
          showsVerticalScrollIndicator={false}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <View style={styles.resultsCountRow}>
              <Text style={[styles.resultsCountText, { color: colors.secondary }]}>
                {results.length} {results.length === 1 ? 'RESULT' : 'RESULTS'} FOUND
              </Text>
            </View>
          }
          ListFooterComponent={
            isLoadingMore ? (
              <View style={styles.loadingMoreWrap}>
                <ActivityIndicator size="small" color={colors.accent} />
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const isMe = item.senderNumber === 'me';
            return (
              <TouchableOpacity
                onPress={() => handleSelectResult(item)}
                activeOpacity={0.7}
                style={[
                  styles.resultCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.md,
                  },
                ]}
              >
                {/* Header: Sender pill + Timestamp */}
                <View style={styles.resultCardHeader}>
                  <View
                    style={[
                      styles.senderPill,
                      {
                        backgroundColor: isMe
                          ? 'rgba(229, 139, 109, 0.15)'
                          : isDark
                          ? 'rgba(255, 255, 255, 0.08)'
                          : 'rgba(0, 0, 0, 0.06)',
                      },
                    ]}
                  >
                    <Ionicons
                      name={isMe ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
                      size={12}
                      color={isMe ? colors.accent : colors.secondary}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[
                        styles.senderPillText,
                        { color: isMe ? colors.accent : colors.secondary },
                      ]}
                    >
                      {isMe ? 'You' : displayName}
                    </Text>
                  </View>

                  <Text style={[styles.dateText, { color: colors.secondary }]}>
                    {formatSearchDate(item.createdAt)}
                  </Text>
                </View>

                {/* Highlighted Body Snippet */}
                <View style={styles.snippetWrap}>
                  <HighlightedSnippet
                    text={item.body}
                    query={debouncedQuery}
                    textColor={colors.text}
                    accentColor={colors.accent}
                  />
                </View>
              </TouchableOpacity>
            );
          }}
        />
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
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    height: 42,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  resultsCountRow: {
    paddingVertical: 6,
    paddingHorizontal: 2,
    marginBottom: 6,
  },
  resultsCountText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  resultCard: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  resultCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  senderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  senderPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 11,
    fontWeight: '500',
  },
  snippetWrap: {
    marginTop: 2,
  },
  snippetText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  matchedSnippet: {
    fontWeight: '700',
    borderRadius: 2,
  },
  loadingMoreWrap: {
    paddingVertical: 12,
    alignItems: 'center',
  },
});
