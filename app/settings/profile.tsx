import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Image,
  Share,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import { settingsRepository, LocalProfile } from '../../src/database/repositories/settingsRepository';

export default function MyProfileScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, isDark, setMode } = useTheme();

  const [profile, setProfile] = useState<LocalProfile>({
    displayName: 'Voxora User',
    about: 'Available on Voxora',
    avatarUri: null,
    phoneNumber: '',
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  }, []);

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

  const handleCopyNumber = useCallback(async () => {
    await Clipboard.setStringAsync(formattedNumber);
    showToast('Voxora number copied');
  }, [formattedNumber, showToast]);

  const handleShareNumber = useCallback(async () => {
    const shareText = `Connect with me on Voxora!\nName: ${profile.displayName}\nVoxora Number: ${formattedNumber}`;
    try {
      await Share.share({
        message: shareText,
        title: 'Connect with me on Voxora',
      });
    } catch {
      await Clipboard.setStringAsync(shareText);
      showToast('Share text copied to clipboard');
    }
  }, [profile.displayName, formattedNumber, showToast]);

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
          aria-label="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>My Profile</Text>

        <TouchableOpacity
          onPress={toggleTheme}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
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
        {/* PROFILE IDENTITY SECTION                                    */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.identitySection}>
          <View style={styles.avatarContainer}>
            {profile.avatarUri ? (
              <Image source={{ uri: profile.avatarUri }} style={styles.largeAvatar} />
            ) : (
              <View style={[styles.largeAvatarFallback, { backgroundColor: colors.accent }]}>
                <Text style={styles.largeAvatarText}>{initials}</Text>
              </View>
            )}

            {/* Attached Camera / Edit Badge */}
            <TouchableOpacity
              style={[styles.cameraBadge, { backgroundColor: colors.accent }]}
              onPress={() => router.push('/settings/edit-profile')}
              activeOpacity={0.8}
              aria-label="Change photo"
            >
              <Ionicons name="camera" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <Text style={[styles.displayNameText, { color: colors.text }]}>{profile.displayName}</Text>

          {/* Voxora Number Pill with copy action */}
          <TouchableOpacity
            style={[styles.numberPill, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}
            onPress={handleCopyNumber}
            activeOpacity={0.7}
          >
            <Text style={[styles.numberPillText, { color: colors.secondary }]}>{formattedNumber}</Text>
            <Ionicons name="copy-outline" size={13} color={colors.secondary} style={{ marginLeft: 6 }} />
          </TouchableOpacity>

          {/* Edit Profile Pill Button */}
          <TouchableOpacity
            style={[styles.editProfileBtn, { backgroundColor: 'rgba(217, 119, 87, 0.12)' }]}
            onPress={() => router.push('/settings/edit-profile')}
            activeOpacity={0.8}
          >
            <Ionicons name="pencil-outline" size={14} color={colors.accent} style={{ marginRight: 6 }} />
            <Text style={[styles.editProfileBtnText, { color: colors.accent }]}>Edit Profile</Text>
          </TouchableOpacity>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* PERSONAL INFORMATION SECTION                                */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, { color: colors.secondary }]}>PERSONAL INFORMATION</Text>
          <View style={[styles.cardContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Display Name */}
            <View style={styles.infoRow}>
              <View style={styles.infoTextCol}>
                <Text style={[styles.infoLabel, { color: colors.secondary }]}>Display Name</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>{profile.displayName}</Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* Voxora Number */}
            <View style={styles.infoRow}>
              <View style={styles.infoTextCol}>
                <Text style={[styles.infoLabel, { color: colors.secondary }]}>Voxora Number</Text>
                <Text style={[styles.infoValueMono, { color: colors.text }]}>{formattedNumber}</Text>
              </View>
              <TouchableOpacity onPress={handleCopyNumber} style={styles.copyIconBtn} activeOpacity={0.6}>
                <Ionicons name="copy-outline" size={16} color={colors.secondary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* About / Status */}
            <View style={styles.infoRow}>
              <View style={styles.infoTextCol}>
                <Text style={[styles.infoLabel, { color: colors.secondary }]}>About</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>{profile.about}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* ACCOUNT SETTINGS SECTION                                    */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, { color: colors.secondary }]}>ACCOUNT SETTINGS</Text>
          <View style={[styles.cardContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Share My Number */}
            <TouchableOpacity style={styles.actionRow} onPress={handleShareNumber} activeOpacity={0.7}>
              <View style={styles.actionLeft}>
                <Ionicons name="share-social-outline" size={20} color={colors.accent} style={styles.actionIcon} />
                <View style={styles.actionTextCol}>
                  <Text style={[styles.actionTitle, { color: colors.text }]}>Share My Number</Text>
                  <Text style={[styles.actionSubtitle, { color: colors.secondary }]}>
                    Share your Voxora identity with others.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* My Contacts */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => router.push('/(tabs)/contacts')}
              activeOpacity={0.7}
            >
              <View style={styles.actionLeft}>
                <Ionicons name="people-outline" size={20} color={colors.accent} style={styles.actionIcon} />
                <View style={styles.actionTextCol}>
                  <Text style={[styles.actionTitle, { color: colors.text }]}>My Contacts</Text>
                  <Text style={[styles.actionSubtitle, { color: colors.secondary }]}>
                    Manage your saved Voxora contacts.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* Storage & Data */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => router.push('/settings/storage')}
              activeOpacity={0.7}
            >
              <View style={styles.actionLeft}>
                <Ionicons name="server-outline" size={20} color={colors.accent} style={styles.actionIcon} />
                <View style={styles.actionTextCol}>
                  <Text style={[styles.actionTitle, { color: colors.text }]}>Storage & Data</Text>
                  <Text style={[styles.actionSubtitle, { color: colors.secondary }]}>
                    View locally stored conversations and media.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Security & Privacy Footer Note */}
        <View style={styles.securityNoteRow}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.secondary} style={{ marginRight: 6 }} />
          <Text style={[styles.securityNoteText, { color: colors.secondary }]}>
            Private profile data stored securely on-device
          </Text>
        </View>
      </ScrollView>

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
  identitySection: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 20,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 14,
  },
  largeAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  largeAvatarFallback: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeAvatarText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '700',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  displayNameText: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  numberPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    marginBottom: 12,
  },
  numberPillText: {
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '500',
  },
  editProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  editProfileBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  sectionWrap: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 6,
    marginLeft: 2,
  },
  cardContainer: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  infoTextCol: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoValueMono: {
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '600',
  },
  copyIconBtn: {
    padding: 6,
  },
  divider: {
    height: 1,
    marginHorizontal: 16,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  actionIcon: {
    marginRight: 14,
  },
  actionTextCol: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  actionSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },
  securityNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    opacity: 0.7,
  },
  securityNoteText: {
    fontSize: 11.5,
    fontWeight: '500',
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
