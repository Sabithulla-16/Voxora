import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Platform,
  Linking,
  AppState,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import {
  settingsRepository,
  NotificationSettings,
  NotificationPreviewMode,
} from '../../src/database/repositories/settingsRepository';
import { notificationService } from '../../src/services';

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const { colors, spacing, isDark } = useTheme();

  const [settings, setSettings] = useState<NotificationSettings>({
    enabled: true,
    sound: true,
    vibrate: true,
    previewMode: 'show_all',
  });
  const [hasSystemPermission, setHasSystemPermission] = useState(true);
  const [loading, setLoading] = useState(true);

  const checkPermissions = useCallback(async () => {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      setHasSystemPermission(status === 'granted');
    } catch {
      // Handled silently
    }
  }, []);

  // Check system notification permission on mount and when app regains focus
  useEffect(() => {
    checkPermissions();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkPermissions();
      }
    });
    return () => sub.remove();
  }, [checkPermissions]);

  // Load persisted settings
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const loaded = await settingsRepository.getNotificationSettings();
        if (mounted) {
          setSettings(loaded);
          setLoading(false);
        }
      } catch {
        if (mounted) setLoading(false);
      }
    })();

    const unsubscribe = settingsRepository.subscribe(async () => {
      try {
        const updated = await settingsRepository.getNotificationSettings();
        if (mounted) setSettings(updated);
      } catch {
        // Ignored
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleToggleEnabled = useCallback(
    async (val: boolean) => {
      setSettings((prev) => ({ ...prev, enabled: val }));
      await settingsRepository.updateNotificationSettings({ enabled: val });
      if (val) {
        await notificationService.registerForPushNotifications();
        await checkPermissions();
      }
    },
    [checkPermissions]
  );

  const handleToggleSound = useCallback(
    async (val: boolean) => {
      setSettings((prev) => ({ ...prev, sound: val }));
      await settingsRepository.updateNotificationSettings({ sound: val });
      await notificationService.getOrCreateMessageChannel(val, settings.vibrate);
    },
    [settings.vibrate]
  );

  const handleToggleVibrate = useCallback(
    async (val: boolean) => {
      setSettings((prev) => ({ ...prev, vibrate: val }));
      await settingsRepository.updateNotificationSettings({ vibrate: val });
      await notificationService.getOrCreateMessageChannel(settings.sound, val);
    },
    [settings.sound]
  );

  const handleSelectPreviewMode = useCallback(async (mode: NotificationPreviewMode) => {
    setSettings((prev) => ({ ...prev, previewMode: mode }));
    await settingsRepository.updateNotificationSettings({ previewMode: mode });
  }, []);

  const previewOptions: {
    mode: NotificationPreviewMode;
    label: string;
    description: string;
  }[] = [
    {
      mode: 'show_all',
      label: 'Show Content',
      description: 'Displays sender name and full message preview in local notifications.',
    },
    {
      mode: 'sender_only',
      label: 'Sender Only',
      description: 'Displays sender name, but hides message text preview.',
    },
    {
      mode: 'hide_all',
      label: 'Hide Content',
      description: 'Shows "Voxora: New message" with all personal details hidden.',
    },
  ];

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

        <Text style={[styles.headerTitle, { color: colors.text }]}>Notifications</Text>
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
            Stay alerted. <Text style={{ color: colors.accent }}>Privately.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Manage how notifications appear on your device without sacrificing security.
          </Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SYSTEM PERMISSION WARNING BANNER                            */}
        {/* ----------------------------------------------------------- */}
        {!hasSystemPermission ? (
          <TouchableOpacity
            style={[
              styles.permissionBanner,
              {
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.1)',
                borderColor: '#EF4444',
              },
            ]}
            onPress={() => Linking.openSettings()}
            activeOpacity={0.8}
          >
            <View style={styles.permissionIconCircle}>
              <Ionicons name="notifications-off" size={20} color="#EF4444" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.permissionTitle, { color: colors.text }]}>Notifications Disabled</Text>
              <Text style={[styles.permissionSubtitle, { color: colors.secondary }]}>
                System notifications are turned off in Android settings. Tap to open Settings and enable alerts.
              </Text>
            </View>
            <Ionicons name="open-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
        ) : null}

        {/* ----------------------------------------------------------- */}
        {/* SECTION 1: GENERAL CONTROLS                                 */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>GENERAL ALERTS</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {/* Row: Allow Notifications */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name={settings.enabled ? 'notifications' : 'notifications-off-outline'}
                  size={20}
                  color={settings.enabled ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Allow Notifications</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Receive alerts for new incoming messages.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.enabled}
                onValueChange={handleToggleEnabled}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={loading}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Play Sound */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name={settings.sound ? 'volume-high-outline' : 'volume-mute-outline'}
                  size={20}
                  color={settings.sound ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Sound</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Play notification audio when a message arrives.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.sound}
                onValueChange={handleToggleSound}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={!settings.enabled || loading}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Vibrate */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="phone-portrait-outline"
                  size={20}
                  color={settings.vibrate ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Vibration</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Vibrate for incoming message alerts.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.vibrate}
                onValueChange={handleToggleVibrate}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={!settings.enabled || loading}
              />
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2: MESSAGE PREVIEW MODES                            */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>MESSAGE PREVIEW</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {previewOptions.map((opt, idx) => {
              const isSelected = settings.previewMode === opt.mode;
              return (
                <React.Fragment key={opt.mode}>
                  {idx > 0 && (
                    <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
                  )}
                  <TouchableOpacity
                    style={styles.optionRow}
                    onPress={() => handleSelectPreviewMode(opt.mode)}
                    activeOpacity={0.7}
                    disabled={!settings.enabled || loading}
                  >
                    <View style={styles.optionRowLeft}>
                      <View
                        style={[
                          styles.radioCircle,
                          {
                            borderColor: isSelected ? colors.accent : colors.border,
                            backgroundColor: isSelected ? colors.accent : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && <View style={styles.radioDot} />}
                      </View>
                      <View style={styles.switchTextCol}>
                        <Text
                          style={[
                            styles.rowTitle,
                            { color: settings.enabled ? colors.text : colors.secondary },
                          ]}
                        >
                          {opt.label}
                        </Text>
                        <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                          {opt.description}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                </React.Fragment>
              );
            })}
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 3: PRIVACY & CHANNELS ARCHITECTURE NOTICE            */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.noticeCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.noticeHeader}>
            <Ionicons name="shield-checkmark" size={18} color={colors.accent} />
            <Text style={[styles.noticeTitle, { color: colors.text }]}>
              Zero Plaintext Push Architecture
            </Text>
          </View>
          <Text style={[styles.noticeBody, { color: colors.secondary }]}>
            Voxora push notifications are data-only wake-up signals. No sender identity, phone
            numbers, or message bodies are ever transmitted through push servers.
            {'\n\n'}
            Upon wake-up, your device connects, syncs encrypted messages into local SQLite storage,
            and creates the notification banner locally according to your preferences.
          </Text>
        </View>

        {/* Troubleshooting link */}
        <View style={[styles.sectionWrap, { marginTop: 20 }]}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>TROUBLESHOOTING</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.switchRow}
              onPress={() => router.push('/settings/call-troubleshoot' as any)}
              activeOpacity={0.7}
            >
              <View style={styles.switchRowLeft}>
                <Ionicons name="help-buoy-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Calls not ringing?</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Fix background restrictions, lock-screen permissions, and OEM battery limits
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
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
    marginBottom: 24,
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  switchRowLeft: {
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
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 2,
  },
  rowSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  rowDivider: {
    height: 1,
    marginLeft: 50,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  optionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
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
  permissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 20,
    gap: 12,
  },
  permissionIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  permissionSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
});
