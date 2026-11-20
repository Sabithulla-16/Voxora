import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Image,
  Modal,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Screen, VoxoraLogo } from '../../../src/components';
import { useTheme } from '../../../src/theme';
import { settingsRepository, LocalProfile } from '../../../src/database/repositories/settingsRepository';
import { SecureSession } from '../../../src/services';

export default function SettingsHomeScreen() {
  const router = useRouter();
  const { colors, spacing, isDark, setMode } = useTheme();

  const [profile, setProfile] = useState<LocalProfile>({
    displayName: 'Voxora User',
    about: 'Available on Voxora',
    avatarUri: null,
    phoneNumber: '',
  });

  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);

  // Load and subscribe to profile changes
  useEffect(() => {
    let isMounted = true;
    const load = () => {
      settingsRepository.getProfile().then((p) => {
        if (isMounted) setProfile(p);
      });
    };
    load();
    const unsubscribe = settingsRepository.subscribe(load);
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const initials = useMemo(() => {
    if (!profile.displayName) return 'VU';
    const parts = profile.displayName.trim().split(' ');
    if (parts.length > 1) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return profile.displayName.slice(0, 2).toUpperCase();
  }, [profile.displayName]);

  const formattedNumber = useMemo(() => {
    const raw = profile.phoneNumber || '';
    const clean = raw.replace(/\D/g, '');
    if (clean.length === 10) {
      return `+91 ${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
    }
    return raw || '+91 8400 123456';
  }, [profile.phoneNumber]);

  const toggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  const handleLogout = useCallback(async () => {
    setIsLogoutModalVisible(false);
    await SecureSession.clearSession();
    router.replace('/onboarding/welcome');
  }, [router]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* ----------------------------------------------------------- */}
      {/* APP HEADER: LOGO + WORDMARK + THEME SWITCHER                */}
      {/* ----------------------------------------------------------- */}
      <View style={[styles.headerContainer, { borderBottomColor: 'transparent' }]}>
        <View style={styles.brandRow}>
          <VoxoraLogo size={24} animated={false} />
          <View style={styles.wordmarkContainer}>
            <Text style={[styles.brandText, { color: colors.text }]}>Voxora</Text>
            <View style={[styles.brandDot, { backgroundColor: colors.accent }]} />
          </View>
        </View>

        <TouchableOpacity
          onPress={toggleTheme}
          style={[styles.themeToggleBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Toggle theme"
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
          <Text style={[styles.mainTitle, { color: colors.text }]}>Settings</Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>Make Voxora yours.</Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* PROFILE SHORTCUT CARD                                       */}
        {/* ----------------------------------------------------------- */}
        <TouchableOpacity
          style={[
            styles.profileCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
          onPress={() => router.push('/settings/profile')}
          activeOpacity={0.8}
        >
          <View style={styles.profileLeft}>
            <View style={styles.avatarWrap}>
              {profile.avatarUri ? (
                <Image source={{ uri: profile.avatarUri }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: colors.accent }]}>
                  <Text style={styles.avatarInitials}>{initials}</Text>
                </View>
              )}
              {/* Online indicator dot */}
              <View
                style={[
                  styles.onlineDot,
                  {
                    backgroundColor: '#10B981',
                    borderColor: colors.surface,
                  },
                ]}
              />
            </View>

            <View style={styles.profileInfo}>
              <View style={styles.profileNameRow}>
                <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                  {profile.displayName}
                </Text>
                <View style={[styles.activeBadge, { backgroundColor: 'rgba(217, 119, 87, 0.15)' }]}>
                  <Text style={[styles.activeBadgeText, { color: colors.accent }]}>Active</Text>
                </View>
              </View>
              <Text style={[styles.profileNumber, { color: colors.secondary }]} numberOfLines={1}>
                {formattedNumber}
              </Text>
            </View>
          </View>

          <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
        </TouchableOpacity>

        {/* ----------------------------------------------------------- */}
        {/* SECTION A: PREFERENCES                                      */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>PREFERENCES</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Appearance */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/appearance')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="sunny-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Appearance</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Customize your app appearance.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Notifications */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/notifications')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="notifications-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Notifications</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Manage message and call notifications.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION B: PRIVACY & SECURITY                               */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>PRIVACY & SECURITY</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Privacy */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/privacy')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Privacy</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Control your privacy and visibility.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Security */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/security')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="lock-closed-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Security</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Manage passcode lock and device security.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Blocked Contacts */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/blocked')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="person-remove-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Blocked Contacts</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Manage blocked Voxora users.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION C: STORAGE & DATA                                   */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>STORAGE & DATA</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Storage & Data */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/storage')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="server-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Storage & Data</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Manage locally stored messages and media.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Network & Calling */}
            <View style={[styles.groupRow, { opacity: 0.75 }]}>
              <View style={styles.rowLeft}>
                <Ionicons name="wifi-outline" size={20} color={colors.secondary} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <View style={styles.titleWithBadgeRow}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>Network & Calling</Text>
                    <View style={[styles.comingSoonBadge, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' }]}>
                      <Text style={[styles.comingSoonText, { color: colors.secondary }]}>Coming soon</Text>
                    </View>
                  </View>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Configure calling and connection preferences.
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION D: ACCOUNT & LOGOUT                                 */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>ACCOUNT</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Account Management */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => router.push('/settings/account')}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="person-circle-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Account Management</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Manage your Voxora account.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Log Out */}
            <TouchableOpacity
              style={styles.groupRow}
              onPress={() => setIsLogoutModalVisible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="log-out-outline" size={20} color="#F43F5E" style={styles.rowIcon} />
                <View style={styles.rowTextColumn}>
                  <Text style={[styles.rowTitle, { color: '#F43F5E' }]}>Log Out</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Sign out from this device.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* ABOUT & APP VERSION FOOTER                                  */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.aboutFooter}>
          <View style={styles.aboutHeaderRow}>
            <Text style={[styles.aboutBrand, { color: colors.text }]}>Voxora</Text>
            <Text style={[styles.aboutVersion, { color: colors.secondary }]}>v{Constants.expoConfig?.version ?? '1.0.0'}</Text>
          </View>
          <Text style={[styles.aboutTagline, { color: colors.accent }]}>CONNECT. PRIVATELY.</Text>
          <View style={styles.linksRow}>
            <Text style={[styles.linkText, { color: colors.secondary }]}>Terms of Service</Text>
            <Text style={[styles.linkDot, { color: colors.secondary }]}>•</Text>
            <Text style={[styles.linkText, { color: colors.secondary }]}>Privacy Policy</Text>
            <Text style={[styles.linkDot, { color: colors.secondary }]}>•</Text>
            <Text style={[styles.linkText, { color: colors.secondary }]}>Licenses</Text>
          </View>
        </View>
      </ScrollView>

      {/* ----------------------------------------------------------- */}
      {/* LOGOUT CONFIRMATION MODAL                                   */}
      {/* ----------------------------------------------------------- */}
      {isLogoutModalVisible ? (
        <Modal
          transparent
          animationType="fade"
          visible={isLogoutModalVisible}
          onRequestClose={() => setIsLogoutModalVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setIsLogoutModalVisible(false)}
          >
            <View
              style={[
                styles.modalCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.logoutIconCircle}>
                <Ionicons name="log-out-outline" size={24} color="#F43F5E" />
              </View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Log out of Voxora?</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                You will be signed out from this device. Your end-to-end conversations and local keys will be safely retained on this phone.
              </Text>
              <View style={styles.modalButtonsColumn}>
                <TouchableOpacity
                  style={[styles.modalConfirmBtn, { backgroundColor: '#F43F5E' }]}
                  onPress={handleLogout}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalConfirmText}>Log Out</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsLogoutModalVisible(false)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        </Modal>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordmarkContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  brandText: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginLeft: 2,
    marginTop: 6,
  },
  themeToggleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    marginTop: 2,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 20,
  },
  profileLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  profileInfo: {
    marginLeft: 12,
    flex: 1,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileName: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginRight: 6,
    flexShrink: 1,
  },
  activeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  activeBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  profileNumber: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  sectionContainer: {
    marginBottom: 20,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 6,
    marginLeft: 2,
  },
  cardGroup: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  rowIcon: {
    marginRight: 14,
  },
  rowTextColumn: {
    flex: 1,
  },
  titleWithBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  comingSoonBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    marginLeft: 8,
  },
  comingSoonText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  rowSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },
  rowDivider: {
    height: 1,
    marginLeft: 48,
  },
  aboutFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 24,
  },
  aboutHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  aboutBrand: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginRight: 4,
  },
  aboutVersion: {
    fontSize: 11,
  },
  aboutTagline: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  linksRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  linkText: {
    fontSize: 11,
  },
  linkDot: {
    marginHorizontal: 6,
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  logoutIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  modalBody: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  modalButtonsColumn: {
    width: '100%',
    gap: 8,
  },
  modalConfirmBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  modalCancelBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
