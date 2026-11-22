/* eslint-disable react-hooks/refs */
import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  StatusBar,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Line } from 'react-native-svg';
import { Screen, AppText } from '../../src/components';
import { Avatar } from '../../src/components/Avatar';
import { useTheme } from '../../src/theme';
import { callManager } from '../../src/services/calling/callManager';
import { ActiveCallInfo } from '../../src/services/calling/types';

/**
 * Geometric Sound-Wave Brand Mark: 5 vertical frequency bars
 */
function VoxoraBrandWave({ size = 18, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="4" y1="10" x2="4" y2="14" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="8" y1="7" x2="8" y2="17" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="12" y1="4" x2="12" y2="20" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="16" y1="8" x2="16" y2="16" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="20" y1="11" x2="20" y2="13" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </Svg>
  );
}

export default function ActiveCallScreen() {
  const { colors, isDark } = useTheme();
  const params = useLocalSearchParams<{ startCallNumber?: string; kind?: string }>();
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(
    callManager.getActiveCall()
  );

  const hasDismissedRef = useRef(false);

  useEffect(() => {
    if (params.startCallNumber && !callManager.getActiveCall()) {
      const raw = params.startCallNumber.trim();
      const normalized = raw.startsWith('+') ? raw : '+' + raw.replace(/^\+*/, '');
      callManager.startCall(normalized, (params.kind as 'voice' | 'video') || 'voice');
    }
  }, [params.startCallNumber, params.kind]);

  // Sheets visibility
  const [showKeypad, setShowKeypad] = useState(false);
  const [showRoutePicker, setShowRoutePicker] = useState(false);
  const [dtmfBuffer, setDtmfBuffer] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Acoustic Wave Rings Animations
  const ring1Scale = useRef(new Animated.Value(0.96)).current;
  const ring1Opacity = useRef(new Animated.Value(0.6)).current;
  const ring2Scale = useRef(new Animated.Value(1.02)).current;
  const ring2Opacity = useRef(new Animated.Value(0.35)).current;
  const ring3Scale = useRef(new Animated.Value(1.1)).current;
  const ring3Opacity = useRef(new Animated.Value(0.2)).current;

  // Avatar float animation
  const floatY = useRef(new Animated.Value(0)).current;

  // EQ bars heights
  const eq1 = useRef(new Animated.Value(6)).current;
  const eq2 = useRef(new Animated.Value(14)).current;
  const eq3 = useRef(new Animated.Value(22)).current;
  const eq4 = useRef(new Animated.Value(10)).current;
  const eq5 = useRef(new Animated.Value(18)).current;
  const eq6 = useRef(new Animated.Value(8)).current;

  // Call ended overlay opacity
  const endedOverlayOpacity = useRef(new Animated.Value(0)).current;
  const [callEndedState, setCallEndedState] = useState<{
    duration: number;
    displayName: string;
  } | null>(null);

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
    // Rings loop
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.parallel([
            Animated.timing(ring1Scale, { toValue: 1.18, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring1Opacity, { toValue: 0.25, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(ring1Scale, { toValue: 0.96, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring1Opacity, { toValue: 0.6, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          ]),
        ]),
        Animated.sequence([
          Animated.delay(450),
          Animated.parallel([
            Animated.timing(ring2Scale, { toValue: 1.36, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring2Opacity, { toValue: 0.12, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(ring2Scale, { toValue: 1.02, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring2Opacity, { toValue: 0.35, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          ]),
        ]),
        Animated.sequence([
          Animated.delay(900),
          Animated.parallel([
            Animated.timing(ring3Scale, { toValue: 1.58, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring3Opacity, { toValue: 0.04, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(ring3Scale, { toValue: 1.1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring3Opacity, { toValue: 0.2, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          ]),
        ]),
      ])
    ).start();

    // Avatar gentle float
    Animated.loop(
      Animated.sequence([
        Animated.timing(floatY, { toValue: -5, duration: 2000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(floatY, { toValue: 0, duration: 2000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    ).start();

    // EQ bars loop
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(eq1, { toValue: 18, duration: 400, useNativeDriver: false }),
          Animated.timing(eq1, { toValue: 6, duration: 450, useNativeDriver: false }),
        ]),
        Animated.sequence([
          Animated.timing(eq2, { toValue: 6, duration: 350, useNativeDriver: false }),
          Animated.timing(eq2, { toValue: 24, duration: 550, useNativeDriver: false }),
        ]),
        Animated.sequence([
          Animated.timing(eq3, { toValue: 8, duration: 450, useNativeDriver: false }),
          Animated.timing(eq3, { toValue: 26, duration: 400, useNativeDriver: false }),
        ]),
        Animated.sequence([
          Animated.timing(eq4, { toValue: 20, duration: 500, useNativeDriver: false }),
          Animated.timing(eq4, { toValue: 5, duration: 400, useNativeDriver: false }),
        ]),
        Animated.sequence([
          Animated.timing(eq5, { toValue: 7, duration: 380, useNativeDriver: false }),
          Animated.timing(eq5, { toValue: 22, duration: 500, useNativeDriver: false }),
        ]),
        Animated.sequence([
          Animated.timing(eq6, { toValue: 16, duration: 420, useNativeDriver: false }),
          Animated.timing(eq6, { toValue: 6, duration: 480, useNativeDriver: false }),
        ]),
      ])
    ).start();
  }, []);

  useEffect(() => {
    const unsub = callManager.subscribe((call) => {
      setActiveCall(call);
      if (!call) {
        dismissScreen();
      } else if (call.state === 'ended') {
        const dName = call.remoteName || call.remoteNumber || 'Unknown';
        setCallEndedState({
          duration: call.durationSeconds,
          displayName: dName,
        });
        Animated.timing(endedOverlayOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }).start();

        // Auto dismiss after 2 seconds
        setTimeout(() => {
          dismissScreen();
        }, 1800);
      }
    });
    return unsub;
  }, []);

  const handleEndCall = async () => {
    if (activeCall?.state === 'outgoing_ringing') {
      await callManager.cancelCall();
    } else {
      await callManager.endCall();
    }
  };

  const handleRequestVideoUpgrade = async () => {
    if (activeCall?.state !== 'connected') {
      showToast('Wait until call is connected');
      return;
    }
    showToast('Requesting switch to video...');
    await callManager.requestUpgradeToVideo();
  };

  const handleToggleMute = () => {
    callManager.toggleMute();
  };

  const handleToggleSpeaker = async () => {
    await callManager.toggleSpeaker();
  };

  const handleSelectRoute = async (route: 'earpiece' | 'speaker' | 'bluetooth') => {
    setShowRoutePicker(false);
    if (route === 'speaker') {
      if (!activeCall?.isSpeakerOn) await callManager.toggleSpeaker();
    } else if (route === 'bluetooth') {
      await callManager.toggleBluetooth();
    } else {
      if (activeCall?.isSpeakerOn) await callManager.toggleSpeaker();
    }
  };

  const handleKeypadPress = (digit: string) => {
    setDtmfBuffer((prev) => (prev.length < 16 ? prev + digit : prev));
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const displayName = activeCall?.remoteName || activeCall?.remoteNumber || 'Unknown';
  const displayPhone = activeCall?.remoteName ? activeCall.remoteNumber : '';

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Status computation
  let statusText = 'Connecting...';
  let isCallConnected = false;
  if (activeCall?.state === 'outgoing_ringing') {
    statusText = 'Ringing...';
  } else if (activeCall?.state === 'connecting') {
    statusText = activeCall.direction === 'outgoing' ? 'Calling...' : 'Connecting...';
  } else if (activeCall?.state === 'reconnecting') {
    statusText = 'Reconnecting...';
  } else if (activeCall?.state === 'connected') {
    statusText = formatTimer(activeCall.durationSeconds);
    isCallConnected = true;
  } else if (activeCall?.state === 'ended') {
    statusText = 'Call ended';
  }

  // Audio route label
  let routeLabel = 'Device Ear Speaker';
  let routeIcon: keyof typeof Ionicons.glyphMap = 'ear-outline';
  if (activeCall?.isSpeakerOn) {
    routeLabel = 'Loudspeaker';
    routeIcon = 'volume-high';
  } else if (activeCall?.isBluetoothOn) {
    routeLabel = 'Bluetooth Audio';
    routeIcon = 'bluetooth';
  }

  // Colors based on Stitch
  const accentColor = isDark ? '#E58B6D' : '#D97757';
  const accentDim = isDark ? 'rgba(229, 139, 109, 0.15)' : 'rgba(217, 119, 87, 0.12)';
  const surfaceColor = isDark ? '#1A1B20' : '#FFFFFF';
  const surfaceAltColor = isDark ? '#22242B' : '#EFECE6';
  const borderColor = isDark ? '#292A30' : '#E8E6E0';
  const hangupColor = isDark ? '#E15241' : '#DC4B3B';
  const bgScreenColor = isDark ? '#101114' : '#F6F5F1';

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} backgroundColor={bgScreenColor} style={styles.container}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Screen 11 Top Bar / Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={[styles.brandIconBox, { backgroundColor: accentDim }]}>
            <VoxoraBrandWave size={18} color={accentColor} />
          </View>
          <View>
            <AppText variant="caption" weight="bold" color="text" style={styles.brandText}>
              VOXORA
            </AppText>
            <AppText variant="caption" weight="medium" color="secondary" style={styles.brandSub}>
              Direct WebRTC Audio
            </AppText>
          </View>
        </View>

        {/* E2EE Lock Badge */}
        <View style={[styles.topPill, { backgroundColor: surfaceColor, borderColor }]}>
          <Ionicons name="lock-closed" size={11} color={accentColor} style={{ marginRight: 5 }} />
          <AppText variant="caption" weight="medium" color="secondary" style={{ fontSize: 11 }}>
            E2EE
          </AppText>
        </View>
      </View>

      {/* Quality Warning if applicable */}
      {activeCall?.qualityWarning ? (
        <View style={styles.warningContainer}>
          <View style={[styles.warningPill, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: '#F59E0B' }]}>
            <Ionicons name="warning" size={12} color="#F59E0B" style={{ marginRight: 5 }} />
            <AppText variant="caption" weight="semibold" style={{ color: '#F59E0B', fontSize: 11 }}>
              {activeCall.qualityWarning}
            </AppText>
          </View>
        </View>
      ) : null}

      {/* Main Content Area: Contact & Audio Visualizer */}
      <View style={styles.centerContainer}>
        {/* Ambient Audio Sound-Wave Rings */}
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

        {/* Contact Avatar Presentation with Subtle Float */}
        <Animated.View style={[styles.avatarFloatWrapper, { transform: [{ translateY: floatY }] }]}>
          <View style={[styles.avatarOuterHalo, { borderColor: accentColor, backgroundColor: surfaceColor }]}>
            <View style={styles.avatarInnerCircle}>
              <Avatar
                name={displayName}
                imageUri={activeCall?.remoteAvatar || undefined}
                avatarKind={activeCall?.remoteAvatarKind}
                avatarValue={activeCall?.remoteAvatarValue}
                size={120}
              />
            </View>

            {/* Small E2EE Shield Lock Badge on Avatar Rim */}
            <View style={[styles.avatarRimLock, { backgroundColor: surfaceColor, borderColor: bgScreenColor }]}>
              <Ionicons name="lock-closed" size={13} color={accentColor} />
            </View>
          </View>
        </Animated.View>

        {/* Contact Info & Dynamic Call Status */}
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
            <View
              style={[
                styles.statusLiveDot,
                {
                  backgroundColor:
                    activeCall?.state === 'reconnecting'
                      ? '#F59E0B'
                      : isCallConnected
                      ? accentColor
                      : '#EF4444',
                },
              ]}
            />
            <AppText variant="caption" weight="medium" color="text" style={styles.statusText}>
              {statusText}
            </AppText>
          </View>

          {/* Muted Frequency EQ Waveform (6 bars) */}
          <View style={styles.eqRow}>
            <Animated.View style={[styles.eqBar, { height: eq1, backgroundColor: accentColor }]} />
            <Animated.View style={[styles.eqBar, { height: eq2, backgroundColor: accentColor }]} />
            <Animated.View style={[styles.eqBar, { height: eq3, backgroundColor: accentColor }]} />
            <Animated.View style={[styles.eqBar, { height: eq4, backgroundColor: accentColor }]} />
            <Animated.View style={[styles.eqBar, { height: eq5, backgroundColor: accentColor }]} />
            <Animated.View style={[styles.eqBar, { height: eq6, backgroundColor: accentColor }]} />
          </View>

          {/* Audio Route Indicator Badge */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setShowRoutePicker(true)}
            style={styles.routeBadge}
          >
            <Ionicons name={routeIcon} size={13} color={colors.secondary} style={{ marginRight: 4 }} />
            <AppText variant="caption" weight="medium" color="secondary" style={styles.routeBadgeText}>
              {routeLabel}
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {/* Call Controls Section (Bottom anchored) */}
      <View style={styles.controlsSection}>
        {/* Primary 3-Cluster Controls: Mute, Speaker, Bluetooth */}
        <View style={styles.primaryClusterRow}>
          {/* 1. Mute */}
          <View style={styles.controlCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleToggleMute}
              style={[
                styles.clusterBtn,
                {
                  backgroundColor: activeCall?.isMuted ? accentDim : surfaceColor,
                  borderColor: activeCall?.isMuted ? hangupColor : borderColor,
                },
              ]}
            >
              <Ionicons
                name={activeCall?.isMuted ? 'mic-off' : 'mic-outline'}
                size={24}
                color={activeCall?.isMuted ? hangupColor : colors.text}
              />
            </TouchableOpacity>
            <AppText
              variant="caption"
              weight="medium"
              style={[
                styles.controlLabel,
                { color: activeCall?.isMuted ? hangupColor : colors.secondary },
              ]}
            >
              {activeCall?.isMuted ? 'Muted' : 'Mute'}
            </AppText>
          </View>

          {/* 2. Speaker */}
          <View style={styles.controlCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleToggleSpeaker}
              style={[
                styles.clusterBtn,
                {
                  backgroundColor: activeCall?.isSpeakerOn ? accentColor : surfaceColor,
                  borderColor: activeCall?.isSpeakerOn ? accentColor : borderColor,
                },
              ]}
            >
              <Ionicons
                name="volume-high-outline"
                size={24}
                color={activeCall?.isSpeakerOn ? '#FFFFFF' : colors.text}
              />
            </TouchableOpacity>
            <AppText
              variant="caption"
              weight="medium"
              style={[
                styles.controlLabel,
                { color: activeCall?.isSpeakerOn ? accentColor : colors.secondary },
              ]}
            >
              Speaker
            </AppText>
          </View>

          {/* 3. Audio Route / Bluetooth */}
          <View style={styles.controlCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setShowRoutePicker(true)}
              style={[
                styles.clusterBtn,
                {
                  backgroundColor: activeCall?.isBluetoothOn ? accentDim : surfaceColor,
                  borderColor: activeCall?.isBluetoothOn ? accentColor : borderColor,
                },
              ]}
            >
              <Ionicons
                name="bluetooth"
                size={24}
                color={activeCall?.isBluetoothOn ? accentColor : colors.text}
              />
            </TouchableOpacity>
            <AppText variant="caption" weight="medium" color="secondary" style={styles.controlLabel}>
              Audio
            </AppText>
          </View>
        </View>

        {/* Secondary Controls & Prominent End Call Row */}
        <View style={styles.secondaryControlsRow}>
          {/* Keypad */}
          <View style={styles.controlCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setShowKeypad(true)}
              style={[styles.secondaryBtn, { backgroundColor: surfaceColor, borderColor }]}
            >
              <Ionicons name="keypad-outline" size={20} color={colors.text} />
            </TouchableOpacity>
            <AppText variant="caption" weight="medium" color="secondary" style={styles.secondaryLabel}>
              Keypad
            </AppText>
          </View>

          {/* End Call Button */}
          <View style={styles.controlCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleEndCall}
              style={[styles.hangupBtn, { backgroundColor: hangupColor, shadowColor: hangupColor }]}
              accessibilityLabel="End Call"
            >
              <Ionicons name="call" size={32} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
            </TouchableOpacity>
            <AppText variant="caption" weight="medium" color="secondary" style={styles.secondaryLabel}>
              End Call
            </AppText>
          </View>

          {/* Video Switch Button */}
          <View style={styles.controlCol}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleRequestVideoUpgrade}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: activeCall?.upgradePending ? accentDim : surfaceColor,
                  borderColor: activeCall?.upgradePending ? accentColor : borderColor,
                },
              ]}
            >
              <Ionicons
                name={activeCall?.upgradePending ? 'videocam' : 'videocam-outline'}
                size={20}
                color={activeCall?.upgradePending ? accentColor : colors.text}
              />
            </TouchableOpacity>
            <AppText variant="caption" weight="medium" color="secondary" style={styles.secondaryLabel}>
              {activeCall?.upgradePending ? 'Pending...' : 'Video'}
            </AppText>
          </View>
        </View>
      </View>

      {/* In-app feedback toast */}
      {toastMessage ? (
        <View style={[styles.toastContainer, { backgroundColor: surfaceColor, borderColor }]}>
          <AppText variant="caption" weight="medium" color="text">
            {toastMessage}
          </AppText>
        </View>
      ) : null}

      {/* SLIDE-UP MODAL 1: DTMF Keypad Sheet */}
      <Modal visible={showKeypad} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheetContainer, { backgroundColor: surfaceColor, borderColor }]}>
            <View style={styles.sheetHeader}>
              <AppText variant="subhead" weight="bold" color="text">
                DTMF Dialpad
              </AppText>
              <TouchableOpacity
                onPress={() => setShowKeypad(false)}
                style={[styles.sheetDoneBtn, { backgroundColor: surfaceAltColor, borderColor }]}
              >
                <AppText variant="caption" weight="semibold" color="secondary">
                  Done
                </AppText>
              </TouchableOpacity>
            </View>

            {/* Dialpad Display Buffer */}
            <View style={[styles.keypadDisplay, { borderColor }]}>
              <AppText variant="title" weight="semibold" color="text" style={styles.bufferText}>
                {dtmfBuffer || ' '}
              </AppText>
            </View>

            {/* 3x4 Matrix */}
            <View style={styles.keypadGrid}>
              {[
                { digit: '1', sub: '' },
                { digit: '2', sub: 'ABC' },
                { digit: '3', sub: 'DEF' },
                { digit: '4', sub: 'GHI' },
                { digit: '5', sub: 'JKL' },
                { digit: '6', sub: 'MNO' },
                { digit: '7', sub: 'PQRS' },
                { digit: '8', sub: 'TUV' },
                { digit: '9', sub: 'WXYZ' },
                { digit: '*', sub: '' },
                { digit: '0', sub: '+' },
                { digit: '#', sub: '' },
              ].map((k) => (
                <TouchableOpacity
                  key={k.digit}
                  activeOpacity={0.7}
                  onPress={() => handleKeypadPress(k.digit)}
                  style={[styles.keypadKey, { backgroundColor: surfaceAltColor, borderColor }]}
                >
                  <AppText variant="subhead" weight="bold" color="text">
                    {k.digit}
                  </AppText>
                  {k.sub ? (
                    <AppText variant="caption" color="secondary" style={styles.keySub}>
                      {k.sub}
                    </AppText>
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      {/* SLIDE-UP MODAL 2: Bluetooth & Audio Route Picker Sheet */}
      <Modal visible={showRoutePicker} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheetContainer, { backgroundColor: surfaceColor, borderColor }]}>
            <View style={styles.sheetHeader}>
              <AppText variant="subhead" weight="bold" color="text">
                Select Audio Route
              </AppText>
              <TouchableOpacity
                onPress={() => setShowRoutePicker(false)}
                style={[styles.sheetDoneBtn, { backgroundColor: surfaceAltColor, borderColor }]}
              >
                <AppText variant="caption" weight="semibold" color="secondary">
                  Done
                </AppText>
              </TouchableOpacity>
            </View>

            <View style={styles.routeOptionsList}>
              {/* Option 1: Earpiece */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => handleSelectRoute('earpiece')}
                style={[
                  styles.routeOptionBtn,
                  {
                    backgroundColor: !activeCall?.isSpeakerOn && !activeCall?.isBluetoothOn ? surfaceAltColor : surfaceColor,
                    borderColor: !activeCall?.isSpeakerOn && !activeCall?.isBluetoothOn ? accentColor : borderColor,
                  },
                ]}
              >
                <View style={styles.routeOptionLeft}>
                  <View style={[styles.routeIconCircle, { backgroundColor: accentDim }]}>
                    <Ionicons name="ear-outline" size={20} color={accentColor} />
                  </View>
                  <View>
                    <AppText variant="bodySm" weight="semibold" color="text">
                      Device Ear Speaker
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Default private receiver
                    </AppText>
                  </View>
                </View>
                {!activeCall?.isSpeakerOn && !activeCall?.isBluetoothOn ? (
                  <Ionicons name="checkmark-circle" size={20} color={accentColor} />
                ) : null}
              </TouchableOpacity>

              {/* Option 2: Speakerphone */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => handleSelectRoute('speaker')}
                style={[
                  styles.routeOptionBtn,
                  {
                    backgroundColor: activeCall?.isSpeakerOn ? surfaceAltColor : surfaceColor,
                    borderColor: activeCall?.isSpeakerOn ? accentColor : borderColor,
                  },
                ]}
              >
                <View style={styles.routeOptionLeft}>
                  <View style={[styles.routeIconCircle, { backgroundColor: accentDim }]}>
                    <Ionicons name="volume-high-outline" size={20} color={accentColor} />
                  </View>
                  <View>
                    <AppText variant="bodySm" weight="semibold" color="text">
                      Speakerphone
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Hands-free loudspeaker
                    </AppText>
                  </View>
                </View>
                {activeCall?.isSpeakerOn ? (
                  <Ionicons name="checkmark-circle" size={20} color={accentColor} />
                ) : null}
              </TouchableOpacity>

              {/* Option 3: Bluetooth */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => handleSelectRoute('bluetooth')}
                style={[
                  styles.routeOptionBtn,
                  {
                    backgroundColor: activeCall?.isBluetoothOn ? surfaceAltColor : surfaceColor,
                    borderColor: activeCall?.isBluetoothOn ? accentColor : borderColor,
                  },
                ]}
              >
                <View style={styles.routeOptionLeft}>
                  <View style={[styles.routeIconCircle, { backgroundColor: accentDim }]}>
                    <Ionicons name="bluetooth" size={20} color={accentColor} />
                  </View>
                  <View>
                    <AppText variant="bodySm" weight="semibold" color="text">
                      Bluetooth Headset
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Connected Bluetooth audio device
                    </AppText>
                  </View>
                </View>
                {activeCall?.isBluetoothOn ? (
                  <Ionicons name="checkmark-circle" size={20} color={accentColor} />
                ) : null}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Call Ended Notification Banner / Overlay (Exact Screen 11 Design) */}
      {callEndedState ? (
        <Animated.View
          style={[
            styles.callEndedOverlay,
            {
              backgroundColor: isDark ? 'rgba(16, 17, 20, 0.95)' : 'rgba(246, 245, 241, 0.95)',
              opacity: endedOverlayOpacity,
            },
          ]}
        >
          <View style={[styles.endedIconBox, { backgroundColor: surfaceColor, borderColor }]}>
            <Ionicons name="call" size={28} color="#DC4B3B" style={{ transform: [{ rotate: '135deg' }] }} />
          </View>
          <AppText variant="title" weight="bold" color="text" style={styles.endedTitle}>
            Call Ended
          </AppText>
          <AppText variant="bodySm" color="secondary" style={styles.endedSummary}>
            Duration: {formatTimer(callEndedState.duration)} • {callEndedState.displayName}
          </AppText>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={dismissScreen}
            style={[styles.returnToChatBtn, { backgroundColor: accentColor }]}
          >
            <AppText variant="caption" weight="bold" style={{ color: '#FFFFFF' }}>
              Return to Chat
            </AppText>
          </TouchableOpacity>
        </Animated.View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    fontSize: 12,
    letterSpacing: 0.8,
  },
  brandSub: {
    fontSize: 10,
    marginTop: 0.5,
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  warningContainer: {
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 4,
  },
  warningPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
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
    width: 165,
    height: 165,
  },
  ring2: {
    width: 220,
    height: 220,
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
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 2,
    padding: 3,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  avatarInnerCircle: {
    width: '100%',
    height: '100%',
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 34,
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  avatarRimLock: {
    position: 'absolute',
    bottom: 0,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  callerInfoBox: {
    alignItems: 'center',
    zIndex: 10,
    maxWidth: 300,
  },
  callerName: {
    fontSize: 24,
    marginBottom: 2,
  },
  callerPhone: {
    fontSize: 13,
    fontFamily: 'monospace',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
  },
  statusLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 7,
  },
  statusText: {
    fontSize: 12,
    letterSpacing: 0.3,
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    marginTop: 12,
  },
  eqBar: {
    width: 3.5,
    borderRadius: 2,
  },
  routeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  routeBadgeText: {
    fontSize: 11,
  },
  controlsSection: {
    paddingHorizontal: 28,
    paddingBottom: 28,
    alignItems: 'center',
  },
  primaryClusterRow: {
    width: '100%',
    maxWidth: 290,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  controlCol: {
    alignItems: 'center',
  },
  clusterBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  controlLabel: {
    fontSize: 11,
    marginTop: 6,
  },
  secondaryControlsRow: {
    width: '100%',
    maxWidth: 280,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  secondaryBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hangupBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 7,
  },
  secondaryLabel: {
    fontSize: 10,
    marginTop: 4,
  },
  toastContainer: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    zIndex: 100,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 36,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sheetDoneBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  keypadDisplay: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    marginBottom: 16,
  },
  bufferText: {
    fontSize: 22,
    letterSpacing: 2,
    fontFamily: 'monospace',
  },
  keypadGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    maxWidth: 280,
    alignSelf: 'center',
  },
  keypadKey: {
    width: '30%',
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySub: {
    fontSize: 9,
    marginTop: 1,
  },
  routeOptionsList: {
    gap: 10,
  },
  routeOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  routeOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  routeIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callEndedOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  endedIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  endedTitle: {
    fontSize: 22,
    marginBottom: 4,
  },
  endedSummary: {
    fontSize: 13,
    marginBottom: 24,
  },
  returnToChatBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    elevation: 4,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
});
