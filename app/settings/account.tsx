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
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Screen, AppText, AppInput, AppButton } from '../../src/components';
import { showDialog, confirm, strongConfirm } from '../../src/components/feedback';
import { useTheme } from '../../src/theme';
import { SecureSession, AuthApi, accountLifecycle } from '../../src/services';
import { AccountApi, AccountDetails } from '../../src/services/api/account';
import { COMMON_PASSWORDS, extractVoxoraDigits } from '@voxora/shared';

export default function AccountManagementScreen() {
  const router = useRouter();
  const { colors, spacing, isDark, radii } = useTheme();

  const [account, setAccount] = useState<AccountDetails | null>(null);
  const [sessionNumber, setSessionNumber] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  // Logout Dialog State
  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Change Password Modal State (Undesigned)
  const [isPasswordModalVisible, setIsPasswordModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Delete Account Confirmation Modals
  const [isDeleteModal1Visible, setIsDeleteModal1Visible] = useState(false);
  const [isDeleteModal2Visible, setIsDeleteModal2Visible] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2800);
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
      // Offline fallback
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

  // Execute Logout (Keep vs Erase local data)
  const handleExecuteLogout = useCallback(async (eraseData: boolean) => {
    setIsLoggingOut(true);
    try {
      await accountLifecycle.logout({ eraseData });
      setIsLogoutModalVisible(false);
      router.replace('/onboarding/welcome');
    } catch (err: any) {
      showDialog({
        title: 'Logout Error',
        message: 'An error occurred during logout. Local session will be closed.',
        primaryAction: {
          label: 'OK',
          onPress: async () => {
            await accountLifecycle.closeAccount({ eraseData });
            setIsLogoutModalVisible(false);
            router.replace('/onboarding/welcome');
          },
        },
      });
    } finally {
      setIsLoggingOut(false);
    }
  }, [router]);

  const handlePressLogoutAndErase = useCallback(async () => {
    setIsLogoutModalVisible(false);
    const ok = await strongConfirm({
      title: 'Erase All Data and Log Out?',
      message: 'This will permanently delete all messages, media, and keys on this device. Type ERASE to confirm.',
      confirmWord: 'ERASE',
      confirmLabel: 'Erase and Log Out',
      destructive: true,
    });
    if (ok) {
      await handleExecuteLogout(true);
    }
  }, [handleExecuteLogout]);

  // Execute Change Password
  const isLenValid = newPassword.length >= 8 && newPassword.length <= 128;
  const isNotCommon = !COMMON_PASSWORDS.includes(newPassword.toLowerCase().trim());
  const phoneDigits = extractVoxoraDigits(sessionNumber);
  const isNotPhone = phoneDigits.length > 0
    ? newPassword.trim() !== sessionNumber && newPassword.trim() !== phoneDigits
    : true;
  const isMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmitPassword = currentPassword.length > 0 && isLenValid && isNotCommon && isNotPhone && isMatch;

  const handleExecuteChangePassword = async () => {
    if (!canSubmitPassword) {
      setPasswordError('Please satisfy all password rules and ensure passwords match.');
      return;
    }

    setIsChangingPassword(true);
    setPasswordError(null);

    try {
      await AuthApi.changePassword({
        currentPassword,
        newPassword,
      });

      setIsPasswordModalVisible(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password changed successfully. Other sessions revoked.');
    } catch (err: any) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError(err?.message || 'Failed to change password. Please verify current password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Delete Account
  const handleExecuteDeleteAccount = useCallback(async () => {
    setIsDeletingAccount(true);
    try {
      // 1. Delete and retire number on backend atomically
      await AccountApi.deleteAccount();

      // 2. Wipe scoped account database, files, and tokens completely
      await accountLifecycle.closeAccount({ eraseData: true });

      setIsDeleteModal2Visible(false);
      router.replace('/onboarding/welcome');
    } catch (err: any) {
      showDialog({
        title: 'Deletion Failed',
        message: err?.message || 'Unable to delete account on server. Please check your connection and try again.',
      });
    } finally {
      setIsDeletingAccount(false);
    }
  }, [router]);

  const handlePressDeleteAccount = useCallback(async () => {
    const ok = await strongConfirm({
      title: 'Delete Account Permanently?',
      message: `This will permanently retire your Voxora number (${formattedNumber}). All cloud sessions, message queues, and local data will be deleted forever. Type DELETE to confirm.`,
      confirmWord: 'DELETE',
      confirmLabel: 'Delete Forever',
      destructive: true,
    });
    if (ok) {
      await handleExecuteDeleteAccount();
    }
  }, [formattedNumber, handleExecuteDeleteAccount]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* HEADER */}
      <View style={[styles.header, { borderBottomColor: 'transparent' }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Account</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* TITLE & DESCRIPTION */}
        <View style={styles.titleSection}>
          <Text style={[styles.mainHeading, { color: colors.text }]}>Manage Account</Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Review your registration details, change password, or manage local account data.
          </Text>
        </View>

        {/* ACCOUNT IDENTITY CARD */}
        <View style={[styles.identityCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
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

        {/* SECTION 1: SECURITY & SESSION ACTIONS */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>SECURITY & SESSION</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Change Password */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                setPasswordError(null);
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
                setIsPasswordModalVisible(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.actionRowLeft}>
                <Ionicons name="lock-closed-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Change Password</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Update account password and revoke other active sessions.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.border, marginVertical: 0 }]} />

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
                    Choose to keep or erase local data from this device.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* SECTION 2: DANGER ZONE */}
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
              onPress={handlePressDeleteAccount}
              activeOpacity={0.7}
            >
              <View style={styles.actionRowLeft}>
                <Ionicons name="trash-outline" size={20} color="#F43F5E" style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: '#F43F5E' }]}>Delete Account</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Permanently retire your Voxora number and erase all account data.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#F43F5E" />
            </TouchableOpacity>
          </View>
        </View>

        {/* RETIREMENT NOTICE */}
        <View style={[styles.noticeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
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
      {/* CHANGE PASSWORD MODAL (Undesigned)                          */}
      {/* ----------------------------------------------------------- */}
      {isPasswordModalVisible ? (
        <Modal
          transparent
          animationType="slide"
          visible={isPasswordModalVisible}
          onRequestClose={() => {
            if (!isChangingPassword) setIsPasswordModalVisible(false);
          }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalBackdrop}
          >
            <View style={[styles.modalCardLarge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {/* Undesigned badge */}
              <View style={[styles.undesignedPill, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <Ionicons name="construct-outline" size={12} color={colors.secondary} style={{ marginRight: 4 }} />
                <AppText variant="caption" color="secondary">
                  Undesigned Sheet
                </AppText>
              </View>

              <Text style={[styles.modalTitle, { color: colors.text, marginBottom: 4 }]}>Change Password</Text>
              <Text style={[styles.modalBody, { color: colors.secondary, marginBottom: 16 }]}>
                Updating your password will revoke all other active sessions for your number.
              </Text>

              {passwordError ? (
                <View style={[styles.errorBanner, { borderColor: colors.error, backgroundColor: colors.bg }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.error} style={{ marginRight: 6 }} />
                  <AppText variant="caption" color="error" style={{ flex: 1 }}>
                    {passwordError}
                  </AppText>
                </View>
              ) : null}

              <AppInput
                label="Current Password"
                value={currentPassword}
                onChangeText={(t) => {
                  setCurrentPassword(t);
                  setPasswordError(null);
                }}
                placeholder="Enter current password"
                secureTextEntry={!showCurrent}
                autoCapitalize="none"
                rightIcon={
                  <TouchableOpacity onPress={() => setShowCurrent(!showCurrent)}>
                    <Ionicons name={showCurrent ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.secondary} />
                  </TouchableOpacity>
                }
                containerStyle={{ marginBottom: 12 }}
              />

              <AppInput
                label="New Password"
                value={newPassword}
                onChangeText={(t) => {
                  setNewPassword(t);
                  setPasswordError(null);
                }}
                placeholder="At least 8 characters"
                secureTextEntry={!showNew}
                autoCapitalize="none"
                rightIcon={
                  <TouchableOpacity onPress={() => setShowNew(!showNew)}>
                    <Ionicons name={showNew ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.secondary} />
                  </TouchableOpacity>
                }
                containerStyle={{ marginBottom: 12 }}
              />

              <AppInput
                label="Confirm New Password"
                value={confirmPassword}
                onChangeText={(t) => {
                  setConfirmPassword(t);
                  setPasswordError(null);
                }}
                placeholder="Re-enter new password"
                secureTextEntry={!showConfirm}
                autoCapitalize="none"
                rightIcon={
                  <TouchableOpacity onPress={() => setShowConfirm(!showConfirm)}>
                    <Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.secondary} />
                  </TouchableOpacity>
                }
                containerStyle={{ marginBottom: 12 }}
              />

              {/* Password Rules Checklist */}
              <View style={[styles.miniRules, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <View style={styles.ruleLine}>
                  <Ionicons name={isLenValid ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={isLenValid ? colors.success : colors.secondary} style={{ marginRight: 6 }} />
                  <AppText variant="caption" color={isLenValid ? 'text' : 'secondary'}>8 to 128 characters</AppText>
                </View>
                <View style={styles.ruleLine}>
                  <Ionicons name={isNotCommon ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={isNotCommon ? colors.success : colors.secondary} style={{ marginRight: 6 }} />
                  <AppText variant="caption" color={isNotCommon ? 'text' : 'secondary'}>Not a common password</AppText>
                </View>
                <View style={styles.ruleLine}>
                  <Ionicons name={isMatch ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={isMatch ? colors.success : colors.secondary} style={{ marginRight: 6 }} />
                  <AppText variant="caption" color={isMatch ? 'text' : 'secondary'}>Passwords match</AppText>
                </View>
              </View>

              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsPasswordModalVisible(false)}
                  disabled={isChangingPassword}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalActionBtn, { backgroundColor: colors.accent, opacity: canSubmitPassword && !isChangingPassword ? 1 : 0.5 }]}
                  onPress={handleExecuteChangePassword}
                  disabled={!canSubmitPassword || isChangingPassword}
                >
                  {isChangingPassword ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalActionText}>Update Password</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* LOGOUT DIALOG: TWO CHOICES (Keep vs Erase)                  */}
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
              <Text style={[styles.modalTitle, { color: colors.text }]}>Log Out</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                Select how you want to handle your stored data on this device:
              </Text>

              {/* Choice 1: Log Out (Keep data) */}
              <TouchableOpacity
                style={[styles.logoutChoiceCard, { borderColor: colors.border, backgroundColor: colors.bg }]}
                onPress={() => handleExecuteLogout(false)}
                disabled={isLoggingOut}
                activeOpacity={0.8}
              >
                <View style={styles.choiceHeaderRow}>
                  <Ionicons name="file-tray-full-outline" size={18} color={colors.accent} style={{ marginRight: 8 }} />
                  <Text style={[styles.choiceTitle, { color: colors.text }]}>Log out</Text>
                </View>
                <Text style={[styles.choiceDesc, { color: colors.secondary }]}>
                  Keeps your chats and media on this device. Your password is needed to sign back in.
                </Text>
              </TouchableOpacity>

              {/* Choice 2: Log Out and Erase Data */}
              <TouchableOpacity
                style={[styles.logoutChoiceCard, { borderColor: '#F43F5E', backgroundColor: 'rgba(244, 63, 94, 0.05)', marginTop: 10 }]}
                onPress={handlePressLogoutAndErase}
                disabled={isLoggingOut}
                activeOpacity={0.8}
              >
                <View style={styles.choiceHeaderRow}>
                  <Ionicons name="trash-bin-outline" size={18} color="#F43F5E" style={{ marginRight: 8 }} />
                  <Text style={[styles.choiceTitle, { color: '#F43F5E' }]}>Log out and erase data</Text>
                </View>
                <Text style={[styles.choiceDesc, { color: colors.secondary }]}>
                  Permanently deletes all chats, media, and keys from this device. Your password is needed to sign back in.
                </Text>
              </TouchableOpacity>

              <View style={[styles.modalButtonRow, { marginTop: 16 }]}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border, width: '100%' }]}
                  onPress={() => setIsLogoutModalVisible(false)}
                  disabled={isLoggingOut}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* DELETE ACCOUNT MODAL 1: INITIAL WARNING */}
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

      {/* DELETE ACCOUNT MODAL 2: FINAL CONFIRMATION */}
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

      {/* TOAST NOTIFICATION OVERLAY */}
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
    paddingHorizontal: 16,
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
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  identityLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 3,
  },
  identityNumber: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  copyBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 14,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionWrap: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 10,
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
    padding: 16,
  },
  actionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  rowIcon: {
    marginRight: 14,
  },
  switchTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 17,
  },
  noticeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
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
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  modalCardLarge: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
  },
  undesignedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  miniRules: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
    gap: 4,
  },
  ruleLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalBody: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 16,
  },
  logoutChoiceCard: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  choiceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  choiceTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  choiceDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  toastContainer: {
    position: 'absolute',
    bottom: 24,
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
    shadowRadius: 8,
    elevation: 4,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
