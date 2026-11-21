import React, { useEffect, useState, useRef } from 'react';
import { Animated, View, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';
import { wsClient, WebSocketState } from '../../services/websocket/client';
import { serverHealth } from '../../services/api/serverHealth';
import { accountScope } from '../../services/accounts/accountScope';

export const OfflineBanner: React.FC = () => {
  const { colors, isDark } = useTheme();
  const [status, setStatus] = useState<'online' | 'connecting' | 'offline'>('online');
  const slideAnim = useRef(new Animated.Value(-50)).current;
  const isGracePeriod = useRef(true);

  useEffect(() => {
    // 2.5-second launch grace period to allow the initial connection / TLS handshake
    // to complete after splash screen without flashing a false "No connection" banner.
    const graceTimer = setTimeout(() => {
      isGracePeriod.current = false;
      updateBannerStatus();
    }, 2500);

    const updateBannerStatus = (wsState?: WebSocketState) => {
      const ws = wsState ?? wsClient.getState();
      const health = serverHealth.getState();
      const hasAccount = !!accountScope.getActiveScope();

      if (ws === 'connected' || ws === 'authenticated') {
        isGracePeriod.current = false;
        setStatus('online');
      } else if (isGracePeriod.current) {
        // Suppress offline banner during initial launch
        setStatus('online');
      } else if (ws === 'connecting' || health.isWaking) {
        setStatus('connecting');
      } else if (hasAccount) {
        setStatus('offline');
      } else {
        setStatus('online');
      }
    };

    // Initial state check
    updateBannerStatus();

    // Listen to WebSocket state
    const unsubWs = wsClient.onStateChange((state) => {
      updateBannerStatus(state);
    });

    // Listen to server health state
    const unsubHealth = serverHealth.subscribe(() => {
      updateBannerStatus();
    });

    return () => {
      clearTimeout(graceTimer);
      unsubWs();
      unsubHealth();
    };
  }, []);

  const isVisible = status !== 'online';

  useEffect(() => {
    Animated.timing(slideAnim, {
      toValue: isVisible ? 0 : -50,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [isVisible]);

  const message =
    status === 'connecting'
      ? 'Connecting to Voxora...'
      : 'No connection. Messages will send when you are back online.';

  return (
    <Animated.View
      style={[
        styles.banner,
        {
          backgroundColor: status === 'connecting' ? '#F59E0B' : colors.error,
          transform: [{ translateY: slideAnim }],
        },
      ]}
      pointerEvents="none"
    >
      <Ionicons
        name={status === 'connecting' ? 'sync-outline' : 'cloud-offline-outline'}
        size={14}
        color="#FFFFFF"
        style={{ marginRight: 6 }}
      />
      <AppText
        variant="caption"
        weight="medium"
        customColor="#FFFFFF"
        style={styles.text}
        numberOfLines={1}
      >
        {message}
      </AppText>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: Platform.OS === 'ios' ? 44 : 28,
    paddingBottom: 6,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9998,
    elevation: 8,
  },
  text: {
    fontSize: 12,
  },
});
