import React, { useEffect, useState, useRef } from 'react';
import { Animated, View, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';
import { wsClient } from '../../services/websocket/client';
import { serverHealth } from '../../services/api/serverHealth';

export const OfflineBanner: React.FC = () => {
  const { colors, isDark } = useTheme();
  const [status, setStatus] = useState<'online' | 'connecting' | 'offline'>('online');
  const slideAnim = useRef(new Animated.Value(-50)).current;

  useEffect(() => {
    // Listen to WebSocket state
    const unsubWs = wsClient.onStateChange((state) => {
      if (state === 'connected') {
        setStatus('online');
      } else if (state === 'connecting') {
        setStatus('connecting');
      } else {
        setStatus('offline');
      }
    });

    // Listen to server health state
    const unsubHealth = serverHealth.subscribe((health) => {
      if (health.status === 'error') {
        setStatus('offline');
      } else if (health.isWaking) {
        setStatus('connecting');
      }
    });

    return () => {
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
