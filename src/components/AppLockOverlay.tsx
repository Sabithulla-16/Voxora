import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Animated,
  Vibration,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { VoxoraLogo } from './VoxoraLogo';
import { hapticFeedback } from '../services/haptics';
import { securityService } from '../services/security/securityService';
import { settingsRepository } from '../database/repositories/settingsRepository';
import { callManager } from '../services/calling/callManager';

const PIN_LENGTH = 4;

export function AppLockOverlay() {
  const { colors, isDark } = useTheme();
  const [isLocked, setIsLocked] = useState(false);
  const [isCallActive, setIsCallActive] = useState(() => {
    const active = callManager.getActiveCall();
    return !!active && active.state !== 'ended';
  });
  const [pin, setPin] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [shakeAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const unsub = callManager.subscribe((call) => {
      setIsCallActive(!!call && call.state !== 'ended');
    });
    return unsub;
  }, []);

  // Initialize security service with current settings & subscribe
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const sec = await settingsRepository.getSecuritySettings();
        await securityService.init({
          appLockEnabled: sec.appLockEnabled,
          autoLockTimeout: sec.autoLockTimeout,
        });
      } catch {
        // Ignore initialization error
      }
    })();

    const unsubscribe = securityService.subscribeToLock((locked) => {
      if (mounted) {
        setIsLocked(locked);
        if (locked) {
          setPin('');
          setErrorMessage(null);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const triggerShake = useCallback(() => {
    try {
      Vibration.vibrate(50);
    } catch {}

    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 14, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -14, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const handleKeyPress = useCallback(
    async (digit: string) => {
      if (isVerifying || pin.length >= PIN_LENGTH) return;
      hapticFeedback.typing();

      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMessage(null);

      if (nextPin.length === PIN_LENGTH) {
        setIsVerifying(true);
        try {
          const isValid = await securityService.verifyPin(nextPin);
          if (isValid) {
            hapticFeedback.navigation();
            setPin('');
            setErrorMessage(null);
            securityService.unlock();
          } else {
            hapticFeedback.impact();
            triggerShake();
            setErrorMessage('Incorrect passcode. Please try again.');
            setTimeout(() => {
              setPin('');
              setIsVerifying(false);
            }, 350);
            return;
          }
        } catch {
          setErrorMessage('Verification failed. Try again.');
          setPin('');
        }
        setIsVerifying(false);
      }
    },
    [pin, isVerifying, triggerShake]
  );

  const handleBackspace = useCallback(() => {
    if (isVerifying || pin.length === 0) return;
    hapticFeedback.typing();
    setPin((prev) => prev.slice(0, -1));
    setErrorMessage(null);
  }, [isVerifying, pin.length]);

  if (!isLocked || isCallActive) return null;

  return (
    <Modal
      visible={isLocked}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        {/* Header / Brand */}
        <View style={styles.topSection}>
          <VoxoraLogo size={48} animated={false} />
          <View style={styles.titleRow}>
            <Ionicons name="lock-closed" size={18} color={colors.accent} style={styles.lockIcon} />
            <Text style={[styles.title, { color: colors.text }]}>Voxora Locked</Text>
          </View>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Enter your 4-digit passcode to continue
          </Text>
        </View>

        {/* PIN Dots Indicator */}
        <Animated.View
          style={[
            styles.pinDotsRow,
            { transform: [{ translateX: shakeAnim }] },
          ]}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, index) => {
            const isFilled = index < pin.length;
            const hasError = !!errorMessage;
            return (
              <View
                key={index}
                style={[
                  styles.pinDot,
                  {
                    borderColor: hasError
                      ? colors.error
                      : isFilled
                      ? colors.accent
                      : colors.border,
                    backgroundColor: hasError
                      ? colors.error
                      : isFilled
                      ? colors.accent
                      : isDark
                      ? 'rgba(255,255,255,0.05)'
                      : 'rgba(0,0,0,0.03)',
                  },
                ]}
              />
            );
          })}
        </Animated.View>

        {/* Error message slot */}
        <View style={styles.errorSlot}>
          {errorMessage ? (
            <Text style={[styles.errorText, { color: colors.error }]}>
              {errorMessage}
            </Text>
          ) : (
            <Text style={styles.errorPlaceholder}> </Text>
          )}
        </View>

        {/* Keypad */}
        <View style={styles.keypadContainer}>
          {[
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
            ['empty', '0', 'backspace'],
          ].map((row, rowIndex) => (
            <View key={rowIndex} style={styles.keypadRow}>
              {row.map((key) => {
                if (key === 'empty') {
                  return <View key={key} style={styles.keyEmptyBtn} />;
                }
                if (key === 'backspace') {
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={handleBackspace}
                      style={[
                        styles.keyBtn,
                        styles.keyActionBtn,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' },
                      ]}
                      activeOpacity={0.6}
                      aria-label="Delete last digit"
                    >
                      <Ionicons name="backspace-outline" size={24} color={colors.text} />
                    </TouchableOpacity>
                  );
                }
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => handleKeyPress(key)}
                    style={[
                      styles.keyBtn,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                    activeOpacity={0.6}
                  >
                    <Text style={[styles.keyText, { color: colors.text }]}>{key}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        {/* Bottom Safety Note */}
        <View style={styles.bottomNoteRow}>
          <Ionicons name="shield-checkmark-outline" size={14} color={colors.secondary} />
          <Text style={[styles.bottomNoteText, { color: colors.secondary }]}>
            Protected by hardware-backed Keystore
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  topSection: {
    alignItems: 'center',
    marginTop: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 6,
  },
  lockIcon: {
    marginRight: 6,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
  },
  pinDotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginVertical: 12,
  },
  pinDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
  },
  errorSlot: {
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  errorPlaceholder: {
    fontSize: 13,
  },
  keypadContainer: {
    width: '100%',
    maxWidth: 320,
    gap: 16,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  keyBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  keyActionBtn: {
    borderWidth: 0,
  },
  keyEmptyBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  keyText: {
    fontSize: 26,
    fontWeight: '600',
  },
  bottomNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  bottomNoteText: {
    fontSize: 12,
  },
});
