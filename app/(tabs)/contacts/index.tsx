import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SectionList,
  Modal,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, AppText } from '../../../src/components';
import { useTheme } from '../../../src/theme';
import { contactsRepository } from '../../../src/database/repositories/contactsRepository';
import { Contact } from '../../../src/types';

interface ContactSection {
  title: string;
  data: Contact[];
}

const monoFont = Platform.select({ ios: 'Menlo', default: 'monospace' });

// Avatar background generator for visual diversity matching Stitch Screen 23
const AVATAR_COLORS = ['#D97757', '#4B6B7A', '#7E577A', '#52796F', '#C2824B', '#6B7280'];
function getAvatarBg(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export default function ContactsListScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, isDark, setMode } = useTheme();

  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Selected contact for Action Sheet Modal
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [isActionModalVisible, setIsActionModalVisible] = useState(false);
  const [isRemoveConfirmVisible, setIsRemoveConfirmVisible] = useState(false);

  const searchInputRef = useRef<any>(null);

  // Fetch contacts from repository
  const loadContacts = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);
      const list = await contactsRepository.getContacts();
      setAllContacts(list);
    } catch {
      setErrorMessage('Could not load contacts');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load and live subscribe to contactsRepository
  useEffect(() => {
    loadContacts();
    const unsubscribe = contactsRepository.subscribe(() => {
      loadContacts();
    });
    return unsubscribe;
  }, [loadContacts]);

  // Filter contacts by search query
  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cleanDigits = q.replace(/\D/g, '');
    if (!q) return allContacts;

    return allContacts.filter((c) => {
      const matchName = c.name && c.name.toLowerCase().includes(q);
      const matchNumber = c.phoneNumber && c.phoneNumber.replace(/\D/g, '').includes(cleanDigits);
      return matchName || matchNumber;
    });
  }, [allContacts, searchQuery]);

  // Group filtered contacts alphabetically
  const sections: ContactSection[] = useMemo(() => {
    const groups: Record<string, Contact[]> = {};

    filteredContacts.forEach((contact) => {
      const firstChar = (contact.name || contact.phoneNumber).trim().charAt(0).toUpperCase();
      const letter = /^[A-Z]$/.test(firstChar) ? firstChar : '#';
      if (!groups[letter]) {
        groups[letter] = [];
      }
      groups[letter].push(contact);
    });

    return Object.keys(groups)
      .sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
      .map((letter) => ({
        title: letter,
        data: groups[letter].sort((a, b) => (a.name || '').localeCompare(b.name || '')),
      }));
  }, [filteredContacts]);

  // Navigate to Contact Profile
  const handleOpenProfile = useCallback(
    (contact: Contact) => {
      setIsActionModalVisible(false);
      router.push({
        pathname: '/(tabs)/contacts/[number]',
        params: {
          number: contact.phoneNumber,
        },
      });
    },
    [router]
  );

  // Navigate to Individual Chat
  const handleOpenChat = useCallback(
    (contact: Contact) => {
      setIsActionModalVisible(false);
      router.push({
        pathname: '/(tabs)/chats/[number]',
        params: {
          number: contact.phoneNumber,
        },
      });
    },
    [router]
  );

  // Quick Action calls
  const handleQuickCall = useCallback((contact: Contact) => {
    Alert.alert('Voice Call', `Direct voice calling to ${contact.name} is coming in the next release.`);
  }, []);

  const handleQuickVideo = useCallback((contact: Contact) => {
    Alert.alert('Video Call', `High-definition video calling with ${contact.name} is coming in the next release.`);
  }, []);

  // Open Action Sheet Modal
  const handleOpenOptions = useCallback((contact: Contact) => {
    setSelectedContact(contact);
    setIsActionModalVisible(true);
  }, []);

  // Remove contact flow
  const handleConfirmRemove = useCallback(async () => {
    if (!selectedContact) return;
    const target = selectedContact;
    setIsRemoveConfirmVisible(false);
    setIsActionModalVisible(false);
    await contactsRepository.deleteContact(target.phoneNumber);
  }, [selectedContact]);

  const toggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* ------------------------------------------------------------- */}
      {/* HEADER: Sound-wave Logo + Wordmark, Theme Toggle              */}
      {/* ------------------------------------------------------------- */}
      <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.bg }]}>
        <View style={styles.headerLeft}>
          {/* Authentic Soundwave Logo */}
          <View style={styles.logoBars}>
            <View style={[styles.bar, { height: 8, backgroundColor: colors.accent }]} />
            <View style={[styles.bar, { height: 16, backgroundColor: colors.accent }]} />
            <View style={[styles.bar, { height: 22, backgroundColor: colors.accent }]} />
            <View style={[styles.bar, { height: 12, backgroundColor: colors.accent }]} />
            <View style={[styles.bar, { height: 6, backgroundColor: colors.accent }]} />
          </View>
          <Text style={[styles.logoText, { color: colors.text }]}>
            Voxora<Text style={{ color: colors.accent }}>.</Text>
          </Text>
        </View>

        <TouchableOpacity
          onPress={toggleTheme}
          style={[styles.themeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Toggle Theme"
        >
          <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={18} color={colors.secondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.container}>
        {/* ------------------------------------------------------------- */}
        {/* EDITORIAL HEADING & COUNT BADGE                              */}
        {/* ------------------------------------------------------------- */}
        <View style={[styles.editorialHeadingRow, { paddingHorizontal: spacing.lg }]}>
          <View>
            <Text style={[styles.editorialTitle, { color: colors.text }]}>
              Contacts<Text style={{ color: colors.accent, fontStyle: 'italic' }}>.</Text>
            </Text>
            <Text style={[styles.editorialSubtitle, { color: colors.secondary }]}>
              Your people, always within reach.
            </Text>
          </View>

          <View
            style={[
              styles.countBadge,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.countBadgeText, { color: colors.secondary }]}>
              {allContacts.length} {allContacts.length === 1 ? 'contact' : 'contacts'}
            </Text>
          </View>
        </View>

        {/* ------------------------------------------------------------- */}
        {/* SEARCH BAR & ADD CONTACT BUTTON ROW                           */}
        {/* ------------------------------------------------------------- */}
        <View style={[styles.searchRow, { paddingHorizontal: spacing.lg }]}>
          {/* Search Box */}
          <View
            style={[
              styles.searchInputWrap,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="search" size={16} color={colors.secondary} style={styles.searchIcon} />
            <TextInput
              ref={searchInputRef}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search contacts by name or number..."
              placeholderTextColor={colors.secondary}
              style={[styles.searchInput, { color: colors.text }]}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                style={styles.clearSearchBtn}
                activeOpacity={0.7}
              >
                <Ionicons name="close-circle" size={16} color={colors.secondary} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Add Contact CTA Button */}
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/contacts/add')}
            style={[styles.addBtn, { backgroundColor: colors.accent }]}
            activeOpacity={0.8}
            aria-label="Add Contact"
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        </View>

        {/* ------------------------------------------------------------- */}
        {/* CONTACT DIRECTORY / LIST                                      */}
        {/* ------------------------------------------------------------- */}
        {isLoading ? (
          <View style={[styles.stateContainer, { paddingHorizontal: spacing.lg }]}>
            {[1, 2, 3, 4, 5].map((key) => (
              <View
                key={key}
                style={[
                  styles.skeletonCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={[styles.skeletonAvatar, { backgroundColor: colors.subtle }]} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={[styles.skeletonLine, { width: '45%', backgroundColor: colors.subtle }]} />
                  <View style={[styles.skeletonLine, { width: '65%', marginTop: 8, backgroundColor: colors.subtle }]} />
                </View>
              </View>
            ))}
          </View>
        ) : errorMessage ? (
          <View style={styles.stateContainer}>
            <View style={[styles.stateIconCircle, { backgroundColor: 'rgba(211, 47, 47, 0.12)' }]}>
              <Ionicons name="alert-circle-outline" size={28} color={colors.error} />
            </View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>{errorMessage}</Text>
            <TouchableOpacity
              onPress={loadContacts}
              style={[styles.retryBtn, { backgroundColor: colors.accent }]}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : filteredContacts.length === 0 ? (
          <View style={styles.stateContainer}>
            <View
              style={[
                styles.stateIconCircle,
                {
                  backgroundColor: isDark ? 'rgba(229, 139, 109, 0.12)' : 'rgba(217, 119, 87, 0.10)',
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="people-outline" size={32} color={colors.accent} />
            </View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>
              {searchQuery ? 'No matching contacts' : 'No contacts found'}
            </Text>
            <Text style={[styles.stateSubtitle, { color: colors.secondary }]}>
              {searchQuery
                ? 'Check spelling or search by another name or phone number.'
                : 'Add someone using their Voxora number to start connecting.'}
            </Text>
            {searchQuery ? (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                style={[styles.stateActionBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={[styles.stateActionBtnText, { color: colors.accent }]}>Clear Search</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/contacts/add')}
                style={[styles.stateActionBtn, { backgroundColor: colors.accent, borderColor: colors.accent }]}
              >
                <Text style={[styles.stateActionBtnText, { color: '#FFFFFF' }]}>Add Your First Contact</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[styles.listContent, { paddingHorizontal: spacing.lg, paddingBottom: 100 }]}
            showsVerticalScrollIndicator={false}
            renderSectionHeader={({ section: { title } }) => (
              <View style={[styles.sectionHeaderRow, { backgroundColor: colors.bg }]}>
                <Text style={[styles.sectionHeaderText, { color: colors.accent, fontFamily: monoFont }]}>
                  {title}
                </Text>
                <View style={[styles.sectionHeaderLine, { backgroundColor: colors.border }]} />
              </View>
            )}
            renderItem={({ item, index, section }) => {
              const isLast = index === section.data.length - 1;
              const avatarColor = getAvatarBg(item.name || item.phoneNumber);

              return (
                <TouchableOpacity
                  onPress={() => handleOpenProfile(item)}
                  activeOpacity={0.7}
                  style={[
                    styles.contactCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderBottomWidth: isLast ? 1 : 0.5,
                      borderTopLeftRadius: index === 0 ? radii.xl : 0,
                      borderTopRightRadius: index === 0 ? radii.xl : 0,
                      borderBottomLeftRadius: isLast ? radii.xl : 0,
                      borderBottomRightRadius: isLast ? radii.xl : 0,
                    },
                  ]}
                >
                  {/* Left: Avatar with Online indicator + Contact Details */}
                  <View style={styles.contactLeft}>
                    <View style={styles.avatarWrap}>
                      <View style={[styles.avatarCircle, { backgroundColor: avatarColor }]}>
                        <Text style={styles.avatarInitials}>
                          {item.avatarInitials ||
                            item.name
                              ?.split(' ')
                              .map((n) => n[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase() ||
                            'VU'}
                        </Text>
                      </View>
                      {item.isOnline ? (
                        <View
                          style={[
                            styles.onlineDot,
                            {
                              backgroundColor: '#10B981',
                              borderColor: colors.surface,
                            },
                          ]}
                        />
                      ) : null}
                    </View>

                    <View style={styles.contactDetails}>
                      <AppText variant="body" weight="semibold" color="text" numberOfLines={1}>
                        {item.name || item.phoneNumber}
                      </AppText>
                      <Text
                        style={[
                          styles.contactNumber,
                          { color: colors.secondary, fontFamily: monoFont },
                        ]}
                        numberOfLines={1}
                      >
                        {item.phoneNumber}
                      </Text>
                    </View>
                  </View>

                  {/* Right: Quick Action Shortcuts */}
                  <View style={styles.quickActionsRow}>
                    {/* Voice Call */}
                    <TouchableOpacity
                      onPress={() => handleQuickCall(item)}
                      style={[styles.quickActionBtn, { backgroundColor: colors.subtle }]}
                      activeOpacity={0.7}
                      aria-label="Voice Call"
                    >
                      <Ionicons name="call-outline" size={15} color={colors.secondary} />
                    </TouchableOpacity>

                    {/* Message */}
                    <TouchableOpacity
                      onPress={() => handleOpenChat(item)}
                      style={[styles.quickActionBtn, { backgroundColor: colors.subtle }]}
                      activeOpacity={0.7}
                      aria-label="Send Message"
                    >
                      <Ionicons name="chatbubble-outline" size={15} color={colors.secondary} />
                    </TouchableOpacity>

                    {/* Options (More) */}
                    <TouchableOpacity
                      onPress={() => handleOpenOptions(item)}
                      style={[styles.quickActionBtn, { backgroundColor: colors.subtle }]}
                      activeOpacity={0.7}
                      aria-label="More Options"
                    >
                      <Ionicons name="ellipsis-vertical" size={15} color={colors.secondary} />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            }}
            ListFooterComponent={
              <View
                style={[
                  styles.privacyCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.xl,
                    marginTop: spacing.xl,
                  },
                ]}
              >
                <View
                  style={[
                    styles.privacyIconWrap,
                    {
                      backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.10)',
                    },
                  ]}
                >
                  <Ionicons name="lock-closed" size={15} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.privacyTitle, { color: colors.text }]}>
                    Your contacts stay on your device.
                  </Text>
                  <Text style={[styles.privacyDescription, { color: colors.secondary }]}>
                    Your saved contacts are stored locally. Voxora checks the number registry when you search for someone.
                  </Text>
                </View>
              </View>
            }
          />
        )}
      </View>

      {/* ------------------------------------------------------------- */}
      {/* FLOATING ACTION BUTTON (Secondary quick access)               */}
      {/* ------------------------------------------------------------- */}
      <TouchableOpacity
        onPress={() => router.push('/(tabs)/contacts/add')}
        style={[
          styles.fab,
          {
            backgroundColor: colors.accent,
            bottom: 24,
          },
        ]}
        activeOpacity={0.85}
        aria-label="Add Contact FAB"
      >
        <Ionicons name="person-add" size={20} color="#FFFFFF" />
      </TouchableOpacity>

      {/* ------------------------------------------------------------- */}
      {/* CONTACT ACTION SHEET MODAL                                    */}
      {/* ------------------------------------------------------------- */}
      <Modal
        visible={isActionModalVisible && !!selectedContact}
        transparent
        animationType="slide"
        onRequestClose={() => setIsActionModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setIsActionModalVisible(false)}
        >
          <View
            style={[
              styles.actionSheetContent,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            {/* Drag Pill */}
            <View style={[styles.dragPill, { backgroundColor: colors.secondary }]} />

            {/* Selected Contact Summary Header */}
            {selectedContact ? (
              <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
                <View style={[styles.avatarCircle, { backgroundColor: getAvatarBg(selectedContact.name) }]}>
                  <Text style={styles.avatarInitials}>
                    {selectedContact.avatarInitials || selectedContact.name?.slice(0, 2).toUpperCase() || 'VU'}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <AppText variant="body" weight="bold" color="text" numberOfLines={1}>
                    {selectedContact.name}
                  </AppText>
                  <Text style={[styles.sheetPhone, { color: colors.secondary, fontFamily: monoFont }]}>
                    {selectedContact.phoneNumber}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setIsActionModalVisible(false)}
                  style={[styles.closeModalBtn, { backgroundColor: colors.subtle }]}
                >
                  <Ionicons name="close" size={16} color={colors.secondary} />
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Menu Items */}
            {selectedContact ? (
              <View style={styles.menuItemsList}>
                {/* View Contact Profile */}
                <TouchableOpacity
                  onPress={() => handleOpenProfile(selectedContact)}
                  style={styles.menuRow}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.menuIconWrap,
                      {
                        backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                      },
                    ]}
                  >
                    <Ionicons name="person-outline" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.menuTitle, { color: colors.text }]}>View Contact Profile</Text>
                    <Text style={[styles.menuSub, { color: colors.secondary }]}>
                      Open full profile, status and media
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Send Message */}
                <TouchableOpacity
                  onPress={() => handleOpenChat(selectedContact)}
                  style={styles.menuRow}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.menuIconWrap,
                      {
                        backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                      },
                    ]}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.menuTitle, { color: colors.text }]}>Send Message</Text>
                    <Text style={[styles.menuSub, { color: colors.secondary }]}>
                      Open private end-to-end chat
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Voice Call */}
                <TouchableOpacity
                  onPress={() => {
                    setIsActionModalVisible(false);
                    handleQuickCall(selectedContact);
                  }}
                  style={styles.menuRow}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.menuIconWrap,
                      {
                        backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                      },
                    ]}
                  >
                    <Ionicons name="call-outline" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.menuTitle, { color: colors.text }]}>Voice Call</Text>
                    <Text style={[styles.menuSub, { color: colors.secondary }]}>
                      Direct voice session
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Video Call */}
                <TouchableOpacity
                  onPress={() => {
                    setIsActionModalVisible(false);
                    handleQuickVideo(selectedContact);
                  }}
                  style={styles.menuRow}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.menuIconWrap,
                      {
                        backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                      },
                    ]}
                  >
                    <Ionicons name="videocam-outline" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.menuTitle, { color: colors.text }]}>Video Call</Text>
                    <Text style={[styles.menuSub, { color: colors.secondary }]}>
                      High-definition private video stream
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Remove Contact */}
                <TouchableOpacity
                  onPress={() => {
                    setIsActionModalVisible(false);
                    setIsRemoveConfirmVisible(true);
                  }}
                  style={[styles.menuRow, { marginTop: 6 }]}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: 'rgba(244, 63, 94, 0.15)' }]}>
                    <Ionicons name="trash-outline" size={18} color="#F43F5E" />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.menuTitle, { color: '#F43F5E' }]}>Remove Contact</Text>
                    <Text style={[styles.menuSub, { color: 'rgba(244, 63, 94, 0.8)' }]}>
                      Conversations stay safely preserved
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ------------------------------------------------------------- */}
      {/* REMOVE CONTACT CONFIRMATION DIALOG                             */}
      {/* ------------------------------------------------------------- */}
      <Modal
        visible={isRemoveConfirmVisible && !!selectedContact}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRemoveConfirmVisible(false)}
      >
        <View style={styles.confirmModalOverlay}>
          <View
            style={[
              styles.confirmCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.confirmIconWrap, { backgroundColor: 'rgba(244, 63, 94, 0.15)' }]}>
              <Ionicons name="trash-outline" size={24} color="#F43F5E" />
            </View>

            <Text style={[styles.confirmTitle, { color: colors.text }]}>Remove Contact?</Text>
            <Text style={[styles.confirmDescription, { color: colors.secondary }]}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{selectedContact?.name}</Text> will be removed
              from your directory. Your existing conversation history will remain safely stored.
            </Text>

            <View style={styles.confirmBtnRow}>
              <TouchableOpacity
                onPress={() => setIsRemoveConfirmVisible(false)}
                style={[styles.confirmCancelBtn, { backgroundColor: colors.subtle, borderColor: colors.border }]}
                activeOpacity={0.7}
              >
                <Text style={[styles.confirmCancelText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleConfirmRemove}
                style={[styles.confirmActionBtn, { backgroundColor: '#E11D48' }]}
                activeOpacity={0.8}
              >
                <Text style={styles.confirmActionText}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 54,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoBars: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    marginRight: 8,
    gap: 2.5,
  },
  bar: {
    width: 2.5,
    borderRadius: 1.25,
  },
  logoText: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  themeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    flex: 1,
  },
  editorialHeadingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 14,
  },
  editorialTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  editorialSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 14,
    borderWidth: 1,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 10,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    gap: 4,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  listContent: {
    paddingTop: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    marginTop: 10,
  },
  sectionHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    marginRight: 8,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    opacity: 0.7,
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  contactLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  onlineDot: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  contactDetails: {
    flex: 1,
    marginLeft: 12,
  },
  contactNumber: {
    fontSize: 11,
    marginTop: 2,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderWidth: 1,
  },
  privacyIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 1,
  },
  privacyTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  privacyDescription: {
    fontSize: 11,
    lineHeight: 16,
  },
  fab: {
    position: 'absolute',
    right: 20,
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  stateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
    paddingHorizontal: 24,
  },
  stateIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  stateSubtitle: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 260,
    marginBottom: 20,
  },
  stateActionBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  stateActionBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
  },
  skeletonAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  actionSheetContent: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
  },
  dragPill: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    opacity: 0.3,
    marginBottom: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    marginBottom: 12,
  },
  sheetPhone: {
    fontSize: 12,
    marginTop: 2,
  },
  closeModalBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemsList: {
    gap: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  menuSub: {
    fontSize: 11,
    marginTop: 1,
  },
  confirmModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  confirmIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  confirmDescription: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 20,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  confirmCancelBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  confirmActionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmActionText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
