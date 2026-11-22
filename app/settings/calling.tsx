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
  PermissionsAndroid,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import { settingsRepository, CallingSettings } from '../../src/database/repositories/settingsRepository';
import { wsClient } from '../../src/services/websocket/client';

export default function CallingSettingsScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();

  const [settings, setSettings] = useState<CallingSettings>({
    useLessDataForCalls: false,
    alwaysRelayCalls: false,
    speakerDefaultVideo: true,
  });

  const [hasMicPermission, setHasMicPermission] = useState<boolean>(true);
  const [hasCamPermission, setHasCamPermission] = useState<boolean>(true);
  const [isWsConnected, setIsWsConnected] = useState<boolean>(
    wsClient.getState() === 'authenticated' || wsClient.getState() === 'connected'
  );

  useEffect(() => {
    let isMounted = true;
    settingsRepository.getCallingSettings().then((s) => {
      if (isMounted) setSettings(s);
    });

    if (Platform.OS === 'android') {
      Promise.all([
        PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO),
        PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA),
      ])
        .then(([micGranted, camGranted]) => {
          if (isMounted) {
            setHasMicPermission(micGranted);
            setHasCamPermission(camGranted);
          }
        })
        .catch(() => {});
    }

    const unsubWs = wsClient.onStateChange((state) => {
      if (isMounted) {
        setIsWsConnected(state === 'authenticated' || state === 'connected');
      }
    });

    return () => {
      isMounted = false;
      unsubWs();
    };
  }, []);

  const handleToggleLessData = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, useLessDataForCalls: val }));
    await settingsRepository.updateCallingSettings({ useLessDataForCalls: val });
  }, []);

  const handleToggleAlwaysRelay = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, alwaysRelayCalls: val }));
    await settingsRepository.updateCallingSettings({ alwaysRelayCalls: val });
  }, []);

  const handleToggleSpeaker = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, speakerDefaultVideo: val }));
    await settingsRepository.updateCallingSettings({ speakerDefaultVideo: val });
  }, []);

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

        <Text style={[styles.headerTitle, { color: colors.text }]}>Network & Calling</Text>

        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ----------------------------------------------------------- */}
        {/* TITLE SECTION                                               */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.titleSection}>
          <Text style={[styles.mainHeading, { color: colors.text }]}>
            Calls & <Text style={{ color: colors.accent }}>Data.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Configure call quality, bandwidth usage, and connection privacy.
          </Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 1: CALL DATA & PERFORMANCE                          */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>DATA USAGE & AUDIO</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Row: Use Less Data */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="cellular-outline"
                  size={20}
                  color={settings.useLessDataForCalls ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Use less data for calls</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Caps video bitrate to 350 kbps and audio to reduce cellular data consumption.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.useLessDataForCalls}
                onValueChange={handleToggleLessData}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Speaker Default Video */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="volume-high-outline"
                  size={20}
                  color={settings.speakerDefaultVideo ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Loudspeaker for video</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Automatically routes video calls through loudspeaker when answered.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.speakerDefaultVideo}
                onValueChange={handleToggleSpeaker}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2: PRIVACY & ROUTING                                */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>PRIVACY & IP PROTECTION</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Row: Always Relay Calls */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={20}
                  color={settings.alwaysRelayCalls ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Always relay calls</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Relays all calls through Voxora servers to avoid revealing your IP address to your contact.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.alwaysRelayCalls}
                onValueChange={handleToggleAlwaysRelay}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 3: HARDWARE PERMISSIONS                             */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>CALL PERMISSIONS</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Microphone row */}
            <View style={styles.statusRow}>
              <View style={styles.statusRowLeft}>
                <Ionicons name="mic-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Microphone</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Required for one-to-one voice and video calls.
                  </Text>
                </View>
              </View>
              <View style={[styles.badgePill, { backgroundColor: hasMicPermission ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)' }]}>
                <Text style={[styles.badgePillText, { color: hasMicPermission ? '#10B981' : '#EF4444' }]}>
                  {hasMicPermission ? 'Granted' : 'Denied'}
                </Text>
              </View>
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Camera row */}
            <View style={styles.statusRow}>
              <View style={styles.statusRowLeft}>
                <Ionicons name="videocam-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Camera</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Required for high-definition video calls.
                  </Text>
                </View>
              </View>
              <View style={[styles.badgePill, { backgroundColor: hasCamPermission ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)' }]}>
                <Text style={[styles.badgePillText, { color: hasCamPermission ? '#10B981' : '#EF4444' }]}>
                  {hasCamPermission ? 'Granted' : 'Denied'}
                </Text>
              </View>
            </View>

            {(!hasMicPermission || !hasCamPermission) && (
              <>
                <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
                <TouchableOpacity
                  style={styles.openSettingsBtn}
                  onPress={() => Linking.openSettings()}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.openSettingsText, { color: colors.accent }]}>
                    Open System App Permissions
                  </Text>
                  <Ionicons name="open-outline" size={16} color={colors.accent} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 4: NETWORK & PROTOCOL DIAGNOSTICS                   */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>NETWORK DIAGNOSTICS</Text>
          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Signaling Server */}
            <View style={styles.statusRow}>
              <View style={styles.statusRowLeft}>
                <Ionicons name="radio-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Signaling Server</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    wss://voxora-backend-cblo.onrender.com
                  </Text>
                </View>
              </View>
              <View style={styles.liveDotWrap}>
                <View style={[styles.liveDot, { backgroundColor: isWsConnected ? '#10B981' : '#EF4444' }]} />
                <Text style={[styles.liveText, { color: isWsConnected ? '#10B981' : '#EF4444' }]}>
                  {isWsConnected ? 'Connected' : 'Offline'}
                </Text>
              </View>
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Encryption & Security */}
            <View style={styles.statusRow}>
              <View style={styles.statusRowLeft}>
                <Ionicons name="lock-closed-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Media Encryption</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    WebRTC DTLS-SRTP End-to-End Encrypted
                  </Text>
                </View>
              </View>
              <View style={[styles.badgePill, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                <Text style={[styles.badgePillText, { color: '#10B981' }]}>E2EE</Text>
              </View>
            </View>
          </View>
        </View>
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
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  headerSpacer: {
    width: 38,
  },
  scrollContent: {
    paddingBottom: 48,
  },
  titleSection: {
    marginTop: 12,
    marginBottom: 24,
  },
  mainHeading: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  sectionWrap: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 4,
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
    alignItems: 'flex-start',
    flex: 1,
    marginRight: 12,
  },
  rowIcon: {
    marginTop: 2,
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
    lineHeight: 16,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 50,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  statusRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  badgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  liveDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  liveText: {
    fontSize: 12,
    fontWeight: '600',
  },
  openSettingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  openSettingsText: {
    fontSize: 14,
    fontWeight: '600',
    marginRight: 6,
  },
});
