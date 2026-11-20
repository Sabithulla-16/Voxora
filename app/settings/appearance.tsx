import React, { useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, VoxoraLogo } from '../../src/components';
import { useTheme, ThemeMode } from '../../src/theme';
import { lightColors, darkColors } from '../../src/theme/tokens';

export default function AppearanceSettingsScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, isDark, mode, setMode } = useTheme();

  const handleSelectTheme = useCallback(
    (newMode: ThemeMode) => {
      setMode(newMode);
    },
    [setMode]
  );

  const appliedBadgeText = useMemo(() => {
    if (mode === 'light') return 'Light active';
    if (mode === 'dark') return 'Dark active';
    return isDark ? 'System (Dark)' : 'System (Light)';
  }, [mode, isDark]);

  // Preview colors based on current mode & isDark
  const previewColors = isDark ? darkColors : lightColors;

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* ----------------------------------------------------------- */}
      {/* HEADER: BACK + TITLE                                        */}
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

        <Text style={[styles.headerTitle, { color: colors.text }]}>Appearance</Text>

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
            Make it <Text style={{ color: colors.accent }}>yours.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Choose the look that feels right for you.
          </Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* THEME SELECTION SECTION                                     */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: colors.secondary }]}>CHOOSE YOUR THEME</Text>
            <View
              style={[
                styles.appliedBadge,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.appliedBadgeText, { color: colors.secondary }]}>{appliedBadgeText}</Text>
            </View>
          </View>

          <View style={styles.cardsStack}>
            {/* 1. LIGHT THEME CARD */}
            <TouchableOpacity
              style={[
                styles.themeCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: mode === 'light' ? colors.accent : colors.border,
                  borderWidth: mode === 'light' ? 1.5 : 1,
                },
              ]}
              onPress={() => handleSelectTheme('light')}
              activeOpacity={0.8}
            >
              <View style={styles.cardLeft}>
                {/* Mini Light Palette Thumbnail */}
                <View style={styles.lightThumbnail}>
                  <View style={styles.thumbTopRow}>
                    <View style={[styles.thumbDot, { backgroundColor: '#D97757' }]} />
                    <View style={[styles.thumbBar, { backgroundColor: '#202124' }]} />
                  </View>
                  <View style={styles.thumbMiniCardLight}>
                    <View style={[styles.thumbLine1, { backgroundColor: '#202124' }]} />
                    <View style={[styles.thumbLine2, { backgroundColor: '#85847F' }]} />
                  </View>
                </View>

                <View style={styles.cardDetails}>
                  <View style={styles.cardNameRow}>
                    <Ionicons name="sunny-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                    <Text style={[styles.cardName, { color: colors.text }]}>Light</Text>
                  </View>
                  <Text style={[styles.cardDesc, { color: colors.secondary }]}>
                    A bright and comfortable appearance.
                  </Text>
                </View>
              </View>

              {/* Radio Indicator */}
              <View
                style={[
                  styles.radioOuter,
                  { borderColor: mode === 'light' ? colors.accent : colors.border },
                ]}
              >
                {mode === 'light' ? (
                  <View style={[styles.radioInner, { backgroundColor: colors.accent }]} />
                ) : null}
              </View>
            </TouchableOpacity>

            {/* 2. DARK THEME CARD */}
            <TouchableOpacity
              style={[
                styles.themeCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: mode === 'dark' ? colors.accent : colors.border,
                  borderWidth: mode === 'dark' ? 1.5 : 1,
                },
              ]}
              onPress={() => handleSelectTheme('dark')}
              activeOpacity={0.8}
            >
              <View style={styles.cardLeft}>
                {/* Mini Dark Palette Thumbnail */}
                <View style={styles.darkThumbnail}>
                  <View style={styles.thumbTopRow}>
                    <View style={[styles.thumbDot, { backgroundColor: '#E58B6D' }]} />
                    <View style={[styles.thumbBar, { backgroundColor: '#F5F5F5' }]} />
                  </View>
                  <View style={styles.thumbMiniCardDark}>
                    <View style={[styles.thumbLine1, { backgroundColor: '#F5F5F5' }]} />
                    <View style={[styles.thumbLine2, { backgroundColor: '#92939B' }]} />
                  </View>
                </View>

                <View style={styles.cardDetails}>
                  <View style={styles.cardNameRow}>
                    <Ionicons name="moon-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                    <Text style={[styles.cardName, { color: colors.text }]}>Dark</Text>
                  </View>
                  <Text style={[styles.cardDesc, { color: colors.secondary }]}>
                    A refined look for low-light environments.
                  </Text>
                </View>
              </View>

              {/* Radio Indicator */}
              <View
                style={[
                  styles.radioOuter,
                  { borderColor: mode === 'dark' ? colors.accent : colors.border },
                ]}
              >
                {mode === 'dark' ? (
                  <View style={[styles.radioInner, { backgroundColor: colors.accent }]} />
                ) : null}
              </View>
            </TouchableOpacity>

            {/* 3. SYSTEM DEFAULT CARD */}
            <TouchableOpacity
              style={[
                styles.themeCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: mode === 'system' ? colors.accent : colors.border,
                  borderWidth: mode === 'system' ? 1.5 : 1,
                },
              ]}
              onPress={() => handleSelectTheme('system')}
              activeOpacity={0.8}
            >
              <View style={styles.cardLeft}>
                {/* Mini Split Palette Thumbnail */}
                <View style={styles.splitThumbnail}>
                  <View style={styles.splitLeft}>
                    <View style={[styles.thumbDot, { backgroundColor: '#D97757' }]} />
                    <View style={[styles.thumbLine1, { backgroundColor: '#202124' }]} />
                  </View>
                  <View style={styles.splitRight}>
                    <View style={[styles.thumbDot, { backgroundColor: '#E58B6D', alignSelf: 'flex-end' }]} />
                    <View style={[styles.thumbLine1, { backgroundColor: '#F5F5F5' }]} />
                  </View>
                </View>

                <View style={styles.cardDetails}>
                  <View style={styles.cardNameRow}>
                    <Ionicons name="phone-portrait-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                    <Text style={[styles.cardName, { color: colors.text }]}>System</Text>
                  </View>
                  <Text style={[styles.cardDesc, { color: colors.secondary }]}>
                    Automatically follow your device appearance.
                  </Text>
                </View>
              </View>

              {/* Radio Indicator */}
              <View
                style={[
                  styles.radioOuter,
                  { borderColor: mode === 'system' ? colors.accent : colors.border },
                ]}
              >
                {mode === 'system' ? (
                  <View style={[styles.radioInner, { backgroundColor: colors.accent }]} />
                ) : null}
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* LIVE THEME PREVIEW SECTION                                  */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: colors.secondary }]}>PREVIEW</Text>
            <Text style={[styles.sectionSubLabel, { color: colors.secondary }]}>Live Interface Simulation</Text>
          </View>

          <View
            style={[
              styles.previewFrame,
              {
                backgroundColor: previewColors.surface,
                borderColor: previewColors.border,
              },
            ]}
          >
            {/* Mini Header inside preview */}
            <View style={[styles.previewHeader, { borderBottomColor: previewColors.border }]}>
              <View style={styles.previewLogoRow}>
                <VoxoraLogo size={14} animated={false} />
                <Text style={[styles.previewBrandText, { color: previewColors.text }]}>VOXORA</Text>
              </View>
            </View>

            {/* Mini Conversation Row */}
            <View style={styles.previewConversationRow}>
              <View style={styles.previewAvatarWrap}>
                <View style={[styles.previewAvatar, { backgroundColor: previewColors.accent }]}>
                  <Text style={styles.previewAvatarInitials}>VX</Text>
                </View>
                <View
                  style={[
                    styles.previewOnlineDot,
                    { backgroundColor: '#10B981', borderColor: previewColors.surface },
                  ]}
                />
              </View>

              <View style={styles.previewMsgCol}>
                <View style={styles.previewMsgHeader}>
                  <Text style={[styles.previewName, { color: previewColors.text }]}>Theme Preview</Text>
                </View>
                <Text style={[styles.previewSnippet, { color: previewColors.secondary }]} numberOfLines={1}>
                  Conversations and media will appear in this style.
                </Text>
              </View>
            </View>

            {/* Mini Tab Navigation Bar */}
            <View style={[styles.previewTabBar, { borderTopColor: previewColors.border }]}>
              <View style={styles.previewTabItem}>
                <Ionicons name="chatbubbles" size={13} color={previewColors.accent} />
                <Text style={[styles.previewTabLabel, { color: previewColors.accent, fontWeight: '700' }]}>Chats</Text>
              </View>
              <View style={styles.previewTabItem}>
                <Ionicons name="call-outline" size={13} color={previewColors.secondary} />
                <Text style={[styles.previewTabLabel, { color: previewColors.secondary }]}>Calls</Text>
              </View>
              <View style={styles.previewTabItem}>
                <Ionicons name="people-outline" size={13} color={previewColors.secondary} />
                <Text style={[styles.previewTabLabel, { color: previewColors.secondary }]}>Contacts</Text>
              </View>
              <View style={styles.previewTabItem}>
                <Ionicons name="settings-outline" size={13} color={previewColors.secondary} />
                <Text style={[styles.previewTabLabel, { color: previewColors.secondary }]}>Settings</Text>
              </View>
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* IMMEDIATE SYNCHRONIZATION INFO CARD                         */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.syncInfoCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={colors.accent}
            style={{ marginRight: 12, marginTop: 1 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.syncTitle, { color: colors.text }]}>Immediate synchronization</Text>
            <Text style={[styles.syncBody, { color: colors.secondary }]}>
              Your appearance preference is persisted locally and synchronizes seamlessly across all conversation threads, calls, and settings screens.
            </Text>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* VOXORA FOOTER BRANDING                                      */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.footerBranding}>
          <VoxoraLogo size={16} animated={false} />
          <Text style={[styles.footerText, { color: colors.secondary }]}>VOXORA 2.4.1</Text>
        </View>
      </ScrollView>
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
  backBtn: {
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
  headerSpacer: {
    width: 38,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  titleSection: {
    paddingTop: 8,
    paddingBottom: 16,
  },
  mainHeading: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  sectionWrap: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginLeft: 2,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  sectionSubLabel: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  appliedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  appliedBadgeText: {
    fontSize: 10.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '600',
  },
  cardsStack: {
    gap: 10,
  },
  themeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
  },
  cardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  lightThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F6F5F1',
    borderWidth: 1,
    borderColor: '#E8E6E0',
    padding: 5,
    justifyContent: 'space-between',
    marginRight: 12,
  },
  darkThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#101114',
    borderWidth: 1,
    borderColor: '#292A30',
    padding: 5,
    justifyContent: 'space-between',
    marginRight: 12,
  },
  splitThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8E6E0',
    flexDirection: 'row',
    overflow: 'hidden',
    marginRight: 12,
  },
  splitLeft: {
    width: 24,
    height: '100%',
    backgroundColor: '#F6F5F1',
    padding: 4,
    justifyContent: 'space-between',
  },
  splitRight: {
    width: 24,
    height: '100%',
    backgroundColor: '#101114',
    padding: 4,
    justifyContent: 'space-between',
  },
  thumbTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  thumbDot: {
    width: 8,
    height: 4,
    borderRadius: 2,
  },
  thumbBar: {
    width: 14,
    height: 3,
    borderRadius: 1.5,
  },
  thumbMiniCardLight: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    padding: 3,
    gap: 2,
  },
  thumbMiniCardDark: {
    backgroundColor: '#1A1B20',
    borderRadius: 4,
    padding: 3,
    gap: 2,
  },
  thumbLine1: {
    width: '80%',
    height: 3,
    borderRadius: 1.5,
  },
  thumbLine2: {
    width: '50%',
    height: 2,
    borderRadius: 1,
  },
  cardDetails: {
    flex: 1,
  },
  cardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  cardName: {
    fontSize: 14,
    fontWeight: '600',
  },
  cardDesc: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  previewFrame: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  previewLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  previewBrandText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginLeft: 6,
  },
  previewConversationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  previewAvatarWrap: {
    position: 'relative',
    marginRight: 10,
  },
  previewAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAvatarInitials: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  previewOnlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  previewMsgCol: {
    flex: 1,
  },
  previewMsgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  previewName: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  previewTime: {
    fontSize: 9.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  previewSnippet: {
    fontSize: 11,
  },
  previewTabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  previewTabItem: {
    alignItems: 'center',
    gap: 2,
  },
  previewTabLabel: {
    fontSize: 9,
  },
  syncInfoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 24,
  },
  syncTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  syncBody: {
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
});
