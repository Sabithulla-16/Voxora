import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Linking,
  AppState,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import notifee, { AndroidImportance } from 'react-native-notify-kit';
import * as Notifications from 'expo-notifications';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';

export default function CallTroubleshootScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const [hasNotifPermission, setHasNotifPermission] = useState<boolean>(true);
  const [canFullScreen, setCanFullScreen] = useState<boolean>(true);
  const [isBatteryOptimized, setIsBatteryOptimized] = useState<boolean>(false);
  const [hasCallsChannel, setHasCallsChannel] = useState<boolean>(true);

  // Device info
  const brand = (Platform.OS === 'android' ? (Platform.constants as any)?.Brand || '' : '').toLowerCase();
  const manufacturer = (Platform.OS === 'android' ? (Platform.constants as any)?.Manufacturer || '' : '').toLowerCase();
  const androidVersion = Platform.OS === 'android' ? (Platform.constants as any)?.Release || String(Platform.Version) : '';

  const isXiaomi = brand.includes('xiaomi') || brand.includes('redmi') || brand.includes('poco') || manufacturer.includes('xiaomi');
  const isSamsung = brand.includes('samsung') || manufacturer.includes('samsung');
  const isOppo = brand.includes('oppo') || brand.includes('realme') || manufacturer.includes('oppo');
  const isVivo = brand.includes('vivo') || brand.includes('iqoo') || manufacturer.includes('vivo');
  const isOnePlus = brand.includes('oneplus') || manufacturer.includes('oneplus');

  const checkDiagnostics = useCallback(async () => {
    if (Platform.OS !== 'android') return;

    try {
      // 1. Notification permission
      const { status } = await Notifications.getPermissionsAsync();
      setHasNotifPermission(status === 'granted');

      // 2. Full-screen intent permission (Android 14+)
      if (typeof (notifee as any).canUseFullScreenIntent === 'function') {
        const fullScreenOk = await (notifee as any).canUseFullScreenIntent();
        setCanFullScreen(fullScreenOk);
      } else {
        setCanFullScreen(true);
      }

      // 3. Battery optimization
      if (typeof notifee.isBatteryOptimizationEnabled === 'function') {
        const isOpt = await notifee.isBatteryOptimizationEnabled();
        setIsBatteryOptimized(isOpt);
      }

      // 4. Calls channel verification
      const channel = await notifee.getChannel('calls');
      setHasCallsChannel(!!channel && typeof channel.importance === 'number' && channel.importance >= AndroidImportance.HIGH);
    } catch {
      // Handled silently
    }
  }, []);

  useEffect(() => {
    checkDiagnostics();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkDiagnostics();
      }
    });
    return () => sub.remove();
  }, [checkDiagnostics]);

  const openAppDetails = () => {
    Linking.openSettings().catch(() => {});
  };

  const openBatterySettings = async () => {
    try {
      if (typeof notifee.openBatteryOptimizationSettings === 'function') {
        await notifee.openBatteryOptimizationSettings();
        return;
      }
    } catch {}
    openAppDetails();
  };

  const launchOemIntent = async (action: string, extras?: Array<{ key: string; value: string | number | boolean }>) => {
    try {
      if (Platform.OS === 'android' && (Linking as any).sendIntent) {
        await (Linking as any).sendIntent(action, extras);
        return;
      }
    } catch (err) {
      console.log(`[Troubleshoot] Could not launch intent ${action}, falling back to app settings:`, err);
    }
    openAppDetails();
  };

  return (
    <Screen edges={['top', 'bottom']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { borderColor: colors.border }]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Calls Troubleshooting</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Title Section */}
        <View style={styles.titleSection}>
          <Text style={[styles.mainHeading, { color: colors.text }]}>Calls Not Ringing?</Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Ensure Voxora can wake your phone, show full-screen incoming call banners over the lock screen, and ring even when the app is closed.
          </Text>
        </View>

        {/* Diagnostics Card */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>SYSTEM DIAGNOSTICS</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Device Info */}
            <View style={styles.diagRow}>
              <View style={styles.diagLeft}>
                <Ionicons name="hardware-chip-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Device Platform</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    {brand.toUpperCase() || 'Android'} (Android {androidVersion})
                  </Text>
                </View>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: 'rgba(34, 197, 94, 0.15)' }]}>
                <Text style={[styles.statusBadgeText, { color: '#22C55E' }]}>DETECTED</Text>
              </View>
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Notification Permission */}
            <View style={styles.diagRow}>
              <View style={styles.diagLeft}>
                <Ionicons
                  name={hasNotifPermission ? 'notifications-outline' : 'notifications-off-outline'}
                  size={20}
                  color={hasNotifPermission ? '#22C55E' : '#EF4444'}
                  style={styles.rowIcon}
                />
                <View>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Notifications</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    {hasNotifPermission ? 'Allowed to show alerts' : 'Blocked by system'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={openAppDetails}
                style={[
                  styles.statusBadge,
                  { backgroundColor: hasNotifPermission ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)' },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: hasNotifPermission ? '#22C55E' : '#EF4444' }]}>
                  {hasNotifPermission ? 'ACTIVE' : 'FIX'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Full Screen Intent */}
            <View style={styles.diagRow}>
              <View style={styles.diagLeft}>
                <Ionicons
                  name="phone-portrait-outline"
                  size={20}
                  color={canFullScreen ? '#22C55E' : '#F59E0B'}
                  style={styles.rowIcon}
                />
                <View>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Full-Screen Intent</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    {canFullScreen ? 'Can ring over lock screen' : 'Needs system permission'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={openAppDetails}
                style={[
                  styles.statusBadge,
                  { backgroundColor: canFullScreen ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)' },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: canFullScreen ? '#22C55E' : '#F59E0B' }]}>
                  {canFullScreen ? 'ALLOWED' : 'GRANT'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Battery Optimization */}
            <View style={styles.diagRow}>
              <View style={styles.diagLeft}>
                <Ionicons
                  name={isBatteryOptimized ? 'battery-dead-outline' : 'battery-charging-outline'}
                  size={20}
                  color={isBatteryOptimized ? '#F59E0B' : '#22C55E'}
                  style={styles.rowIcon}
                />
                <View>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Battery Optimization</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    {isBatteryOptimized ? 'Optimized (May delay killed calls)' : 'Unrestricted (Recommended)'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={openBatterySettings}
                style={[
                  styles.statusBadge,
                  { backgroundColor: isBatteryOptimized ? 'rgba(245, 158, 11, 0.15)' : 'rgba(34, 197, 94, 0.15)' },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: isBatteryOptimized ? '#F59E0B' : '#22C55E' }]}>
                  {isBatteryOptimized ? 'DISABLE' : 'OPTIMAL'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Xiaomi / HyperOS Specific Guidance */}
        {isXiaomi && (
          <View style={styles.sectionWrap}>
            <Text style={[styles.sectionLabel, { color: colors.accent }]}>XIAOMI / HYPEROS REQUIRED SETTINGS</Text>
            <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {/* Autostart */}
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => launchOemIntent('miui.intent.action.OP_AUTO_START')}
              >
                <View style={styles.diagLeft}>
                  <Ionicons name="flash-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>Enable Autostart</Text>
                    <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                      Allows Voxora to start automatically when an incoming call wake signal arrives.
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
              </TouchableOpacity>

              <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

              {/* Display pop-up windows */}
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() =>
                  launchOemIntent('miui.intent.action.APP_PERM_EDITOR', [
                    { key: 'extra_pkgname', value: 'com.voxora.com' },
                  ])
                }
              >
                <View style={styles.diagLeft}>
                  <Ionicons name="layers-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      Display Pop-up Windows
                    </Text>
                    <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                      Required for showing incoming call screen over lock screen and other apps.
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
              </TouchableOpacity>

              <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

              {/* Battery Saver -> No restrictions */}
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => launchOemIntent('miui.intent.action.POWER_USAGE_SUMMARY')}
              >
                <View style={styles.diagLeft}>
                  <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>Battery Saver: No Restrictions</Text>
                    <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                      Prevents MIUI / HyperOS from killing incoming call background tasks.
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Samsung Guidance */}
        {isSamsung && (
          <View style={styles.sectionWrap}>
            <Text style={[styles.sectionLabel, { color: colors.accent }]}>SAMSUNG ONE UI SETTINGS</Text>
            <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TouchableOpacity style={styles.actionRow} onPress={openBatterySettings}>
                <View style={styles.diagLeft}>
                  <Ionicons name="battery-charging-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>Never Sleeping Apps</Text>
                    <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                      Add Voxora to &quot;Never sleeping apps&quot; under Battery &gt; Background usage limits.
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Oppo / Realme / OnePlus Guidance */}
        {(isOppo || isOnePlus) && (
          <View style={styles.sectionWrap}>
            <Text style={[styles.sectionLabel, { color: colors.accent }]}>COLOROS / OXYGENOS SETTINGS</Text>
            <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => launchOemIntent('coloros.safecenter.permission.startup.StartupAppListActivity')}
              >
                <View style={styles.diagLeft}>
                  <Ionicons name="flash-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>Startup & Background Activity</Text>
                    <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                      Allow auto-launch and background activity for Voxora.
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Vivo / iQOO Guidance */}
        {isVivo && (
          <View style={styles.sectionWrap}>
            <Text style={[styles.sectionLabel, { color: colors.accent }]}>FUNTOP / ORIGIN OS SETTINGS</Text>
            <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => launchOemIntent('com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity')}
              >
                <View style={styles.diagLeft}>
                  <Ionicons name="battery-charging-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>High Background Power Consumption</Text>
                    <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                      Allow high background power consumption in battery management.
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* General App Info Action */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>APPLICATION SETTINGS</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TouchableOpacity style={styles.actionRow} onPress={openAppDetails}>
              <View style={styles.diagLeft}>
                <Ionicons name="settings-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Open App Info Settings</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Access permissions, notifications, and battery settings directly in system settings.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Technical Explainer Callout */}
        <View style={[styles.explainerCard, { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)', borderColor: colors.border }]}>
          <View style={styles.explainerHeader}>
            <Ionicons name="information-circle-outline" size={18} color={colors.accent} />
            <Text style={[styles.explainerTitle, { color: colors.text }]}>How Voxora Calls Work</Text>
          </View>
          <Text style={[styles.explainerText, { color: colors.secondary }]}>
            When a call arrives while Voxora is closed or your device is locked, a secure high-priority FCM data wake is delivered. Voxora awakens in a headless state, verifies the call is active, and triggers a full-screen notification ringing screen.
            {'\n\n'}
            OEM battery managers (like Xiaomi HyperOS, Samsung One UI, or ColorOS) can silently discard background wakeups unless background execution is explicitly permitted.
          </Text>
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
    borderBottomWidth: 1,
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
    paddingTop: 16,
    paddingBottom: 24,
  },
  titleSection: {
    marginBottom: 24,
  },
  mainHeading: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  sectionWrap: {
    marginBottom: 20,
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
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  diagLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10,
  },
  rowIcon: {
    marginRight: 14,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  rowDivider: {
    height: 1,
    marginLeft: 50,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  explainerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginTop: 8,
  },
  explainerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  explainerTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  explainerText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
