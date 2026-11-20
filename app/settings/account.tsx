import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Modal,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Paths, File, Directory } from 'expo-file-system';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import { SecureSession, SecureStorage } from '../../src/services';
import { AccountApi, AccountDetails } from '../../src/services/api/account';
import { wsClient } from '../../src/services/websocket/client';
import { notificationService } from '../../src/services';
import { resetDatabase } from '../../src/database/db';

export default function AccountManagementScreen() {
  const router = useRouter();
  const { colors, spacing, isDark } = useTheme();

  const [account, setAccount] = useState<AccountDetails | null>(null);
  const [sessionNumber, setSessionNumber] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  // Logout Modal State
  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);
  const [eraseLocalOnLogout, setEraseLocalOnLogout] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Delete Account Double Confirmation Modals
  const [isDeleteModal1Visible, setIsDeleteModal1Visible] = useState(false);
  const [isDeleteModal2Visible, setIsDeleteModal2Visible] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  const loadAccountDetails = useCallback(async () => {
    setIsLoading(true);
    try {
      const session = await SecureSession.getSession();
      if (session) {
        setSessionNumber(session.number);
      }
      const data = await AccountApi.getAccount();
      setAccount(data);
    } catch {
      // In offline / fallback mode, use session
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccountDetails();
  }, [loadAccountDetails]);

  const formattedNumber = useMemo(() => {
    const raw = account?.number || sessionNumber;
    const clean = raw.replace(/\D/g, '');
    if (clean.length === 10) {
      return `+91 ${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
    }
    return raw || '+91 8400 123456';
  }, [account, sessionNumber]);

  const formattedRegDate = useMemo(() => {
    if (!account?.registeredAt) return 'Active';
    try {
      const d = new Date(account.registeredAt);
      return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return 'Active';
    }
  }, [account]);

  const handleCopyNumber = useCallback(async () => {
    await Clipboard.setStringAsync(formattedNumber);
    showToast('Voxora number copied');
  }, [formattedNumber, showToast]);

  // Execute Logout
  const handleExecuteLogout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      // 1. Revoke refresh token and clear FCM push token server-side
      await AccountApi.logout();

      // 2. Disconnect WebSocket transport
      wsClient.disconnect();

      // 3. Cancel active notifications
      await notificationService.cancelAllNotifications();

      // 4. Erase local data if requested
      if (eraseLocalOnLogout) {
        await resetDatabase();
        if (Platform.OS !== 'web') {
          try {
            const items = Paths.cache.list();
            for (const item of items) {
              try { item.delete(); } catch {}
            }
          } catch {}
        }
      }

      // 5. Clear session credentials
      await SecureSession.clearSession();
      await SecureStorage.removeItem('display_name');
      await SecureStorage.removeItem('profile_status');
      await SecureStorage.removeItem('avatar_uri');

      setIsLogoutModalVisible(false);
      router.replace('/onboarding/welcome');
    } catch {
      Alert.alert('Logout Error', 'An error occurred during sign out. You will still be signed out on this device.', [
        {
          text: 'OK',
          onPress: async () => {
            await SecureSession.clearSession();
            router.replace('/onboarding/welcome');
          },
        },
      ]);
    } finally {
      setIsLoggingOut(false);
    }
  }, [eraseLocalOnLogout, router]);

  // Delete Account
  const handleExecuteDeleteAccount = useCallback(async () => {
    setIsDeletingAccount(true);
    try {
      // 1. Delete and retire account on backend in single transaction
      await AccountApi.deleteAccount();

      // 2. Disconnect WebSocket
      wsClient.disconnect();

      // 3. Cancel notifications
      await notificationService.cancelAllNotifications();

      // 4. Wipe local SQLite DB completely
      await resetDatabase();

      // 5. Clear files
      if (Platform.OS !== 'web') {
        try {
          const cacheItems = Paths.cache.list();
          for (const item of cacheItems) {
            try { item.delete(); } catch {}
          }
          const docItems = Paths.document.list();
          for (const item of docItems) {
            try { item.delete(); } catch {}
          }
        } catch {}
      }

      // 6. Clear secure credentials
      await SecureSession.clearSession();
      await SecureStorage.removeItem('display_name');
      await SecureStorage.removeItem('profile_status');
      await SecureStorage.removeItem('avatar_uri');

      setIsDeleteModal2Visible(false);
      router.replace('/onboarding/welcome');
    } catch {
      Alert.alert('Deletion Failed', 'Unable to delete account on server. Please check your connection and try again.');
    } finally {
      setIsDeletingAccount(false);
    }
  }, [router]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* ----------------------------------------------------------- */}
      {/* HEADER                                                      */}
      {/* ----------------------------------------------------------- */}
      <View style={[styles.header, { borderBottomColor: 'transparent' }]}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/settings');
          }}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>Account Management</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ----------------------------------------------------------- */}
        {/* EDITORIAL HEADING                                           */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.titleSection}>
          <Text style={[styles.mainHeading, { color: colors.text }]}>
            Your identity, <Text style={{ color: colors.accent }}>secured.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Manage your registered number, session lifecycle, and account deletion.
          </Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* ACCOUNT IDENTITY CARD                                       */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.identityCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.identityRow}>
            <View style={styles.identityLeft}>
              <View style={[styles.identityIconWrap, { backgroundColor: 'rgba(217, 119, 87, 0.12)' }]}>
                <Ionicons name="key" size={20} color={colors.accent} />
              </View>
              <View>
                <Text style={[styles.identityLabel, { color: colors.secondary }]}>VOXORA NUMBER</Text>
                <Text style={[styles.identityNumber, { color: colors.text }]}>{formattedNumber}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={handleCopyNumber} style={styles.copyBtn} activeOpacity={0.6}>
              <Ionicons name="copy-outline" size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Registration Date */}
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>Registered Since</Text>
            {isLoading ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Text style={[styles.infoValue, { color: colors.text }]}>{formattedRegDate}</Text>
            )}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Account Status */}
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>Account Status</Text>
            <View style={[styles.statusBadge, { backgroundColor: 'rgba(16, 185, 129, 0.12)' }]}>
              <View style={[styles.statusDot, { backgroundColor: '#10B981' }]} />
              <Text style={[styles.statusText, { color: '#10B981' }]}>Verified & Active</Text>
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 1: SESSION ACTIONS                                  */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>SESSION ACTIONS</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {/* Log Out */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => setIsLogoutModalVisible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.actionRowLeft}>
                <Ionicons name="log-out-outline" size={20} color="#F43F5E" style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: '#F43F5E' }]}>Log Out</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Revoke tokens and sign out from this device.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2: DANGER ZONE                                      */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: '#F43F5E' }]}>DANGER ZONE</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: 'rgba(244, 63, 94, 0.3)' },
            ]}
          >
            {/* Delete Account */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => setIsDeleteModal1Visible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.actionRowLeft}>
                <Ionicons name="trash-outline" size={20} color="#F43F5E" style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: '#F43F5E' }]}>Delete Account</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Permanently retire your Voxora number and delete all cloud and device records.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#F43F5E" />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* RETIREMENT NOTICE                                           */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.noticeCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.noticeHeader}>
            <Ionicons name="shield-checkmark" size={18} color={colors.accent} />
            <Text style={[styles.noticeTitle, { color: colors.text }]}>Number Retirement Guarantee</Text>
          </View>
          <Text style={[styles.noticeBody, { color: colors.secondary }]}>
            When an account is deleted, the Voxora number is permanently marked as retired in our atomic registry. It can never be reassigned, reserved, or claimed by any user again.
          </Text>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ----------------------------------------------------------- */}
      {/* LOGOUT MODAL: KEEP VS ERASE LOCAL DATA                      */}
      {/* ----------------------------------------------------------- */}
      {isLogoutModalVisible ? (
        <Modal
          transparent
          animationType="fade"
          visible={isLogoutModalVisible}
          onRequestClose={() => {
            if (!isLoggingOut) setIsLogoutModalVisible(false);
          }}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalIconCircle, { backgroundColor: 'rgba(244, 63, 94, 0.12)' }]}>
                <Ionicons name="log-out" size={24} color="#F43F5E" />
              </View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Log out of Voxora?</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                Your cloud refresh token will be revoked and push notifications unregistered.
              </Text>

              {/* Erase Local Data Toggle */}
              <TouchableOpacity
                style={[
                  styles.optionBox,
                  {
                    borderColor: eraseLocalOnLogout ? colors.accent : colors.border,
                    backgroundColor: eraseLocalOnLogout ? (isDark ? 'rgba(217, 119, 87, 0.1)' : 'rgba(217, 119, 87, 0.05)') : 'transparent',
                  },
                ]}
                onPress={() => setEraseLocalOnLogout(!eraseLocalOnLogout)}
                activeOpacity={0.8}
              >
                <View style={styles.optionBoxLeft}>
                  <Ionicons
                    name={eraseLocalOnLogout ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={eraseLocalOnLogout ? colors.accent : colors.secondary}
                    style={{ marginRight: 10 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionBoxTitle, { color: colors.text }]}>Erase local data on this phone</Text>
                    <Text style={[styles.optionBoxSub, { color: colors.secondary }]}>
                      {eraseLocalOnLogout
                        ? 'Conversations and cache will be erased. You must scan your backup keys to restore.'
                        : 'Conversations are safely preserved in encrypted local storage for when you sign back in.'}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>

              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsLogoutModalVisible(false)}
                  disabled={isLoggingOut}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalActionBtn, { backgroundColor: '#F43F5E', opacity: isLoggingOut ? 0.7 : 1 }]}
                  onPress={handleExecuteLogout}
                  disabled={isLoggingOut}
                  activeOpacity={0.8}
                >
                  {isLoggingOut ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalActionText}>Log Out</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* DELETE ACCOUNT MODAL 1: INITIAL WARNING                     */}
      {/* ----------------------------------------------------------- */}
      {isDeleteModal1Visible ? (
        <Modal
          transparent
          animationType="fade"
          visible={isDeleteModal1Visible}
          onRequestClose={() => setIsDeleteModal1Visible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalIconCircle, { backgroundColor: 'rgba(244, 63, 94, 0.15)' }]}>
                <Ionicons name="warning" size={24} color="#F43F5E" />
              </View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Delete this Voxora account?</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                This will permanently delete your identity. Your Voxora number ({formattedNumber}) will be retired forever and cannot be registered again.
              </Text>
              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsDeleteModal1Visible(false)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalActionBtn, { backgroundColor: '#F43F5E' }]}
                  onPress={() => {
                    setIsDeleteModal1Visible(false);
                    setTimeout(() => setIsDeleteModal2Visible(true), 150);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalActionText}>Continue</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* DELETE ACCOUNT MODAL 2: FINAL CONFIRMATION                  */}
      {/* ----------------------------------------------------------- */}
      {isDeleteModal2Visible ? (
        <Modal
          transparent
          animationType="fade"
          visible={isDeleteModal2Visible}
          onRequestClose={() => {
            if (!isDeletingAccount) setIsDeleteModal2Visible(false);
          }}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalIconCircle, { backgroundColor: 'rgba(244, 63, 94, 0.25)' }]}>
                <Ionicons name="skull" size={24} color="#F43F5E" />
              </View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Final Confirmation</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                Are you completely certain? All cloud sessions, message queues, and on-device messages will be permanently obliterated.
              </Text>
              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsDeleteModal2Visible(false)}
                  disabled={isDeletingAccount}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalActionBtn, { backgroundColor: '#F43F5E', opacity: isDeletingAccount ? 0.7 : 1 }]}
                  onPress={handleExecuteDeleteAccount}
                  disabled={isDeletingAccount}
                  activeOpacity={0.8}
                >
                  {isDeletingAccount ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalActionText}>Delete Account</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* TOAST NOTIFICATION OVERLAY                                  */}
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
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  headerSpacer: {
    width: 38,
  },
  scrollContent: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  titleSection: {
    marginBottom: 20,
  },
  mainHeading: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  identityCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 24,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  identityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  identityIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  identityLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  identityNumber: {
    fontSize: 16,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
  },
  copyBtn: {
    padding: 8,
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sectionWrap: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  cardGroup: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  actionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 12,
  },
  rowIcon: {
    marginRight: 14,
  },
  switchTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 2,
  },
  rowSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  noticeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginTop: 8,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  noticeBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  modalIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  modalBody: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  optionBox: {
    width: '100%',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 18,
  },
  optionBoxLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  optionBoxTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  optionBoxSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalActionBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActionText: {
    color: '#FFFFFF',
    fontSize: 13,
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
