/* eslint-disable react-hooks/refs */
import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Svg, { Line } from 'react-native-svg';
import { Screen, AppText } from '../../src/components';
import { Avatar } from '../../src/components/Avatar';
import { useTheme } from '../../src/theme';
import { callManager } from '../../src/services/calling/callManager';
import { ActiveCallInfo } from '../../src/services/calling/types';

/**
 * Exact Geometric Sound-Wave Brand Mark from Stitch:
 * 5 vertical frequency bars with rounded caps
 */
function VoxoraBrandWave({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="4" y1="10" x2="4" y2="14" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      <Line x1="8" y1="7" x2="8" y2="17" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      <Line x1="12" y1="4" x2="12" y2="20" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      <Line x1="16" y1="8" x2="16" y2="16" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      <Line x1="20" y1="11" x2="20" y2="13" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
    </Svg>
  );
}

export default function IncomingCallScreen() {
  const { isDark } = useTheme();
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(
    callManager.getActiveCall()
  );

  const hasDismissedRef = useRef(false);

  // Animation values
  const ring1Scale = useRef(new Animated.Value(0.92)).current;
  const ring1Opacity = useRef(new Animated.Value(0.75)).current;
  const ring2Scale = useRef(new Animated.Value(1.0)).current;
  const ring2Opacity = useRef(new Animated.Value(0.45)).current;
  const ring3Scale = useRef(new Animated.Value(1.1)).current;
  const ring3Opacity = useRef(new Animated.Value(0.25)).current;

  const floatY = useRef(new Animated.Value(0)).current;
  const acceptScale = useRef(new Animated.Value(1)).current;

  // EQ bars
  const eq1 = useRef(new Animated.Value(6)).current;
  const eq2 = useRef(new Animated.Value(12)).current;
  const eq3 = useRef(new Animated.Value(4)).current;

  const dismissScreen = () => {
    if (hasDismissedRef.current) return;
    hasDismissedRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/calls');
    }
  };

  useEffect(() => {
    // Acoustic wave rings loop
    const animateRings = () => {
      Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.parallel([
              Animated.timing(ring1Scale, { toValue: 1.15, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
              Animated.timing(ring1Opacity, { toValue: 0.28, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(ring1Scale, { toValue: 0.92, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
              Animated.timing(ring1Opacity, { toValue: 0.75, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
          ]),
          Animated.sequence([
            Animated.delay(400),
            Animated.parallel([
              Animated.timing(ring2Scale, { toValue: 1.36, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
              Animated.timing(ring2Opacity, { toValue: 0.12, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(ring2Scale, { toValue: 1.0, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
              Animated.timing(ring2Opacity, { toValue: 0.45, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
          ]),
          Animated.sequence([
            Animated.delay(800),
            Animated.parallel([
              Animated.timing(ring3Scale, { toValue: 1.58, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
              Animated.timing(ring3Opacity, { toValue: 0.04, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
            Animated.parallel([
              Animated.timing(ring3Scale, { toValue: 1.1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
              Animated.timing(ring3Opacity, { toValue: 0.25, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
          ]),
        ])
      ).start();
    };

    // Avatar gentle float loop
    const animateFloat = () => {
      Animated.loop(
        Animated.sequence([
          Animated.timing(floatY, { toValue: -5, duration: 1900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(floatY, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ])
      ).start();
    };

    // Accept button breathing pulse loop
    const animateAccept = () => {
      Animated.loop(
        Animated.sequence([
          Animated.timing(acceptScale, { toValue: 1.06, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(acceptScale, { toValue: 1.0, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ])
      ).start();
    };

    // EQ bars loop
    const animateEq = () => {
      Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(eq1, { toValue: 14, duration: 400, useNativeDriver: false }),
            Animated.timing(eq1, { toValue: 5, duration: 450, useNativeDriver: false }),
          ]),
          Animated.sequence([
            Animated.timing(eq2, { toValue: 4, duration: 350, useNativeDriver: false }),
            Animated.timing(eq2, { toValue: 15, duration: 500, useNativeDriver: false }),
          ]),
          Animated.sequence([
            Animated.timing(eq3, { toValue: 13, duration: 500, useNativeDriver: false }),
            Animated.timing(eq3, { toValue: 6, duration: 400, useNativeDriver: false }),
          ]),
        ])
      ).start();
    };

    animateRings();
    animateFloat();
    animateAccept();
    animateEq();
  }, []);

  useEffect(() => {
    const unsub = callManager.subscribe((call) => {
      setActiveCall(call);
      if (!call) {
        dismissScreen();
      } else if (call.state === 'connected') {
        if (!hasDismissedRef.current) {
          hasDismissedRef.current = true;
          if (call.kind === 'video') {
            router.replace('/calls/video');
          } else {
            router.replace('/calls/active');
          }
        }
      } else if (call.state === 'ended') {
        dismissScreen();
      }
    });
    return unsub;
  }, []);

  const handleAccept = async () => {
    await callManager.acceptCall();
  };

  const handleAcceptVoiceOnly = async () => {
    await callManager.acceptCall({ answerWithVoiceOnly: true });
  };

  const handleDecline = async () => {
    dismissScreen();
    await callManager.declineCall();
  };

  const handleReplyWithMessage = async () => {
    const targetNumber = activeCall?.remoteNumber;
    dismissScreen();
    await callManager.declineCall();
    if (targetNumber) {
      router.push({
        pathname: '/chats/[conversationId]',
        params: { conversationId: targetNumber },
      });
    }
  };

  const isVideo = activeCall?.kind === 'video';
  const displayName = activeCall?.remoteName || activeCall?.remoteNumber || 'Unknown Caller';
  const displayPhone = activeCall?.remoteName ? activeCall.remoteNumber : '';

  const accentColor = isDark ? '#E58B6D' : '#D97757';
  const accentDim = isDark ? 'rgba(229, 139, 109, 0.14)' : 'rgba(217, 119, 87, 0.12)';
  const surfaceColor = isDark ? '#1A1B20' : '#FFFFFF';
  const borderColor = isDark ? '#292A30' : '#E8E6E0';
  const declineColor = isDark ? '#EF4444' : '#DC2626';
  const acceptColor = isDark ? '#22C55E' : '#16A34A';
  const bgScreenColor = isDark ? '#101114' : '#F6F5F1';

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} backgroundColor={bgScreenColor} style={styles.container}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Top Header: Exact Stitch Branding */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={[styles.brandIconBox, { backgroundColor: accentDim }]}>
            <VoxoraBrandWave size={20} color={accentColor} />
          </View>
          <View>
            <AppText variant="subhead" weight="bold" color="text" style={styles.brandTitle}>
              Voxora
            </AppText>
            <AppText variant="caption" weight="medium" color="secondary" style={styles.brandSubtitle}>
              {isVideo ? 'WebRTC Video Call' : 'Private Calling'}
            </AppText>
          </View>
        </View>
      </View>

      {/* Center: Acoustic Wave Rings + Caller Avatar & Info */}
      <View style={styles.centerContainer}>
        {/* Acoustic Wave Rings */}
        <View style={styles.ringsContainer} pointerEvents="none">
          {/* Ring 3 (Outer) */}
          <Animated.View
            style={[
              styles.acousticRing,
              styles.ring3,
              {
                borderColor: accentColor,
                opacity: ring3Opacity,
                transform: [{ scale: ring3Scale }],
              },
            ]}
          />
          {/* Ring 2 (Middle) */}
          <Animated.View
            style={[
              styles.acousticRing,
              styles.ring2,
              {
                borderColor: accentColor,
                opacity: ring2Opacity,
                transform: [{ scale: ring2Scale }],
              },
            ]}
          />
          {/* Ring 1 (Inner) */}
          <Animated.View
            style={[
              styles.acousticRing,
              styles.ring1,
              {
                borderColor: accentColor,
                backgroundColor: accentDim,
                opacity: ring1Opacity,
                transform: [{ scale: ring1Scale }],
              },
            ]}
          />
        </View>

        {/* Circular Avatar with Floating Animation */}
        <Animated.View style={[styles.avatarFloatWrapper, { transform: [{ translateY: floatY }] }]}>
          <View style={[styles.avatarOuterHalo, { borderColor: accentColor }]}>
            <View style={styles.avatarCircle}>
              <Avatar
                name={displayName}
                imageUri={activeCall?.remoteAvatar || undefined}
                avatarKind={activeCall?.remoteAvatarKind}
                avatarValue={activeCall?.remoteAvatarValue}
                size={134}
              />
            </View>

            {/* E2EE Verified Shield Badge on Rim */}
            <View style={[styles.rimVerifiedBadge, { backgroundColor: '#10B981', borderColor: bgScreenColor }]}>
              <Ionicons name="checkmark" size={13} color="#FFFFFF" />
            </View>
          </View>
        </Animated.View>

        {/* Caller Name & Phone */}
        <View style={styles.callerInfoBox}>
          <AppText variant="headline" weight="bold" color="text" align="center" style={styles.callerName}>
            {displayName}
          </AppText>

          {displayPhone ? (
            <AppText variant="bodySm" color="secondary" align="center" style={styles.callerPhone}>
              {displayPhone}
            </AppText>
          ) : null}

          {/* Dynamic Call Status Pill */}
          <View style={[styles.statusPill, { backgroundColor: surfaceColor, borderColor }]}>
            {isVideo ? (
              <Ionicons name="videocam" size={15} color={accentColor} style={{ marginRight: 6 }} />
            ) : (
              <View style={styles.eqRow}>
                <Animated.View style={[styles.eqBar, { height: eq1, backgroundColor: accentColor }]} />
                <Animated.View style={[styles.eqBar, { height: eq2, backgroundColor: accentColor }]} />
                <Animated.View style={[styles.eqBar, { height: eq3, backgroundColor: accentColor }]} />
              </View>
            )}
            <AppText variant="caption" weight="semibold" color="text" style={styles.statusPillText}>
              {isVideo ? 'Incoming video call' : 'Incoming voice call'}
            </AppText>
          </View>
        </View>
      </View>

      {/* Bottom Controls */}
      <View style={styles.bottomSection}>
        {/* Answer with voice only option for video calls */}
        {isVideo ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleAcceptVoiceOnly}
            style={[styles.replyPillBtn, { backgroundColor: surfaceColor, borderColor, marginBottom: 12 }]}
          >
            <Ionicons name="mic-outline" size={15} color={accentColor} style={{ marginRight: 6 }} />
            <AppText variant="caption" weight="medium" color="text">
              Answer with voice only
            </AppText>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleReplyWithMessage}
            style={[styles.replyPillBtn, { backgroundColor: surfaceColor, borderColor }]}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={15} color={accentColor} style={{ marginRight: 6 }} />
            <AppText variant="caption" weight="medium" color="text">
              Reply with Message
            </AppText>
          </TouchableOpacity>
        )}

        {/* Primary Row: Decline & Accept */}
        <View style={styles.primaryButtonsRow}>
          {/* Decline Button */}
          <View style={styles.actionCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleDecline}
              style={[styles.actionBtn, { backgroundColor: declineColor, shadowColor: declineColor }]}
              accessibilityLabel="Decline Call"
            >
              <Ionicons name="call" size={32} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
            </TouchableOpacity>
            <AppText variant="caption" weight="semibold" color="secondary" style={styles.btnLabel}>
              Decline
            </AppText>
          </View>

          {/* Accept Button with Breathing Pulse */}
          <View style={styles.actionCol}>
            <Animated.View style={{ transform: [{ scale: acceptScale }] }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleAccept}
                style={[styles.actionBtn, { backgroundColor: acceptColor, shadowColor: acceptColor }]}
                accessibilityLabel={isVideo ? 'Accept with Video' : 'Accept Call'}
              >
                <Ionicons name={isVideo ? 'videocam' : 'call'} size={32} color="#FFFFFF" />
              </TouchableOpacity>
            </Animated.View>
            <AppText variant="caption" weight="semibold" color="secondary" style={styles.btnLabel}>
              {isVideo ? 'Accept Video' : 'Accept'}
            </AppText>
          </View>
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
  header: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 15,
    letterSpacing: 0.3,
  },
  brandSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  ringsContainer: {
    position: 'absolute',
    width: 290,
    height: 290,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acousticRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1,
  },
  ring1: {
    width: 180,
    height: 180,
  },
  ring2: {
    width: 230,
    height: 230,
  },
  ring3: {
    width: 280,
    height: 280,
  },
  avatarFloatWrapper: {
    zIndex: 10,
    marginBottom: 20,
  },
  avatarOuterHalo: {
    width: 144,
    height: 144,
    borderRadius: 72,
    borderWidth: 3,
    padding: 3,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircle: {
    width: '100%',
    height: '100%',
    borderRadius: 70,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 38,
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  rimVerifiedBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  callerInfoBox: {
    alignItems: 'center',
    zIndex: 10,
    maxWidth: 300,
  },
  callerName: {
    fontSize: 24,
    marginBottom: 4,
  },
  callerPhone: {
    fontSize: 14,
    letterSpacing: 0.5,
    fontFamily: 'monospace',
    marginBottom: 12,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 4,
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 16,
    marginRight: 8,
  },
  eqBar: {
    width: 2.5,
    borderRadius: 2,
  },
  statusPillText: {
    fontSize: 12,
  },
  bottomSection: {
    paddingHorizontal: 28,
    paddingBottom: 36,
    alignItems: 'center',
  },
  replyPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 24,
    borderWidth: 1,
    marginBottom: 32,
  },
  primaryButtonsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  actionCol: {
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 7,
  },
  btnLabel: {
    fontSize: 12,
    letterSpacing: 0.3,
  },
});
