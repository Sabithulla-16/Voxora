import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  StatusBar,
  Dimensions,
  PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Svg, { Line } from 'react-native-svg';
import { RTCView, MediaStream } from 'react-native-webrtc';
import { AppText } from '../../src/components';
import { Avatar } from '../../src/components/Avatar';
import { useTheme } from '../../src/theme';
import { callManager } from '../../src/services/calling/callManager';
import { webrtcClient } from '../../src/services/calling/webrtcClient';
import { ActiveCallInfo } from '../../src/services/calling/types';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const PIP_WIDTH = 108;
const PIP_HEIGHT = 156;
const PIP_MARGIN = 16;
const CONTROLS_AUTOHIDE_MS = 4000;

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

export default function VideoCallScreen() {
  const insets = useSafeAreaInsets();
  useTheme();

  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(
    callManager.getActiveCall()
  );
  const [localStream, setLocalStream] = useState<MediaStream | null>(
    webrtcClient.getLocalStream()
  );
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(
    webrtcClient.getRemoteStream()
  );

  const [controlsVisible, setControlsVisible] = useState(true);
  const [controlsOpacity] = useState(() => new Animated.Value(1));
  const hideControlsTimer = useRef<any>(null);
  const hasDismissedRef = useRef(false);

  // Pulse animation for recording / active indicator
  const [pulseAnim] = useState(() => new Animated.Value(0.6));

  // Draggable PiP coordinates
  const [pipPan] = useState(
    () =>
      new Animated.ValueXY({
        x: SCREEN_WIDTH - PIP_WIDTH - PIP_MARGIN,
        y: insets.top + 80,
      })
  );

  const currentPanPos = useRef({
    x: SCREEN_WIDTH - PIP_WIDTH - PIP_MARGIN,
    y: insets.top + 80,
  });

  const dismissScreen = () => {
    if (hasDismissedRef.current) return;
    hasDismissedRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/calls');
    }
  };

  // Reset controls hide timer
  const resetControlsTimer = useCallback(() => {
    if (hideControlsTimer.current) {
      clearTimeout(hideControlsTimer.current);
    }
    setControlsVisible(true);
    Animated.timing(controlsOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    hideControlsTimer.current = setTimeout(() => {
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setControlsVisible(false);
      });
    }, CONTROLS_AUTOHIDE_MS);
  }, [controlsOpacity]);

  const toggleControls = () => {
    if (controlsVisible) {
      if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current);
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        setControlsVisible(false);
      });
    } else {
      resetControlsTimer();
    }
  };

  // Setup PiP PanResponder for snapping to corners
  /* eslint-disable react-hooks/refs */
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) => {
          return Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4;
        },
        onPanResponderGrant: () => {
          resetControlsTimer();
          pipPan.setOffset({
            x: currentPanPos.current.x,
            y: currentPanPos.current.y,
          });
          pipPan.setValue({ x: 0, y: 0 });
        },
        onPanResponderMove: Animated.event([null, { dx: pipPan.x, dy: pipPan.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: (_, gesture) => {
          pipPan.flattenOffset();
          const currentX = currentPanPos.current.x + gesture.dx;
          const currentY = currentPanPos.current.y + gesture.dy;

          const minX = PIP_MARGIN;
          const maxX = SCREEN_WIDTH - PIP_WIDTH - PIP_MARGIN;
          const minY = insets.top + 70;
          const maxY = SCREEN_HEIGHT - insets.bottom - PIP_HEIGHT - 120;

          // Determine closest corner
          const snapX = currentX < SCREEN_WIDTH / 2 ? minX : maxX;
          const snapY = currentY < SCREEN_HEIGHT / 2 ? minY : maxY;

          currentPanPos.current = { x: snapX, y: snapY };

          Animated.spring(pipPan, {
            toValue: { x: snapX, y: snapY },
            bounciness: 6,
            speed: 14,
            useNativeDriver: false,
          }).start();
        },
      }),
    [insets.bottom, insets.top, pipPan, resetControlsTimer]
  );

  // Pulse loop
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.4,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [pulseAnim]);

  // Subscribe to call updates
  useEffect(() => {
    hideControlsTimer.current = setTimeout(() => {
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setControlsVisible(false);
      });
    }, CONTROLS_AUTOHIDE_MS);

    const unsub = callManager.subscribe((call) => {
      setActiveCall(call);
      setLocalStream(webrtcClient.getLocalStream());
      setRemoteStream(webrtcClient.getRemoteStream());

      if (!call || call.state === 'ended') {
        setTimeout(() => {
          dismissScreen();
        }, 800);
      }
    });

    return () => {
      if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current);
      unsub();
    };
  }, [controlsOpacity]);

  const handleEndCall = async () => {
    await callManager.endCall();
    dismissScreen();
  };

  const handleToggleMute = () => {
    resetControlsTimer();
    callManager.toggleMute();
  };

  const handleToggleCamera = () => {
    resetControlsTimer();
    callManager.toggleCamera();
    setLocalStream(webrtcClient.getLocalStream());
  };

  const handleFlipCamera = () => {
    resetControlsTimer();
    callManager.flipCamera();
  };

  const handleToggleSpeaker = async () => {
    resetControlsTimer();
    await callManager.toggleSpeaker();
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const displayName = activeCall?.remoteName || activeCall?.remoteNumber || 'Unknown';
  const durationText = formatTimer(activeCall?.durationSeconds || 0);

  const isConnected = activeCall?.state === 'connected';
  const isConnecting = activeCall?.state === 'connecting' || activeCall?.state === 'outgoing_ringing';
  const isRemoteCamOff = !remoteStream || activeCall?.isRemoteCameraOff;
  const isLocalCamOff = activeCall?.isLocalCameraOff;

  const remoteStreamUrl = remoteStream ? remoteStream.toURL() : '';
  const localStreamUrl = localStream ? localStream.toURL() : '';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Main Full-Screen Tap Area */}
      <TouchableOpacity
        activeOpacity={1}
        onPress={toggleControls}
        style={StyleSheet.absoluteFill}
      >
        {/* Remote Video or Fallback View */}
        {remoteStreamUrl && !isRemoteCamOff ? (
          <RTCView
            streamURL={remoteStreamUrl}
            style={StyleSheet.absoluteFill}
            objectFit="cover"
            zOrder={0}
          />
        ) : (
          <View style={[styles.remoteFallbackContainer, { backgroundColor: '#101114' }]}>
            <View style={styles.fallbackAvatarWrapper}>
              <Avatar
                name={displayName}
                imageUri={activeCall?.remoteAvatar || undefined}
                avatarKind={activeCall?.remoteAvatarKind}
                avatarValue={activeCall?.remoteAvatarValue}
                size={120}
              />
            </View>
            <AppText variant="headline" weight="bold" color="text" style={{ marginTop: 18 }}>
              {displayName}
            </AppText>
            <AppText variant="bodySm" color="secondary" style={{ marginTop: 6 }}>
              {isConnecting
                ? activeCall?.state === 'outgoing_ringing' ? 'Ringing...' : 'Connecting...'
                : 'Camera turned off'}
            </AppText>
          </View>
        )}

        {/* Scrim: Top Vignette */}
        <View style={[styles.topScrim, { height: insets.top + 90 }]} pointerEvents="none" />

        {/* Scrim: Bottom Vignette */}
        <View style={[styles.bottomScrim, { height: insets.bottom + 140 }]} pointerEvents="none" />
      </TouchableOpacity>

      {/* Floating Top Header (Stitch Design) */}
      <Animated.View
        style={[
          styles.floatingHeader,
          { top: insets.top + 10, opacity: controlsOpacity },
        ]}
        pointerEvents={controlsVisible ? 'auto' : 'none'}
      >
        {/* Left / Top Row: Soundwave Mark + Branding */}
        <View style={styles.headerLeftRow}>
          <View style={styles.brandBadge}>
            <VoxoraBrandWave size={16} color="#E58B6D" />
          </View>
          <View style={{ marginLeft: 8 }}>
            <AppText variant="caption" weight="bold" style={{ color: '#FFFFFF', letterSpacing: 0.8 }}>
              VOXORA
            </AppText>
            <AppText variant="caption" style={{ color: 'rgba(255, 255, 255, 0.6)', fontSize: 10 }}>
              WebRTC Video
            </AppText>
          </View>
        </View>

        {/* Quality / Status Pill */}
        <View style={styles.statusPillsRow}>
          {activeCall?.qualityWarning ? (
            <View style={[styles.pillBadge, { backgroundColor: 'rgba(239, 68, 68, 0.35)', borderColor: '#EF4444' }]}>
              <Ionicons name="warning" size={11} color="#EF4444" style={{ marginRight: 4 }} />
              <AppText variant="caption" weight="semibold" style={{ color: '#FFFFFF', fontSize: 10 }}>
                {activeCall.qualityWarning}
              </AppText>
            </View>
          ) : (
            <View style={[styles.pillBadge, { backgroundColor: 'rgba(0, 0, 0, 0.45)', borderColor: 'rgba(255, 255, 255, 0.15)' }]}>
              <View style={[styles.activeGreenDot, { marginRight: 5 }]} />
              <AppText variant="caption" weight="medium" style={{ color: '#FFFFFF', fontSize: 10 }}>
                HD · 24fps
              </AppText>
            </View>
          )}

          {/* E2EE Lock Pill */}
          <View style={[styles.pillBadge, { backgroundColor: 'rgba(0, 0, 0, 0.45)', borderColor: 'rgba(255, 255, 255, 0.15)', marginLeft: 6 }]}>
            <Ionicons name="shield-checkmark" size={11} color="#10B981" style={{ marginRight: 4 }} />
            <AppText variant="caption" weight="medium" style={{ color: 'rgba(255, 255, 255, 0.85)', fontSize: 10 }}>
              E2EE
            </AppText>
          </View>
        </View>
      </Animated.View>

      {/* Floating Contact Card at Top-Left (Stitch Design) */}
      <Animated.View
        style={[
          styles.contactCard,
          { top: insets.top + 60, opacity: controlsOpacity },
        ]}
        pointerEvents={controlsVisible ? 'auto' : 'none'}
      >
        <Avatar
          name={displayName}
          imageUri={activeCall?.remoteAvatar || undefined}
          avatarKind={activeCall?.remoteAvatarKind}
          avatarValue={activeCall?.remoteAvatarValue}
          size={36}
        />
        <View style={{ marginLeft: 10, flexShrink: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppText variant="subhead" weight="semibold" style={{ color: '#FFFFFF' }} numberOfLines={1}>
              {displayName}
            </AppText>
            <View style={[styles.activeGreenDot, { marginLeft: 6 }]} />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
            <Animated.View style={[styles.pulseRedDot, { opacity: pulseAnim }]} />
            <AppText variant="caption" weight="medium" style={{ color: 'rgba(255, 255, 255, 0.75)', fontSize: 11, marginLeft: 5 }}>
              {isConnected ? durationText : isConnecting ? 'Calling...' : 'Reconnecting...'}
            </AppText>
          </View>
        </View>
      </Animated.View>

      {/* Draggable PiP Self-View */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.pipContainer,
          {
            transform: pipPan.getTranslateTransform(),
          },
        ]}
      >
        {localStreamUrl && !isLocalCamOff ? (
          <RTCView
            streamURL={localStreamUrl}
            style={StyleSheet.absoluteFill}
            objectFit="cover"
            mirror={activeCall?.isFrontCamera !== false}
            zOrder={1}
          />
        ) : (
          <View style={styles.pipPlaceholder}>
            <Ionicons name="videocam-off" size={24} color="rgba(255, 255, 255, 0.4)" />
            <AppText variant="caption" style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: 9, marginTop: 4 }}>
              Camera Off
            </AppText>
          </View>
        )}

        {/* Small camera flip overlay on PiP */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleFlipCamera}
          style={styles.pipFlipBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="camera-reverse" size={14} color="#FFFFFF" />
        </TouchableOpacity>
      </Animated.View>

      {/* Floating Bottom Control Dock (Stitch Design) */}
      <Animated.View
        style={[
          styles.bottomDockWrapper,
          {
            bottom: insets.bottom + 20,
            opacity: controlsOpacity,
          },
        ]}
        pointerEvents={controlsVisible ? 'auto' : 'none'}
      >
        <View style={styles.dockBar}>
          {/* Mute Mic */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleToggleMute}
            style={[
              styles.dockBtn,
              activeCall?.isMuted && styles.dockBtnActiveRed,
            ]}
          >
            <Ionicons
              name={activeCall?.isMuted ? 'mic-off' : 'mic'}
              size={22}
              color={activeCall?.isMuted ? '#EF4444' : '#FFFFFF'}
            />
          </TouchableOpacity>

          {/* Toggle Video Camera */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleToggleCamera}
            style={[
              styles.dockBtn,
              activeCall?.isLocalCameraOff && styles.dockBtnActiveRed,
            ]}
          >
            <Ionicons
              name={activeCall?.isLocalCameraOff ? 'videocam-off' : 'videocam'}
              size={22}
              color={activeCall?.isLocalCameraOff ? '#EF4444' : '#FFFFFF'}
            />
          </TouchableOpacity>

          {/* Flip Camera */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleFlipCamera}
            style={styles.dockBtn}
          >
            <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
          </TouchableOpacity>

          {/* Loudspeaker / Audio Route */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleToggleSpeaker}
            style={[
              styles.dockBtn,
              activeCall?.isSpeakerOn && styles.dockBtnActiveAccent,
            ]}
          >
            <Ionicons
              name={activeCall?.isSpeakerOn ? 'volume-high' : 'volume-medium-outline'}
              size={22}
              color={activeCall?.isSpeakerOn ? '#E58B6D' : '#FFFFFF'}
            />
          </TouchableOpacity>

          {/* End Call Button */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleEndCall}
            style={styles.endCallBtn}
          >
            <Ionicons name="call" size={26} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0D0E11',
  },
  remoteFallbackContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackAvatarWrapper: {
    padding: 6,
    borderRadius: 72,
    borderWidth: 2,
    borderColor: 'rgba(229, 139, 109, 0.4)',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  bottomScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  floatingHeader: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(229, 139, 109, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(229, 139, 109, 0.3)',
  },
  statusPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  activeGreenDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#22C55E',
  },
  pulseRedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  contactCard: {
    position: 'absolute',
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 24,
    backgroundColor: 'rgba(16, 17, 20, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    maxWidth: SCREEN_WIDTH * 0.65,
  },
  pipContainer: {
    position: 'absolute',
    width: PIP_WIDTH,
    height: PIP_HEIGHT,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#1E2026',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 8,
  },
  pipPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#16171B',
  },
  pipFlipBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomDockWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  dockBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(22, 23, 27, 0.88)',
    borderRadius: 34,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    width: '100%',
    maxWidth: 380,
  },
  dockBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dockBtnActiveRed: {
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  dockBtnActiveAccent: {
    backgroundColor: 'rgba(229, 139, 109, 0.22)',
    borderWidth: 1,
    borderColor: '#E58B6D',
  },
  endCallBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 6,
  },
});
