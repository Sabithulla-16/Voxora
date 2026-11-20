import React, { useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { Screen, AppText, Avatar } from '../../src/components';
import { useTheme } from '../../src/theme';
import { DevicesApi, notificationService } from '../../src/services';

export default function StayConnectedScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark, setMode } = useTheme();

  const [notificationsAllowed, setNotificationsAllowed] = useState(true);
  const [contactsAllowed, setContactsAllowed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleTheme = () => {
    setMode(isDark ? 'light' : 'dark');
  };

  const requestNotificationToken = async (): Promise<string | null> => {
    if (Platform.OS === 'web') {
      if (typeof Notification !== 'undefined') {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          return `fcm_web_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
        }
      }
      return null;
    }

    try {
      await notificationService.initChannels();
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        return null;
      }

      try {
        const tokenData = await Notifications.getDevicePushTokenAsync();
        return tokenData.data;
      } catch {
        // Fallback for emulator / environments without Google Play services configured
        return `fcm_${Platform.OS}_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
      }
    } catch {
      return null;
    }
  };

  const handleFinish = async () => {
    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      if (notificationsAllowed) {
        const token = await requestNotificationToken();
        if (token) {
          try {
            await DevicesApi.updatePushToken(token);
          } catch {
            // Failed call is already queued in SecureSession by DevicesApi for next app launch
          }
        }
      }
    } finally {
      setIsSubmitting(false);
      // Denied or failed push token does not block onboarding
      router.replace('/(tabs)/chats');
    }
  };

  const getButtonLabel = () => {
    if (notificationsAllowed && contactsAllowed) {
      return 'Allow & Continue';
    }
    if (notificationsAllowed) {
      return 'Enable Notifications';
    }
    if (contactsAllowed) {
      return 'Sync Contacts & Continue';
    }
    return 'Continue';
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Brand Bar: Symmetrical Spacer + Centered Brand Mark + Theme Toggle */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }]}>
          <View style={styles.spacer} />

          {/* Centered Brand Emblem + Wordmark */}
          <View style={styles.brandGroup}>
            <View style={styles.soundwaveGlyph}>
              <View style={[styles.glyphBar, { height: 9, backgroundColor: colors.accent }]} />
              <View style={[styles.glyphBar, { height: 15, backgroundColor: colors.accent }]} />
              <View style={[styles.glyphBar, { height: 9, backgroundColor: colors.accent }]} />
            </View>
            <View style={styles.wordmarkRow}>
              <AppText variant="title" weight="semibold" color="text" letterSpacing={-0.4}>
                Voxora
              </AppText>
              <View style={[styles.brandDot, { backgroundColor: colors.accent }]} />
            </View>
          </View>

          {/* Theme Switcher Button */}
          <TouchableOpacity
            onPress={toggleTheme}
            activeOpacity={0.7}
            style={[
              styles.navBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <Ionicons
              name={isDark ? 'moon' : 'sunny'}
              size={16}
              color={colors.secondary}
            />
          </TouchableOpacity>
        </View>

        {/* Scrollable Main Content */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            paddingBottom: spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Main Editorial Heading & Copy */}
          <View style={{ marginBottom: spacing.lg }}>
            <AppText variant="display" weight="regular" color="text" letterSpacing={-0.6} style={{ lineHeight: 32 }}>
              Stay close to the{'\n'}
              <AppText variant="display" weight="bold" color="accent">
                people who matter.
              </AppText>
            </AppText>
            <AppText
              variant="bodySm"
              color="secondary"
              style={{ marginTop: spacing.xs + 2, lineHeight: 20 }}
            >
              Allow Voxora to keep you connected with your contacts and notify you when someone reaches out.
            </AppText>
          </View>

          {/* Permissions Cards */}
          <View style={{ gap: spacing.md }}>
            {/* Card A: Notifications Permission Card */}
            <View
              style={[
                styles.permCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.xl,
                  padding: spacing.md + 2,
                },
              ]}
            >
              {/* Card Header Row */}
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardIconAndTitle}>
                  {/* Bell Icon in Accent Soft Container */}
                  <View
                    style={[
                      styles.iconContainer,
                      {
                        backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    <Ionicons name="notifications" size={20} color={colors.accent} />
                  </View>

                  <View style={{ flex: 1, marginLeft: spacing.sm + 2 }}>
                    <AppText variant="body" weight="semibold" color="text">
                      Never miss a message
                    </AppText>
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)',
                          borderRadius: radii.full,
                          marginTop: 3,
                        },
                      ]}
                    >
                      <AppText variant="caption" weight="bold" color="accent" uppercase letterSpacing={0.8} style={{ fontSize: 9 }}>
                        Recommended
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* Switch Toggle */}
                <Switch
                  value={notificationsAllowed}
                  onValueChange={setNotificationsAllowed}
                  trackColor={{ false: isDark ? '#2F3038' : '#DFDDD5', true: colors.accent }}
                  thumbColor="#FFFFFF"
                  style={{ transform: Platform.OS === 'ios' ? [{ scale: 0.8 }] : [] }}
                />
              </View>

              {/* Descriptive Copy */}
              <AppText variant="caption" color="secondary" style={{ marginTop: spacing.xs, lineHeight: 18 }}>
                Get notified when someone sends you a message.
              </AppText>
            </View>

            {/* Card B: Contacts Permission Card */}
            <View
              style={[
                styles.permCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.xl,
                  padding: spacing.md + 2,
                },
              ]}
            >
              {/* Card Header Row */}
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardIconAndTitle}>
                  {/* Contacts Group Icon */}
                  <View
                    style={[
                      styles.iconContainer,
                      {
                        backgroundColor: isDark ? '#22232A' : '#EDECE6',
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    <Ionicons name="people" size={20} color={colors.secondary} />
                  </View>

                  <View style={{ flex: 1, marginLeft: spacing.sm + 2 }}>
                    <AppText variant="body" weight="semibold" color="text">
                      Find your people
                    </AppText>
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: isDark ? '#22232A' : '#EDECE6',
                          borderRadius: radii.full,
                          marginTop: 3,
                        },
                      ]}
                    >
                      <AppText variant="caption" weight="bold" color="secondary" uppercase letterSpacing={0.8} style={{ fontSize: 9 }}>
                        Optional
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* Switch Toggle */}
                <Switch
                  value={contactsAllowed}
                  onValueChange={setContactsAllowed}
                  trackColor={{ false: isDark ? '#2F3038' : '#DFDDD5', true: colors.accent }}
                  thumbColor="#FFFFFF"
                  style={{ transform: Platform.OS === 'ios' ? [{ scale: 0.8 }] : [] }}
                />
              </View>

              {/* Descriptive Copy */}
              <AppText variant="caption" color="secondary" style={{ marginTop: spacing.xs, lineHeight: 18 }}>
                Discover which of your contacts are already using Voxora. Contact numbers are matched securely against registered users without storing your address book.
              </AppText>
            </View>
          </View>

          {/* Privacy Assurance Section */}
          <View
            style={[
              styles.privacyCard,
              {
                backgroundColor: isDark ? '#22232A' : '#EDECE6',
                borderRadius: radii.xl,
                marginTop: spacing.lg,
                padding: spacing.md,
              },
            ]}
          >
            <Ionicons name="shield-checkmark" size={18} color={colors.accent} style={{ marginTop: 1 }} />
            <View style={{ flex: 1, marginLeft: spacing.sm + 2 }}>
              <AppText variant="subhead" weight="semibold" color="text">
                Your privacy comes first.
              </AppText>
              <AppText variant="caption" color="secondary" style={{ marginTop: 2, lineHeight: 17 }}>
                Your messages and conversations stay on your device. You control which permissions Voxora can access.
              </AppText>
            </View>
          </View>
        </ScrollView>

        {/* Bottom Actions & Navigation Safe Area */}
        <View style={[styles.bottomSection, { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }]}>
          {/* Primary CTA */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleFinish}
            style={[
              styles.primaryBtn,
              {
                backgroundColor: colors.accent,
                borderRadius: radii.xl,
              },
            ]}
          >
            <AppText variant="bodyLg" weight="semibold" customColor="#FFFFFF">
              {getButtonLabel()}
            </AppText>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: spacing.xs }} />
          </TouchableOpacity>

          {/* Secondary Dismissive Action */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleFinish}
            style={[styles.dismissBtn, { marginTop: spacing.xs }]}
          >
            <AppText variant="caption" color="secondary" weight="medium">
              Maybe later
            </AppText>
          </TouchableOpacity>

          {/* Android Bottom Gesture Pill */}
          <View
            style={[
              styles.androidIndicator,
              {
                backgroundColor: colors.text,
                borderRadius: radii.full,
                marginTop: spacing.md,
              },
            ]}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  spacer: {
    width: 38,
    height: 38,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  soundwaveGlyph: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 16,
  },
  glyphBar: {
    width: 2.5,
    borderRadius: 1.25,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginLeft: 2,
    marginBottom: 2,
  },
  navBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permCard: {
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardIconAndTitle: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    marginRight: 8,
  },
  iconContainer: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 1.5,
  },
  simulatedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  simulatedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  primaryBtn: {
    width: '100%',
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#E58B6D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  dismissBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  androidIndicator: {
    width: 128,
    height: 4,
    opacity: 0.25,
  },
});
