import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Modal,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, VoxoraLogo } from '../../src/components';
import { useTheme } from '../../src/theme';
import { blockedRepository, BlockedContactItem } from '../../src/database/repositories/blockedRepository';

export default function BlockedContactsScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, isDark, setMode } = useTheme();

  const [blockedList, setBlockedList] = useState<BlockedContactItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Selected contact for Action Sheet & Unblock Dialog
  const [selectedContact, setSelectedContact] = useState<BlockedContactItem | null>(null);
  const [isActionMenuVisible, setIsActionMenuVisible] = useState(false);
  const [isUnblockConfirmVisible, setIsUnblockConfirmVisible] = useState(false);
  const [isUnblocking, setIsUnblocking] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  const toggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  const loadBlockedContacts = useCallback(async () => {
    setIsLoading(true);
    setHasError(false);
    try {
      // Sync from server first to merge server-side blocks
      await blockedRepository.syncWithServer().catch(() => {});
      const list = await blockedRepository.getBlockedDetails();
      setBlockedList(list);
    } catch {
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBlockedContacts();
    const unsubscribe = blockedRepository.subscribe(async () => {
      const list = await blockedRepository.getBlockedDetails();
      setBlockedList(list);
    });
    return unsubscribe;
  }, [loadBlockedContacts]);

  const handleOpenActionMenu = useCallback((contact: BlockedContactItem) => {
    setSelectedContact(contact);
    setIsActionMenuVisible(true);
  }, []);

  const handlePromptUnblock = useCallback(() => {
    setIsActionMenuVisible(false);
    setTimeout(() => {
      setIsUnblockConfirmVisible(true);
    }, 150);
  }, []);

  const handleConfirmUnblock = useCallback(async () => {
    if (!selectedContact) return;
    setIsUnblocking(true);

    try {
      // Calls DELETE /v1/blocks/:number. Throws if backend call fails.
      await blockedRepository.unblock(selectedContact.phoneNumber);
      setIsUnblockConfirmVisible(false);
      showToast(`${selectedContact.name} unblocked`);
      setSelectedContact(null);
    } catch {
      // Keep local state consistent on failure
      Alert.alert(
        'Unblock Failed',
        'Could not unblock contact on the server. Please check your connection and try again.'
      );
    } finally {
      setIsUnblocking(false);
    }
  }, [selectedContact, showToast]);

  const handleViewContact = useCallback(() => {
    if (!selectedContact) return;
    setIsActionMenuVisible(false);
    router.push({
      pathname: '/(tabs)/contacts/[number]',
      params: { number: selectedContact.phoneNumber },
    });
  }, [selectedContact, router]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* ----------------------------------------------------------- */}
      {/* HEADER: BACK + TITLE + THEME TOGGLE                         */}
      {/* ----------------------------------------------------------- */}
      <View style={[styles.header, { borderBottomColor: 'transparent' }]}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/settings');
          }}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Go Back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>Blocked Contacts</Text>

        <TouchableOpacity
          onPress={toggleTheme}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Toggle Theme"
        >
          <Ionicons
            name={isDark ? 'sunny-outline' : 'moon-outline'}
            size={18}
            color={colors.text}
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ----------------------------------------------------------- */}
        {/* EDITORIAL TITLE SECTION                                     */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.titleSection}>
          <Text style={[styles.mainTitle, { color: colors.text }]}>
            Your boundaries, <Text style={{ color: colors.accent }}>your space.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Manage the people you've blocked on Voxora.
          </Text>

          {/* Blocked Count Badge */}
          <View style={styles.countBadgeWrap}>
            <View
              style={[
                styles.countBadge,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.countBadgeNum, { color: colors.text }]}>{blockedList.length}</Text>
              <Text style={[styles.countBadgeText, { color: colors.secondary }]}>
                {blockedList.length === 1 ? 'blocked contact' : 'blocked contacts'}
              </Text>
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* STATES: LOADING / ERROR / EMPTY / LIST                      */}
        {/* ----------------------------------------------------------- */}
        {isLoading ? (
          <View style={styles.stateCenter}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={[styles.stateText, { color: colors.secondary }]}>
              Syncing blocked contacts...
            </Text>
          </View>
        ) : hasError ? (
          <View
            style={[
              styles.errorCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={32} color="#F43F5E" style={{ marginBottom: 8 }} />
            <Text style={[styles.errorCardTitle, { color: colors.text }]}>Failed to load blocked contacts</Text>
            <Text style={[styles.errorCardBody, { color: colors.secondary }]}>
              Unable to reach server or read local storage.
            </Text>
            <TouchableOpacity
              style={[styles.retryBtn, { backgroundColor: colors.accent }]}
              onPress={loadBlockedContacts}
              activeOpacity={0.8}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : blockedList.length === 0 ? (
          /* Empty State */
          <View
            style={[
              styles.emptyStateContainer,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.emptyIconCircle, { backgroundColor: 'rgba(217, 119, 87, 0.12)' }]}>
              <Ionicons name="shield-checkmark-outline" size={32} color={colors.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No blocked contacts</Text>
            <Text style={[styles.emptySubtitle, { color: colors.secondary }]}>
              People you block will appear here. You can manage or unblock them whenever you want.
            </Text>
          </View>
        ) : (
          /* Active List Card */
          <View
            style={[
              styles.listCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            {blockedList.map((item, idx) => (
              <React.Fragment key={item.phoneNumber}>
                {idx > 0 ? (
                  <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
                ) : null}

                <View style={styles.contactItemRow}>
                  <TouchableOpacity
                    style={styles.contactItemLeft}
                    onPress={() => {
                      setSelectedContact(item);
                      handleViewContact();
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.itemAvatar, { backgroundColor: colors.accent }]}>
                      <Text style={styles.itemAvatarText}>{item.avatarInitials || 'VU'}</Text>
                    </View>
                    <View style={styles.itemTextCol}>
                      <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.itemNumber, { color: colors.secondary }]} numberOfLines={1}>
                        {item.phoneNumber}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {/* Three-dot Options Trigger */}
                  <TouchableOpacity
                    onPress={() => handleOpenActionMenu(item)}
                    style={styles.optionsBtn}
                    activeOpacity={0.7}
                    aria-label="Contact options"
                  >
                    <Ionicons name="ellipsis-vertical" size={18} color={colors.secondary} />
                  </TouchableOpacity>
                </View>
              </React.Fragment>
            ))}
          </View>
        )}

        {/* ----------------------------------------------------------- */}
        {/* BOTTOM PRIVACY INFO CARD                                    */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.privacyCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons
            name="shield-outline"
            size={18}
            color={colors.accent}
            style={{ marginRight: 12, marginTop: 1 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.privacyCardTitle, { color: colors.text }]}>You're in control.</Text>
            <Text style={[styles.privacyCardBody, { color: colors.secondary }]}>
              Blocked contacts cannot initiate conversations or calls with you through Voxora.
            </Text>
          </View>
        </View>

        {/* Signature Voxora Logo & Build Identifier */}
        <View style={styles.footerBranding}>
          <VoxoraLogo size={16} animated={false} />
          <Text style={[styles.footerText, { color: colors.secondary }]}>VOXORA 2.4.1</Text>
        </View>
      </ScrollView>

      {/* ----------------------------------------------------------- */}
      {/* POPUP ACTION MENU (BOTTOM SHEET)                            */}
      {/* ----------------------------------------------------------- */}
      {isActionMenuVisible && selectedContact ? (
        <Modal
          transparent
          animationType="fade"
          visible={isActionMenuVisible}
          onRequestClose={() => setIsActionMenuVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setIsActionMenuVisible(false)}
          >
            <View
              style={[
                styles.actionSheetCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />

              <View style={[styles.sheetTargetHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.sheetTargetName, { color: colors.text }]}>{selectedContact.name}</Text>
                <Text style={[styles.sheetTargetNumber, { color: colors.secondary }]}>
                  {selectedContact.phoneNumber}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.sheetActionItem}
                onPress={handleViewContact}
                activeOpacity={0.7}
              >
                <Ionicons name="person-outline" size={18} color={colors.secondary} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.text }]}>View Contact</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sheetActionItem}
                onPress={handlePromptUnblock}
                activeOpacity={0.7}
              >
                <Ionicons name="checkmark-circle-outline" size={18} color={colors.accent} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.accent }]}>Unblock Contact</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.sheetCancelBtn, { borderColor: colors.border }]}
                onPress={() => setIsActionMenuVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={[styles.sheetCancelText, { color: colors.secondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* UNBLOCK CONFIRMATION DIALOG                                 */}
      {/* ----------------------------------------------------------- */}
      {isUnblockConfirmVisible && selectedContact ? (
        <Modal
          transparent
          animationType="fade"
          visible={isUnblockConfirmVisible}
          onRequestClose={() => {
            if (!isUnblocking) {
              setIsUnblockConfirmVisible(false);
            }
          }}
        >
          <View style={styles.confirmBackdrop}>
            <View
              style={[
                styles.confirmCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={[styles.confirmIconCircle, { backgroundColor: 'rgba(217, 119, 87, 0.12)' }]}>
                <Ionicons name="shield-checkmark" size={24} color={colors.accent} />
              </View>

              <Text style={[styles.confirmTitle, { color: colors.text }]}>Unblock this contact?</Text>
              <Text style={[styles.confirmBody, { color: colors.secondary }]}>
                {selectedContact.name} will be able to contact you on Voxora again.
              </Text>

              <View style={styles.confirmActionsRow}>
                <TouchableOpacity
                  style={[styles.confirmCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsUnblockConfirmVisible(false)}
                  disabled={isUnblocking}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.confirmCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.confirmUnblockBtn,
                    { backgroundColor: colors.accent, opacity: isUnblocking ? 0.7 : 1 },
                  ]}
                  onPress={handleConfirmUnblock}
                  disabled={isUnblocking}
                  activeOpacity={0.8}
                >
                  <Text style={styles.confirmUnblockText}>
                    {isUnblocking ? 'Unblocking...' : 'Unblock'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* TOAST OVERLAY                                               */}
      {/* ----------------------------------------------------------- */}
      {toastMessage ? (
        <View style={[styles.toastContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="checkmark-circle" size={16} color="#10B981" style={{ marginRight: 6 }} />
          <Text style={[styles.toastText, { color: colors.text }]}>{toastMessage}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  scrollContent: {
    paddingBottom: 36,
  },
  titleSection: {
    paddingTop: 8,
    paddingBottom: 16,
  },
  mainTitle: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  countBadgeWrap: {
    marginTop: 10,
    flexDirection: 'row',
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  countBadgeNum: {
    fontSize: 12,
    fontWeight: '700',
    marginRight: 4,
  },
  countBadgeText: {
    fontSize: 11.5,
  },
  stateCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  stateText: {
    fontSize: 13,
    marginTop: 10,
  },
  errorCard: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 18,
    borderWidth: 1,
    marginVertical: 16,
  },
  errorCardTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  errorCardBody: {
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyStateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    borderRadius: 20,
    borderWidth: 1,
    marginVertical: 10,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 260,
  },
  listCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    marginVertical: 10,
  },
  contactItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  contactItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  itemAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  itemAvatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  itemTextCol: {
    flex: 1,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemNumber: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  optionsBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowDivider: {
    height: 1,
    marginLeft: 68,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 16,
    marginBottom: 20,
  },
  privacyCardTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  privacyCardBody: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  footerBranding: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingBottom: 16,
    opacity: 0.8,
  },
  footerText: {
    fontSize: 9.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    letterSpacing: 1.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  actionSheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: 20,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetTargetHeader: {
    paddingBottom: 12,
    marginBottom: 8,
    borderBottomWidth: 1,
  },
  sheetTargetName: {
    fontSize: 15,
    fontWeight: '600',
  },
  sheetTargetNumber: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  sheetActionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  sheetActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  sheetCancelBtn: {
    marginTop: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  confirmIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  confirmBody: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 20,
  },
  confirmActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  confirmCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  confirmUnblockBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmUnblockText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  toastContainer: {
    position: 'absolute',
    top: 64,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
    zIndex: 99,
  },
  toastText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
