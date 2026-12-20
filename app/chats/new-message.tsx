import React, { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SectionList,
  ActivityIndicator,
  SectionListData,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, AppText, Avatar } from '../../src/components';
import { useTheme } from '../../src/theme';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { NumbersApi } from '../../src/services';
import { Contact } from '../../src/types';

interface ContactSection {
  title: string;
  data: Contact[];
}

type LookupState = 'idle' | 'loading' | 'found' | 'not_found' | 'error';

// -------------------------------------------------------------
// Contact Row Component
// -------------------------------------------------------------
interface ContactRowProps {
  item: Contact;
  onPress: (item: Contact) => void;
  onProfilePress?: (item: Contact) => void;
  colors: ReturnType<typeof useTheme>['colors'];
  radii: ReturnType<typeof useTheme>['radii'];
  spacing: ReturnType<typeof useTheme>['spacing'];
}

const ContactRow = memo(({ item, onPress, onProfilePress, colors, radii, spacing }: ContactRowProps) => {
  const handlePress = useCallback(() => {
    onPress(item);
  }, [onPress, item]);

  const handleProfile = useCallback(() => {
    if (onProfilePress) {
      onProfilePress(item);
    } else {
      onPress(item);
    }
  }, [onProfilePress, onPress, item]);

  const displayName = item.name || item.phoneNumber;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={handlePress}
      style={[
        styles.contactRow,
        {
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm + 2,
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={handleProfile}
        style={styles.avatarWrapper}
        aria-label="View Contact Profile"
      >
        <Avatar
          name={item.name || item.phoneNumber}
          imageUri={item.avatarUri}
          avatarKind={item.avatarKind}
          avatarValue={item.avatarValue}
          size={44}
        />
        {item.isOnline ? (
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
      </TouchableOpacity>

      <View style={styles.contactDetails}>
        <AppText variant="body" weight="semibold" color="text" numberOfLines={1}>
          {displayName}
        </AppText>
        <AppText
          variant="caption"
          color="secondary"
          style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginTop: 2, fontSize: 11.5 }}
        >
          {item.phoneNumber}
        </AppText>
      </View>

      <View style={styles.contactActions}>
        {item.isOnline ? (
          <View
            style={[
              styles.activeBadge,
              {
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                borderRadius: radii.sm,
              },
            ]}
          >
            <AppText variant="caption" weight="medium" customColor="#10B981" style={{ fontSize: 10.5 }}>
              Active
            </AppText>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={16} color={colors.secondary} style={{ opacity: 0.6, marginLeft: 4 }} />
      </View>
    </TouchableOpacity>
  );
});

// -------------------------------------------------------------
// Skeleton Loading Row Component
// -------------------------------------------------------------
const SkeletonContactRow = memo(({ colors, radii, spacing }: { colors: any; radii: any; spacing: any }) => {
  return (
    <View style={[styles.contactRow, { paddingHorizontal: spacing.lg, paddingVertical: spacing.md }]}>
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
      <View style={styles.contactDetails}>
        <View
          style={[
            styles.skeletonBar,
            { width: 130, height: 14, backgroundColor: colors.surface, borderRadius: radii.sm },
          ]}
        />
        <View
          style={[
            styles.skeletonBar,
            { width: 90, height: 11, backgroundColor: colors.surface, borderRadius: radii.sm, marginTop: 6 },
          ]}
        />
      </View>
    </View>
  );
});

// -------------------------------------------------------------
// Main New Message Screen
// -------------------------------------------------------------
export default function NewMessageScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark } = useTheme();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Number Lookup States
  const [lookupState, setLookupState] = useState<LookupState>('idle');
  const [lookupNumberCandidate, setLookupNumberCandidate] = useState<string | null>(null);
  const [lookupProfile, setLookupProfile] = useState<{ displayName: string | null; about: string | null; avatar?: any } | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Group contacts alphabetically into sections
  const sections: ContactSection[] = useMemo(() => {
    const groups: Record<string, Contact[]> = {};

    contacts.forEach((contact) => {
      const firstChar = (contact.name || contact.phoneNumber).charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(firstChar) ? firstChar : '#';
      if (!groups[letter]) {
        groups[letter] = [];
      }
      groups[letter].push(contact);
    });

    return Object.keys(groups)
      .sort((a, b) => {
        if (a === '#') return 1;
        if (b === '#') return -1;
        return a.localeCompare(b);
      })
      .map((key) => ({
        title: key,
        data: groups[key],
      }));
  }, [contacts]);

  // Load contacts
  const loadContacts = useCallback(async (query = '') => {
    try {
      setIsLoading(true);
      const data = query.trim()
        ? await contactsRepository.searchContacts(query)
        : await contactsRepository.getContacts();
      setContacts(data);
    } catch (err) {
      console.warn('Could not load contacts:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContacts('');
    const unsubscribe = contactsRepository.subscribe(() => {
      loadContacts(searchQuery);
    });
    return unsubscribe;
  }, [loadContacts, searchQuery]);

  // Performs cryptographic lookup on the backend with 400ms debounce
  const performLookup = useCallback(async (cleanNumber: string) => {
    try {
      setLookupState('loading');
      setLookupProfile(null);
      const response = await NumbersApi.lookupNumber(cleanNumber);
      if (response.exists) {
        setLookupState('found');
        setLookupProfile(response.profile || null);
      } else {
        setLookupState('not_found');
        setLookupProfile(null);
      }
    } catch {
      setLookupState('error');
      setLookupProfile(null);
    }
  }, []);

  // Handle search text changes & check if query looks like a Voxora number
  const handleSearchChange = useCallback(
    (text: string) => {
      setSearchQuery(text);

      // Filter local contacts
      contactsRepository.searchContacts(text).then((filtered) => {
        setContacts(filtered);

        // Check if query looks like a Voxora number and has no exact contact match
        const digitsOnly = text.replace(/\D/g, '');
        const looksLikeNumber = digitsOnly.length >= 7 && /^[\+]?[0-9\s\-()]+$/.test(text.trim());
        const hasDirectMatch = filtered.some((c) => {
          const cDigits = c.phoneNumber.replace(/\D/g, '');
          return (
            cDigits === digitsOnly ||
            (cDigits.length >= 10 && digitsOnly.length >= 10 && cDigits.slice(-10) === digitsOnly.slice(-10))
          );
        });

        if (looksLikeNumber && !hasDirectMatch) {
          // Normalize number format for display and lookup: +91 XXXX XXXXXX
          const last10 = digitsOnly.slice(-10);
          const formattedCandidate =
            last10.length === 10
              ? `+91 ${last10.slice(0, 4)} ${last10.slice(4)}`
              : text.trim().startsWith('+')
              ? text.trim()
              : `+91 ${digitsOnly}`;

          setLookupNumberCandidate(formattedCandidate);

          // Debounce lookup by 400ms
          if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
          }
          debounceTimerRef.current = setTimeout(() => {
            performLookup(formattedCandidate);
          }, 400);
        } else {
          setLookupNumberCandidate(null);
          setLookupState('idle');
          if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
          }
        }
      });
    },
    [performLookup]
  );

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setLookupNumberCandidate(null);
    setLookupState('idle');
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    loadContacts('');
  }, [loadContacts]);

  // Open individual chat with a contact
  const handleContactPress = useCallback(
    (contact: Contact) => {
      router.navigate({
        pathname: '/chats/[number]',
        params: {
          number: contact.phoneNumber,
        },
      });
    },
    [router]
  );

  // Open individual chat with direct looked-up number
  const handleDirectMessagePress = useCallback(() => {
    if (!lookupNumberCandidate) return;
    router.navigate({
      pathname: '/chats/[number]',
      params: {
        number: lookupNumberCandidate,
      },
    });
  }, [router, lookupNumberCandidate]);

  // Navigate to Add Contact
  const handleAddContactPress = useCallback(() => {
    const cleanDigits = searchQuery.replace(/\D/g, '');
    if (cleanDigits.length >= 4) {
      router.push({
        pathname: '/contacts/add',
        params: { initialNumber: cleanDigits },
      });
    } else {
      router.push('/contacts/add');
    }
  }, [router, searchQuery]);

  // Navigate to Contact Profile
  const handleProfilePress = useCallback(
    (contact: Contact) => {
      router.push({
        pathname: '/contacts/[number]',
        params: { number: contact.phoneNumber },
      });
    },
    [router]
  );

  // Render individual contact
  const renderItem = useCallback(
    ({ item }: { item: Contact }) => (
      <ContactRow
        item={item}
        onPress={handleContactPress}
        onProfilePress={handleProfilePress}
        colors={colors}
        radii={radii}
        spacing={spacing}
      />
    ),
    [handleContactPress, handleProfilePress, colors, radii, spacing]
  );

  // Render sticky alphabetical section header
  const renderSectionHeader = useCallback(
    ({ section }: { section: SectionListData<Contact, ContactSection> }) => (
      <View style={[styles.sectionHeader, { backgroundColor: colors.bg, paddingHorizontal: spacing.lg }]}>
        <AppText
          variant="caption"
          weight="bold"
          color="accent"
          style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13 }}
        >
          {section.title}
        </AppText>
        <View style={[styles.sectionHeaderLine, { backgroundColor: colors.border }]} />
      </View>
    ),
    [colors, spacing]
  );

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/chats');
    }
  }, [router]);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Header: Back Button + Space Grotesk Title + Contact Count Pill */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              onPress={handleBack}
              activeOpacity={0.7}
              style={[
                styles.backBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.full,
                },
              ]}
              aria-label="Back to Chats"
            >
              <Ionicons name="arrow-back" size={18} color={colors.text} />
            </TouchableOpacity>

            <View style={{ marginLeft: spacing.sm }}>
              <AppText variant="title" weight="bold" color="text" letterSpacing={-0.4}>
                New Message
              </AppText>
              <AppText variant="caption" color="secondary" style={{ marginTop: 1 }}>
                Start a conversation
              </AppText>
            </View>
          </View>

          {/* Contact Count Badge Pill */}
          <View
            style={[
              styles.countPill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <AppText
              variant="caption"
              weight="medium"
              color="accent"
              style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 11 }}
            >
              {contacts.length} contacts
            </AppText>
          </View>
        </View>

        {/* Search Field at Top */}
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
              placeholder="Search name or Voxora number"
              placeholderTextColor={colors.secondary}
              style={[styles.searchInput, { color: colors.text }]}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity onPress={handleClearSearch} activeOpacity={0.7} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={16} color={colors.secondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Dynamic Action Slot: Stable wrapper to prevent Android ViewGroup index drift */}
        <View style={styles.actionSlot}>
          {!searchQuery ? (
            <View key="add-contact-action" style={[styles.actionSection, { paddingHorizontal: spacing.lg }]}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleAddContactPress}
                style={[
                  styles.addContactCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.xl,
                    padding: spacing.md - 2,
                  },
                ]}
              >
                <View style={styles.addContactLeft}>
                  <View
                    style={[
                      styles.addIconCircle,
                      {
                        backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                        borderRadius: radii.full,
                      },
                    ]}
                  >
                    <Ionicons name="person-add" size={18} color={colors.accent} />
                  </View>
                  <View style={{ marginLeft: spacing.md - 2 }}>
                    <AppText variant="body" weight="semibold" color="text">
                      Add Contact
                    </AppText>
                    <AppText variant="caption" color="secondary" style={{ marginTop: 1 }}>
                      Register a new number to your device
                    </AppText>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.secondary} style={{ opacity: 0.6 }} />
              </TouchableOpacity>
            </View>
          ) : lookupNumberCandidate ? (
            <View key="lookup-candidate-action" style={[styles.lookupSection, { paddingHorizontal: spacing.lg }]}>
              <TouchableOpacity
                activeOpacity={lookupState === 'found' ? 0.75 : 1}
                onPress={lookupState === 'found' ? handleDirectMessagePress : undefined}
                style={[
                  styles.lookupCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: lookupState === 'found' ? colors.accent : colors.border,
                    borderRadius: radii.xl,
                    padding: spacing.md,
                  },
                ]}
              >
                <View style={styles.lookupLeft}>
                  <View
                    style={[
                      styles.lookupIconBox,
                      {
                        backgroundColor:
                          lookupState === 'found'
                            ? 'rgba(16, 185, 129, 0.12)'
                            : lookupState === 'not_found'
                            ? 'rgba(239, 68, 68, 0.1)'
                            : isDark
                            ? 'rgba(229, 139, 109, 0.12)'
                            : 'rgba(217, 119, 87, 0.1)',
                        borderRadius: radii.full,
                      },
                    ]}
                  >
                    {lookupState === 'loading' ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : lookupState === 'found' ? (
                      <Avatar
                        name={lookupProfile?.displayName || lookupNumberCandidate || 'U'}
                        avatarDescriptor={lookupProfile?.avatar}
                        size={40}
                      />
                    ) : lookupState === 'not_found' ? (
                      <Ionicons name="close-circle" size={20} color={colors.error} />
                    ) : lookupState === 'error' ? (
                      <Ionicons name="alert-circle" size={20} color={colors.error} />
                    ) : (
                      <Ionicons name="chatbubble-ellipses" size={18} color={colors.accent} />
                    )}
                  </View>

                  <View style={{ flex: 1, marginLeft: spacing.md - 2 }}>
                    {lookupState === 'loading' ? (
                      <>
                        <AppText variant="body" weight="semibold" color="text">
                          Checking Voxora registry...
                        </AppText>
                        <AppText variant="caption" color="secondary" style={{ marginTop: 1 }}>
                          Verifying {lookupNumberCandidate}
                        </AppText>
                      </>
                    ) : lookupState === 'found' ? (
                      <>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <AppText variant="body" weight="bold" color="text">
                            {lookupProfile?.displayName || `Message ${lookupNumberCandidate}`}
                          </AppText>
                          <Ionicons name="shield-checkmark" size={13} color={colors.accent} style={{ marginLeft: 5 }} />
                        </View>
                        <AppText variant="caption" color="secondary" style={{ marginTop: 1 }}>
                          {lookupProfile?.about
                            ? `${lookupProfile.about} • ${lookupNumberCandidate}`
                            : 'Registered Voxora account • Tap to start chat'}
                        </AppText>
                      </>
                    ) : lookupState === 'not_found' ? (
                      <>
                        <AppText variant="body" weight="semibold" color="text">
                          Number not registered
                        </AppText>
                        <AppText variant="caption" color="secondary" style={{ marginTop: 1 }}>
                          {lookupNumberCandidate} has not joined Voxora yet
                        </AppText>
                      </>
                    ) : (
                      <>
                        <AppText variant="body" weight="semibold" color="error">
                          Lookup failed
                        </AppText>
                        <TouchableOpacity onPress={() => performLookup(lookupNumberCandidate)}>
                          <AppText variant="caption" weight="bold" color="accent" style={{ marginTop: 2 }}>
                            Tap to Retry
                          </AppText>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>

                {lookupState === 'found' ? (
                  <View
                    style={[
                      styles.sendActionBtn,
                      {
                        backgroundColor: colors.accent,
                        borderRadius: radii.full,
                      },
                    ]}
                  >
                    <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
                  </View>
                ) : null}
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {/* Directory Section Header / Vault Token */}
        <View style={[styles.directoryHeaderRow, { paddingHorizontal: spacing.lg }]}>
          <AppText
            variant="caption"
            weight="bold"
            color="secondary"
            style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 10.5, letterSpacing: 0.8 }}
          >
            REGISTERED CONTACTS
          </AppText>
          <View style={styles.vaultToken}>
            <Ionicons name="lock-closed" size={10} color={colors.accent} style={{ marginRight: 3 }} />
            <AppText
              variant="caption"
              color="secondary"
              style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 10.5 }}
            >
              Local Vault
            </AppText>
          </View>
        </View>

        {/* Content List Area */}
        <View style={styles.listContainer}>
          {isLoading ? (
            <View style={{ paddingTop: spacing.xs }}>
              {[1, 2, 3, 4, 5].map((key) => (
                <SkeletonContactRow key={key} colors={colors} radii={radii} spacing={spacing} />
              ))}
            </View>
          ) : contacts.length > 0 ? (
            // Alphabetically Grouped SectionList
            <SectionList
              sections={sections}
              keyExtractor={(item, index) => (item.id ? `${item.id}_${index}` : `${item.phoneNumber}_${index}`)}
              renderItem={renderItem}
              renderSectionHeader={renderSectionHeader}
              stickySectionHeadersEnabled
              contentContainerStyle={{ paddingBottom: 40 }}
              showsVerticalScrollIndicator={false}
              removeClippedSubviews={false}
            />
          ) : (
            // No Results / Empty State
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIconCircle,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.full,
                  },
                ]}
              >
                <Ionicons name="person-outline" size={24} color={colors.secondary} />
              </View>
              <AppText variant="body" weight="semibold" color="text" align="center" style={{ marginTop: spacing.md }}>
                {searchQuery ? 'No saved contacts found' : 'No contacts yet'}
              </AppText>
              <AppText variant="caption" color="secondary" align="center" style={{ marginTop: 4, maxWidth: 260 }}>
                {lookupNumberCandidate
                  ? 'Tap the card above to message this number directly.'
                  : searchQuery
                  ? 'No saved Voxora contact matches your query.'
                  : 'Add contacts by their private Voxora number to start private messaging.'}
              </AppText>

              {!lookupNumberCandidate ? (
                <TouchableOpacity
                  onPress={handleAddContactPress}
                  activeOpacity={0.8}
                  style={[
                    styles.emptyAddBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderRadius: radii.full,
                      marginTop: spacing.md + 4,
                    },
                  ]}
                >
                  <Ionicons name="add" size={15} color={colors.accent} style={{ marginRight: 4 }} />
                  <AppText variant="caption" weight="bold" color="accent">
                    Add Contact
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        {/* Privacy Note */}
        <View style={[styles.privacyFooter, { borderTopColor: colors.border, paddingHorizontal: spacing.lg }]}>
          <Ionicons name="shield-checkmark-outline" size={13} color={colors.accent} style={{ marginRight: 6 }} />
          <AppText variant="caption" color="secondary" style={{ fontSize: 11 }}>
            Address book never uploaded. Local cryptographic query only.
          </AppText>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  actionSlot: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
  },
  searchSection: {
    marginTop: 4,
    marginBottom: 8,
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
  actionSection: {
    marginBottom: 8,
  },
  addContactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
  },
  addContactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addIconCircle: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lookupSection: {
    marginBottom: 10,
  },
  lookupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
  },
  lookupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  lookupIconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendActionBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  directoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 6,
  },
  vaultToken: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  listContainer: {
    flex: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    gap: 8,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    opacity: 0.5,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 12,
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 2,
  },
  contactDetails: {
    flex: 1,
    justifyContent: 'center',
  },
  contactActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  skeletonAvatar: {
    width: 44,
    height: 44,
    borderWidth: 1,
    marginRight: 12,
  },
  skeletonBar: {
    opacity: 0.5,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 40,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
  },
  privacyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
  },
});
