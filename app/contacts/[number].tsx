import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Modal,
  Share,
  BackHandler,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, AppText, Avatar } from '../../src/components';
import { useTheme } from '../../src/theme';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { blockedRepository } from '../../src/database/repositories/blockedRepository';
import { callManager } from '../../src/services/calling/callManager';
import { NumbersApi } from '../../src/services/api/numbers';
import { Contact } from '../../src/types';

const monoFont = Platform.select({ ios: 'Menlo', default: 'monospace' });

export default function ContactProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ number: string }>();
  const rawNumber = params.number || '';
  const { colors, spacing, radii, isDark } = useTheme();

  const [contact, setContact] = useState<Contact | null>(null);
  const [serverProfile, setServerProfile] = useState<{ displayName: string | null; about: string | null; avatar?: any } | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Modals & Popovers
  const [isOverflowMenuVisible, setIsOverflowMenuVisible] = useState(false);
  const [isEditNameModalVisible, setIsEditNameModalVisible] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [isRemoveDialogVisible, setIsRemoveDialogVisible] = useState(false);
  const [isBlockDialogVisible, setIsBlockDialogVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Load contact from repository & blocked status
  const loadProfile = useCallback(async () => {
    if (!rawNumber) return;
    setIsLoading(true);
    try {
      const found = await contactsRepository.getContact(rawNumber);
      setContact(found);
      if (found) {
        setEditedName(found.name);
      } else {
        setEditedName('');
        // If not in local contacts, look up public profile from registry
        try {
          const res = await NumbersApi.lookupNumber(rawNumber);
          if (res.exists && res.profile) {
            setServerProfile(res.profile);
          }
        } catch {
          // Ignore lookup errors
        }
      }

      const blocked = await blockedRepository.isBlocked(rawNumber);
      setIsBlocked(blocked);
    } finally {
      setIsLoading(false);
    }
  }, [rawNumber]);

  useEffect(() => {
    loadProfile();
    const unsubscribe = contactsRepository.subscribe(() => {
      loadProfile();
    });
    return unsubscribe;
  }, [loadProfile]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  }, []);

  // Format number
  const formattedNumber = useMemo(() => {
    if (contact?.phoneNumber) return contact.phoneNumber;
    const digits = rawNumber.replace(/\D/g, '');
    if (digits.length === 10) {
      return `+91 ${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
    }
    return rawNumber;
  }, [contact, rawNumber]);

  // Precedence: saved local contact nickname > server profile name > formatted number
  const displayName = contact?.name || serverProfile?.displayName || formattedNumber;
  const statusQuote = contact?.about || contact?.status || serverProfile?.about || 'Available on Voxora';

  // Copy phone number
  const handleCopyNumber = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(formattedNumber);
      setIsCopied(true);
      showToast(`Copied ${formattedNumber} to clipboard`);
      setTimeout(() => {
        setIsCopied(false);
      }, 2000);
    } catch {
      showToast('Copied to clipboard');
    }
  }, [formattedNumber, showToast]);

  // Navigate to Individual Chat
  const handleMessagePress = useCallback(() => {
    router.navigate({
      pathname: '/chats/[number]',
      params: {
        number: formattedNumber || rawNumber,
      },
    });
  }, [router, formattedNumber, rawNumber]);

  // Voice & Video Call Handlers
  const handleVoiceCallPress = useCallback(() => {
    const num = rawNumber || formattedNumber;
    if (num) {
      callManager.startCall(num, 'voice');
    }
  }, [rawNumber, formattedNumber]);

  const handleVideoCallPress = useCallback(() => {
    const num = rawNumber || formattedNumber;
    if (num) {
      callManager.startCall(num, 'video');
    }
  }, [rawNumber, formattedNumber]);

  // Share Contact Card
  const handleShareContact = useCallback(async () => {
    setIsOverflowMenuVisible(false);
    try {
      await Share.share({
        message: `Voxora Contact: ${displayName} (${formattedNumber})`,
      });
    } catch {
      // User cancelled
    }
  }, [displayName, formattedNumber]);

  // Save updated contact nickname
  const handleSaveName = useCallback(async () => {
    if (!editedName.trim()) return;
    await contactsRepository.updateContactName(rawNumber, editedName.trim());
    setIsEditNameModalVisible(false);
    showToast(`Contact name updated to "${editedName.trim()}"`);
  }, [rawNumber, editedName, showToast]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/contacts');
    }
  }, [router]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isOverflowMenuVisible) {
        setIsOverflowMenuVisible(false);
        return true;
      }
      if (isEditNameModalVisible) {
        setIsEditNameModalVisible(false);
        return true;
      }
      if (isBlockDialogVisible) {
        setIsBlockDialogVisible(false);
        return true;
      }
      if (isRemoveDialogVisible) {
        setIsRemoveDialogVisible(false);
        return true;
      }
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [
    isOverflowMenuVisible,
    isEditNameModalVisible,
    isBlockDialogVisible,
    isRemoveDialogVisible,
    handleBack,
  ]);

  // Confirm delete contact
  const handleConfirmRemove = useCallback(async () => {
    setIsRemoveDialogVisible(false);
    await contactsRepository.deleteContact(rawNumber);
    showToast(`Removed ${displayName} from contacts`);
    setTimeout(() => {
      handleBack();
    }, 400);
  }, [rawNumber, displayName, handleBack, showToast]);

  // Confirm block / unblock contact
  const handleConfirmBlockToggle = useCallback(async () => {
    setIsBlockDialogVisible(false);
    if (isBlocked) {
      await blockedRepository.unblock(rawNumber);
      setIsBlocked(false);
      showToast(`Unblocked ${displayName}`);
    } else {
      await blockedRepository.block(rawNumber);
      setIsBlocked(true);
      showToast(`${displayName} has been blocked`);
    }
  }, [isBlocked, rawNumber, displayName, showToast]);

  return (
    <Screen>
      {/* ------------------------------------------------------------- */}
      {/* APP BAR / TOP HEADER */}
      {/* ------------------------------------------------------------- */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
          Contact Info
        </Text>

        <View style={styles.headerRightActions}>
          <TouchableOpacity
            onPress={() => setIsOverflowMenuVisible((prev) => !prev)}
            style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            activeOpacity={0.7}
            aria-label="More Options"
          >
            <Ionicons name="ellipsis-vertical" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollBody, { paddingHorizontal: spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ------------------------------------------------------------- */}
        {/* HERO PROFILE INFO: Avatar, Badge, Name, Monospace Number, Bio */}
        {/* ------------------------------------------------------------- */}
        <View style={styles.heroSection}>
          {/* Large Avatar with Verified Registry Badge */}
          <View style={styles.avatarContainer}>
            <Avatar
              name={displayName}
              imageUri={contact?.avatarUri}
              avatarKind={contact?.avatarKind || serverProfile?.avatar?.kind}
              avatarValue={contact?.avatarValue || serverProfile?.avatar?.value}
              size={84}
            />

            {/* Verified Registry Match Badge */}
            <View
              style={[
                styles.verifiedOverlayBadge,
                {
                  backgroundColor: '#10B981',
                  borderColor: colors.bg,
                },
              ]}
            >
              <Ionicons name="checkmark" size={13} color="#FFFFFF" />
            </View>
          </View>

          {/* Contact Name & Edit Icon */}
          <TouchableOpacity
            onPress={() => setIsEditNameModalVisible(true)}
            style={styles.nameRow}
            activeOpacity={0.7}
          >
            <Text style={[styles.contactName, { color: colors.text }]}>{displayName}</Text>
            <View style={[styles.editIconPill, { backgroundColor: colors.subtle }]}>
              <Ionicons name="pencil-outline" size={13} color={colors.secondary} />
            </View>
          </TouchableOpacity>

          {/* Primary Voxora Identity Number */}
          <Text style={[styles.heroNumber, { color: colors.secondary, fontFamily: monoFont }]}>
            {formattedNumber}
          </Text>

          {/* Blocked Pill Warning */}
          {isBlocked ? (
            <View style={[styles.blockedPill, { backgroundColor: 'rgba(244, 63, 94, 0.12)' }]}>
              <Ionicons name="ban" size={12} color="#F43F5E" style={{ marginRight: 5 }} />
              <Text style={styles.blockedPillText}>Blocked Contact</Text>
            </View>
          ) : (
            /* Bio / Status Quote Pill */
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={[styles.statusDot, { backgroundColor: '#10B981' }]} />
              <Text style={[styles.statusText, { color: colors.secondary }]}>
                "{statusQuote}"
              </Text>
            </View>
          )}
        </View>

        {/* ------------------------------------------------------------- */}
        {/* PRIMARY 3-COLUMN ACTION BUTTONS: Message, Voice, Video        */}
        {/* ------------------------------------------------------------- */}
        <View style={styles.actionsGrid}>
          {/* 1. Message (Primary Terracotta Filled) */}
          <TouchableOpacity
            onPress={handleMessagePress}
            style={[styles.primaryActionCard, { backgroundColor: colors.accent }]}
            activeOpacity={0.85}
          >
            <Ionicons name="chatbubble" size={20} color="#FFFFFF" style={{ marginBottom: 6 }} />
            <Text style={styles.primaryActionText}>Message</Text>
          </TouchableOpacity>

          {/* 2. Voice Call (Surface Outline) */}
          <TouchableOpacity
            onPress={handleVoiceCallPress}
            style={[
              styles.secondaryActionCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            activeOpacity={0.75}
          >
            <Ionicons name="call-outline" size={20} color={colors.text} style={{ marginBottom: 6 }} />
            <Text style={[styles.secondaryActionText, { color: colors.text }]}>Voice Call</Text>
          </TouchableOpacity>

          {/* 3. Video Call (Surface Outline) */}
          <TouchableOpacity
            onPress={handleVideoCallPress}
            style={[
              styles.secondaryActionCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            activeOpacity={0.75}
          >
            <Ionicons name="videocam-outline" size={20} color={colors.text} style={{ marginBottom: 6 }} />
            <Text style={[styles.secondaryActionText, { color: colors.text }]}>Video Call</Text>
          </TouchableOpacity>
        </View>

        {/* ------------------------------------------------------------- */}
        {/* CONTACT INFORMATION DETAILED CARD                             */}
        {/* ------------------------------------------------------------- */}
        <View
          style={[
            styles.infoCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.xl,
            },
          ]}
        >
          <Text style={[styles.cardSectionLabel, { color: colors.secondary }]}>
            CONTACT INFORMATION
          </Text>

          {/* Row 1: Voxora Number & Copy CTA */}
          <View style={styles.infoRow}>
            <View>
              <Text style={[styles.fieldLabel, { color: colors.secondary }]}>Voxora Number</Text>
              <Text style={[styles.fieldValue, { color: colors.text, fontFamily: monoFont }]}>
                {formattedNumber}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleCopyNumber}
              style={[styles.copyBtn, { backgroundColor: colors.subtle, borderColor: colors.border }]}
              activeOpacity={0.7}
            >
              <Ionicons
                name={isCopied ? 'checkmark' : 'copy-outline'}
                size={13}
                color={isCopied ? '#10B981' : colors.text}
                style={{ marginRight: 4 }}
              />
              <Text style={[styles.copyBtnText, { color: isCopied ? '#10B981' : colors.text }]}>
                {isCopied ? 'Copied!' : 'Copy'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Row 2: Status */}
          <View style={styles.infoRowNoBtn}>
            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>Status</Text>
            <Text style={[styles.fieldValueText, { color: colors.text }]}>
              {contact?.status || 'Designing quiet interfaces'}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Row 3: Added to Contacts */}
          <View style={styles.infoRow}>
            <View>
              <Text style={[styles.fieldLabel, { color: colors.secondary }]}>Added to Contacts</Text>
              <Text style={[styles.fieldValueText, { color: colors.text, marginTop: 2 }]}>
                {contact ? 'Saved in Directory' : 'Unsaved Contact'}
              </Text>
            </View>

            <View style={[styles.localTag, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
              <Text style={[styles.localTagText, { color: colors.secondary }]}>Stored Locally</Text>
            </View>
          </View>
        </View>

        {/* ------------------------------------------------------------- */}
        {/* SHARED MEDIA CARD                                             */}
        {/* ------------------------------------------------------------- */}
        <TouchableOpacity
          onPress={() => router.push(`/chats/shared-media?number=${encodeURIComponent(rawNumber)}`)}
          style={[
            styles.infoCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.xl,
              marginTop: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 14,
            },
          ]}
          activeOpacity={0.75}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <View
              style={[
                styles.privacyIconWrap,
                {
                  backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  marginRight: 12,
                },
              ]}
            >
              <Ionicons name="images-outline" size={19} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Shared Media</Text>
              <Text style={{ fontSize: 11, color: colors.secondary, marginTop: 2 }}>
                Photos, videos, and documents
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
        </TouchableOpacity>

        {/* ------------------------------------------------------------- */}
        {/* PRIVACY & ENCRYPTION BANNER                                   */}
        {/* ------------------------------------------------------------- */}
        <View
          style={[
            styles.privacyBanner,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.xl,
            },
          ]}
        >
          <View
            style={[
              styles.privacyIconWrap,
              {
                backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
              },
            ]}
          >
            <Ionicons name="lock-closed" size={16} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.privacyTitle, { color: colors.text }]}>Private by design</Text>
            <Text style={[styles.privacyDesc, { color: colors.secondary }]}>
              Your conversations with this contact are protected by Voxora's private communication system.
              Messages and calls are private between you and this contact.
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* ------------------------------------------------------------- */}
      {/* OVERFLOW DROPDOWN MENU MODAL                                  */}
      {/* ------------------------------------------------------------- */}
      {isOverflowMenuVisible ? (
        <TouchableOpacity
          style={styles.overflowMenuBackdrop}
          activeOpacity={1}
          onPress={() => setIsOverflowMenuVisible(false)}
        >
          <View
            style={[
              styles.overflowMenuBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            {/* Edit Name */}
            <TouchableOpacity
              onPress={() => {
                setIsOverflowMenuVisible(false);
                setIsEditNameModalVisible(true);
              }}
              style={styles.overflowItem}
              activeOpacity={0.7}
            >
              <Ionicons name="pencil-outline" size={16} color={colors.secondary} style={{ marginRight: 10 }} />
              <Text style={[styles.overflowItemText, { color: colors.text }]}>Edit Contact Name</Text>
            </TouchableOpacity>

            {/* Share Contact */}
            <TouchableOpacity
              onPress={handleShareContact}
              style={styles.overflowItem}
              activeOpacity={0.7}
            >
              <Ionicons name="share-social-outline" size={16} color={colors.secondary} style={{ marginRight: 10 }} />
              <Text style={[styles.overflowItemText, { color: colors.text }]}>Share Contact</Text>
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.border, marginVertical: 4 }]} />

            {/* Remove Contact */}
            <TouchableOpacity
              onPress={() => {
                setIsOverflowMenuVisible(false);
                setIsRemoveDialogVisible(true);
              }}
              style={styles.overflowItem}
              activeOpacity={0.7}
            >
              <Ionicons name="trash-outline" size={16} color="#F43F5E" style={{ marginRight: 10 }} />
              <Text style={[styles.overflowItemText, { color: '#F43F5E' }]}>Remove Contact</Text>
            </TouchableOpacity>

            {/* Block / Unblock Contact */}
            <TouchableOpacity
              onPress={() => {
                setIsOverflowMenuVisible(false);
                setIsBlockDialogVisible(true);
              }}
              style={styles.overflowItem}
              activeOpacity={0.7}
            >
              <Ionicons name="ban-outline" size={16} color="#F43F5E" style={{ marginRight: 10 }} />
              <Text style={[styles.overflowItemText, { color: '#F43F5E' }]}>
                {isBlocked ? 'Unblock Contact' : 'Block Contact'}
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      ) : null}

      {/* ------------------------------------------------------------- */}
      {/* EDIT CONTACT NAME MODAL                                       */}
      {/* ------------------------------------------------------------- */}
      <Modal
        visible={isEditNameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsEditNameModalVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: colors.text }]}>Edit Contact Name</Text>
            <Text style={[styles.dialogSub, { color: colors.secondary }]}>
              Customize how this contact appears on your local device.
            </Text>

            <TextInput
              value={editedName}
              onChangeText={setEditedName}
              placeholder="Contact Name"
              placeholderTextColor={colors.secondary}
              autoFocus
              style={[
                styles.editNameInput,
                {
                  color: colors.text,
                  backgroundColor: colors.bg,
                  borderColor: colors.border,
                },
              ]}
            />

            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setIsEditNameModalVisible(false)}
                style={[styles.dialogCancelBtn, { borderColor: colors.border, backgroundColor: colors.subtle }]}
              >
                <Text style={[styles.dialogCancelText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSaveName}
                style={[styles.dialogConfirmBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={styles.dialogConfirmText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ------------------------------------------------------------- */}
      {/* REMOVE CONTACT CONFIRMATION MODAL                             */}
      {/* ------------------------------------------------------------- */}
      <Modal
        visible={isRemoveDialogVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRemoveDialogVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.warnIconWrap, { backgroundColor: 'rgba(244, 63, 94, 0.12)' }]}>
              <Ionicons name="trash-outline" size={24} color="#F43F5E" />
            </View>

            <Text style={[styles.dialogTitle, { color: colors.text }]}>Remove {displayName}?</Text>
            <Text style={[styles.dialogSub, { color: colors.secondary }]}>
              This contact will be deleted from your local device contacts. Conversation history will be safely preserved.
            </Text>

            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setIsRemoveDialogVisible(false)}
                style={[styles.dialogCancelBtn, { borderColor: colors.border, backgroundColor: colors.subtle }]}
              >
                <Text style={[styles.dialogCancelText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleConfirmRemove}
                style={[styles.dialogConfirmBtn, { backgroundColor: '#E11D48' }]}
              >
                <Text style={styles.dialogConfirmText}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ------------------------------------------------------------- */}
      {/* BLOCK CONTACT CONFIRMATION MODAL                              */}
      {/* ------------------------------------------------------------- */}
      <Modal
        visible={isBlockDialogVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsBlockDialogVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.warnIconWrap, { backgroundColor: 'rgba(244, 63, 94, 0.12)' }]}>
              <Ionicons name="ban-outline" size={24} color="#F43F5E" />
            </View>

            <Text style={[styles.dialogTitle, { color: colors.text }]}>
              {isBlocked ? `Unblock ${displayName}?` : `Block ${displayName}?`}
            </Text>
            <Text style={[styles.dialogSub, { color: colors.secondary }]}>
              {isBlocked
                ? 'This contact will be able to message and call you again.'
                : 'Blocked contacts will not be able to call you or send messages. They will not be notified.'}
            </Text>

            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setIsBlockDialogVisible(false)}
                style={[styles.dialogCancelBtn, { borderColor: colors.border, backgroundColor: colors.subtle }]}
              >
                <Text style={[styles.dialogCancelText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleConfirmBlockToggle}
                style={[styles.dialogConfirmBtn, { backgroundColor: isBlocked ? colors.accent : '#E11D48' }]}
              >
                <Text style={styles.dialogConfirmText}>
                  {isBlocked ? 'Unblock' : 'Block Contact'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ------------------------------------------------------------- */}
      {/* TOAST OVERLAY                                                 */}
      {/* ------------------------------------------------------------- */}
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
            <View style={[styles.toastDot, { backgroundColor: colors.accent }]} />
            <Text style={[styles.toastText, { color: colors.text }]}>{toastMessage}</Text>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scrollBody: {
    paddingTop: 16,
    paddingBottom: 40,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 14,
  },
  largeAvatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
  },
  largeAvatarText: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '700',
  },
  verifiedOverlayBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  contactName: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  editIconPill: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroNumber: {
    fontSize: 13,
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  statusText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  blockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  blockedPillText: {
    color: '#F43F5E',
    fontSize: 12,
    fontWeight: '700',
  },
  actionsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  primaryActionCard: {
    flex: 1,
    height: 72,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryActionCard: {
    flex: 1,
    height: 72,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  infoCard: {
    padding: 16,
    borderWidth: 1,
    marginBottom: 16,
  },
  cardSectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  infoRowNoBtn: {
    paddingVertical: 6,
  },
  fieldLabel: {
    fontSize: 11,
    marginBottom: 3,
  },
  fieldValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  fieldValueText: {
    fontSize: 13,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  copyBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    marginVertical: 10,
    opacity: 0.7,
  },
  localTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  localTagText: {
    fontSize: 10.5,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderWidth: 1,
  },
  privacyIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  privacyTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 3,
  },
  privacyDesc: {
    fontSize: 11,
    lineHeight: 16,
  },
  overflowMenuBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99,
  },
  overflowMenuBox: {
    position: 'absolute',
    top: 56,
    right: 16,
    width: 190,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
  },
  overflowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  overflowItemText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  warnIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dialogTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  dialogSub: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 16,
  },
  editNameInput: {
    width: '100%',
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
    marginBottom: 16,
  },
  dialogActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  dialogCancelBtn: {
    flex: 1,
    minHeight: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  dialogConfirmBtn: {
    flex: 1,
    minHeight: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogConfirmText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  toastWrap: {
    position: 'absolute',
    bottom: 24,
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  toastDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 8,
  },
  toastText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
