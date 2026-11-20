import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Modal,
  Platform,
  Vibration,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import {
  settingsRepository,
  SecuritySettings,
  AutoLockTimeout,
} from '../../src/database/repositories/settingsRepository';
import { securityService } from '../../src/services/security/securityService';

const PIN_LENGTH = 4;

const TIMEOUT_LABELS: Record<AutoLockTimeout, string> = {
  immediately: 'Immediately',
  '1_min': 'After 1 minute',
  '5_min': 'After 5 minutes',
  '15_min': 'After 15 minutes',
  '1_hour': 'After 1 hour',
};

export default function SecuritySettingsScreen() {
  const router = useRouter();
  const { colors, isDark, setMode } = useTheme();

  const [settings, setSettings] = useState<SecuritySettings>({
    appLockEnabled: false,
    autoLockTimeout: 'immediately',
    screenSecurity: false,
    incognitoKeyboard: false,
    hasPin: false,
  });
  const [deviceFingerprint, setDeviceFingerprint] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals
  const [timeoutModalVisible, setTimeoutModalVisible] = useState(false);
  const [setupModalVisible, setSetupModalVisible] = useState(false);
  const [verifyModalVisible, setVerifyModalVisible] = useState(false);
  const [changePinModalVisible, setChangePinModalVisible] = useState(false);

  // Setup PIN state: step 1 = enter pin, step 2 = confirm pin
  const [setupStep, setSetupStep] = useState<1 | 2>(1);
  const [setupFirstPin, setSetupFirstPin] = useState('');
  const [setupCurrentPin, setSetupCurrentPin] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);

  // Verify PIN state (for disabling App Lock)
  const [verifyPin, setVerifyPin] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Change PIN state: step 1 = current pin, step 2 = new pin, step 3 = confirm new pin
  const [changeStep, setChangeStep] = useState<1 | 2 | 3>(1);
  const [changeOldPin, setChangeOldPin] = useState('');
  const [changeNewPin, setChangeNewPin] = useState('');
  const [changeCurrentPin, setChangeCurrentPin] = useState('');
  const [changeError, setChangeError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  // Load settings & fingerprint on mount
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const [sec, fp] = await Promise.all([
          settingsRepository.getSecuritySettings(),
          securityService.getDeviceFingerprint(),
        ]);
        if (mounted) {
          setSettings(sec);
          setDeviceFingerprint(fp);
        }
      } catch {
        // Fallback
      }
    })();

    const unsubscribe = settingsRepository.subscribe(async () => {
      try {
        const updated = await settingsRepository.getSecuritySettings();
        if (mounted) setSettings(updated);
      } catch {}
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  // App Lock Switch Toggle
  const handleToggleAppLock = useCallback(
    async (val: boolean) => {
      if (val) {
        if (!settings.hasPin) {
          // Need to set up a PIN first
          setSetupStep(1);
          setSetupFirstPin('');
          setSetupCurrentPin('');
          setSetupError(null);
          setSetupModalVisible(true);
        } else {
          // Re-enable existing PIN
          await settingsRepository.updateSecuritySettings({ appLockEnabled: true });
          setSettings((prev) => ({ ...prev, appLockEnabled: true }));
          showToast('App lock enabled');
        }
      } else {
        // Confirm with current PIN before disabling
        setVerifyPin('');
        setVerifyError(null);
        setVerifyModalVisible(true);
      }
    },
    [settings.hasPin, showToast]
  );

  // Screen Security Toggle
  const handleToggleScreenSecurity = useCallback(
    async (val: boolean) => {
      setSettings((prev) => ({ ...prev, screenSecurity: val }));
      await settingsRepository.updateSecuritySettings({ screenSecurity: val });
    },
    []
  );

  // Incognito Keyboard Toggle
  const handleToggleIncognitoKeyboard = useCallback(
    async (val: boolean) => {
      setSettings((prev) => ({ ...prev, incognitoKeyboard: val }));
      await settingsRepository.updateSecuritySettings({ incognitoKeyboard: val });
    },
    []
  );

  // Select Auto-Lock Timeout
  const handleSelectTimeout = useCallback(
    async (timeout: AutoLockTimeout) => {
      setSettings((prev) => ({ ...prev, autoLockTimeout: timeout }));
      await settingsRepository.updateSecuritySettings({ autoLockTimeout: timeout });
      setTimeoutModalVisible(false);
      showToast(`Auto-lock set to ${TIMEOUT_LABELS[timeout].toLowerCase()}`);
    },
    [showToast]
  );

  // Copy Device Fingerprint
  const handleCopyFingerprint = useCallback(async () => {
    if (!deviceFingerprint) return;
    await Clipboard.setStringAsync(deviceFingerprint);
    showToast('Device fingerprint copied to clipboard');
  }, [deviceFingerprint, showToast]);

  // --------------------------------------------------------------------------
  // PIN Setup Handlers
  // --------------------------------------------------------------------------
  const handleSetupKeyPress = useCallback(
    async (digit: string) => {
      if (setupCurrentPin.length >= PIN_LENGTH) return;
      const next = setupCurrentPin + digit;
      setSetupCurrentPin(next);
      setSetupError(null);

      if (next.length === PIN_LENGTH) {
        if (setupStep === 1) {
          // Transition to confirmation
          setSetupFirstPin(next);
          setSetupCurrentPin('');
          setSetupStep(2);
        } else {
          // Step 2: Compare
          if (next === setupFirstPin) {
            await securityService.setPin(next);
            await settingsRepository.updateSecuritySettings({ appLockEnabled: true });
            setSettings((prev) => ({ ...prev, appLockEnabled: true, hasPin: true }));
            setSetupModalVisible(false);
            setSetupFirstPin('');
            setSetupCurrentPin('');
            setSetupStep(1);
            showToast('Passcode created and app lock enabled');
          } else {
            try { Vibration.vibrate(50); } catch {}
            setSetupError('Passcodes did not match. Please try again.');
            setTimeout(() => {
              setSetupFirstPin('');
              setSetupCurrentPin('');
              setSetupStep(1);
              setSetupError(null);
            }, 700);
          }
        }
      }
    },
    [setupCurrentPin, setupStep, setupFirstPin, showToast]
  );

  const handleSetupBackspace = useCallback(() => {
    if (setupCurrentPin.length === 0) return;
    setSetupCurrentPin((prev) => prev.slice(0, -1));
    setSetupError(null);
  }, [setupCurrentPin.length]);

  // --------------------------------------------------------------------------
  // PIN Verification (Disable App Lock) Handlers
  // --------------------------------------------------------------------------
  const handleVerifyKeyPress = useCallback(
    async (digit: string) => {
      if (verifyPin.length >= PIN_LENGTH) return;
      const next = verifyPin + digit;
      setVerifyPin(next);
      setVerifyError(null);

      if (next.length === PIN_LENGTH) {
        const isValid = await securityService.verifyPin(next);
        if (isValid) {
          await settingsRepository.updateSecuritySettings({ appLockEnabled: false });
          setSettings((prev) => ({ ...prev, appLockEnabled: false }));
          setVerifyModalVisible(false);
          setVerifyPin('');
          showToast('App lock disabled');
        } else {
          try { Vibration.vibrate(50); } catch {}
          setVerifyError('Incorrect passcode. Try again.');
          setTimeout(() => {
            setVerifyPin('');
            setVerifyError(null);
          }, 500);
        }
      }
    },
    [verifyPin, showToast]
  );

  const handleVerifyBackspace = useCallback(() => {
    if (verifyPin.length === 0) return;
    setVerifyPin((prev) => prev.slice(0, -1));
    setVerifyError(null);
  }, [verifyPin.length]);

  // --------------------------------------------------------------------------
  // Change PIN Handlers
  // --------------------------------------------------------------------------
  const openChangePinModal = useCallback(() => {
    setChangeStep(1);
    setChangeOldPin('');
    setChangeNewPin('');
    setChangeCurrentPin('');
    setChangeError(null);
    setChangePinModalVisible(true);
  }, []);

  const handleChangeKeyPress = useCallback(
    async (digit: string) => {
      if (changeCurrentPin.length >= PIN_LENGTH) return;
      const next = changeCurrentPin + digit;
      setChangeCurrentPin(next);
      setChangeError(null);

      if (next.length === PIN_LENGTH) {
        if (changeStep === 1) {
          // Verify old pin
          const isValid = await securityService.verifyPin(next);
          if (isValid) {
            setChangeOldPin(next);
            setChangeCurrentPin('');
            setChangeStep(2);
          } else {
            try { Vibration.vibrate(50); } catch {}
            setChangeError('Incorrect current passcode.');
            setTimeout(() => {
              setChangeCurrentPin('');
              setChangeError(null);
            }, 500);
          }
        } else if (changeStep === 2) {
          if (next === changeOldPin) {
            try { Vibration.vibrate(50); } catch {}
            setChangeError('New passcode must be different from current.');
            setTimeout(() => {
              setChangeCurrentPin('');
              setChangeError(null);
            }, 600);
            return;
          }
          // Enter new pin
          setChangeNewPin(next);
          setChangeCurrentPin('');
          setChangeStep(3);
        } else if (changeStep === 3) {
          // Confirm new pin
          if (next === changeNewPin) {
            await securityService.setPin(next);
            setChangePinModalVisible(false);
            setChangeCurrentPin('');
            setChangeStep(1);
            showToast('Passcode changed successfully');
          } else {
            try { Vibration.vibrate(50); } catch {}
            setChangeError('New passcodes did not match. Try again.');
            setTimeout(() => {
              setChangeCurrentPin('');
              setChangeNewPin('');
              setChangeStep(2);
              setChangeError(null);
            }, 700);
          }
        }
      }
    },
    [changeCurrentPin, changeStep, changeOldPin, changeNewPin, showToast]
  );

  const handleChangeBackspace = useCallback(() => {
    if (changeCurrentPin.length === 0) return;
    setChangeCurrentPin((prev) => prev.slice(0, -1));
    setChangeError(null);
  }, [changeCurrentPin.length]);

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

        <Text style={[styles.headerTitle, { color: colors.text }]}>Security</Text>

        <TouchableOpacity
          onPress={toggleTheme}
          style={[styles.themeToggleBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Toggle theme"
        >
          <Ionicons
            name={isDark ? 'sunny-outline' : 'moon-outline'}
            size={18}
            color={colors.text}
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ----------------------------------------------------------- */}
        {/* HERO EDITORIAL BANNER                                       */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={[styles.heroIconCircle, { backgroundColor: isDark ? 'rgba(217, 119, 87, 0.15)' : 'rgba(217, 119, 87, 0.1)' }]}>
            <Ionicons name="shield-checkmark" size={28} color={colors.accent} />
          </View>
          <View style={styles.heroTextCol}>
            <Text style={[styles.heroTitle, { color: colors.text }]}>
              Hardware-Backed Protection
            </Text>
            <Text style={[styles.heroSubtitle, { color: colors.secondary }]}>
              Guarded by hardware keystores and local cryptographic passcode lock.
            </Text>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 1: PASSCODE & ACCESS                                */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>
            PASSCODE & ACCESS
          </Text>

          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* App Lock Toggle */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="lock-closed-outline"
                  size={20}
                  color={colors.accent}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>App Lock</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Require a 4-digit passcode to open Voxora
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.appLockEnabled}
                onValueChange={handleToggleAppLock}
                trackColor={{
                  false: isDark ? '#2E2F38' : '#E2E0D8',
                  true: colors.accent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            {/* Change Passcode */}
            {settings.hasPin && (
              <>
                <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
                <TouchableOpacity
                  style={styles.clickableRow}
                  onPress={openChangePinModal}
                  activeOpacity={0.7}
                >
                  <View style={styles.switchRowLeft}>
                    <Ionicons
                      name="key-outline"
                      size={20}
                      color={colors.accent}
                      style={styles.rowIcon}
                    />
                    <View style={styles.switchTextCol}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>Change Passcode</Text>
                      <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                        Update your 4-digit security PIN
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
                </TouchableOpacity>
              </>
            )}

            {/* Auto-Lock Timeout */}
            {settings.appLockEnabled && (
              <>
                <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
                <TouchableOpacity
                  style={styles.clickableRow}
                  onPress={() => setTimeoutModalVisible(true)}
                  activeOpacity={0.7}
                >
                  <View style={styles.switchRowLeft}>
                    <Ionicons
                      name="time-outline"
                      size={20}
                      color={colors.accent}
                      style={styles.rowIcon}
                    />
                    <View style={styles.switchTextCol}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>Auto-Lock</Text>
                      <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                        {TIMEOUT_LABELS[settings.autoLockTimeout]}
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2: DISPLAY & PRIVACY                                */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>
            DISPLAY & PRIVACY
          </Text>

          <View style={[styles.cardGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Screen Security */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="eye-off-outline"
                  size={20}
                  color={colors.accent}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Screen Security</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Obscure app preview in task switcher when backgrounded
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.screenSecurity}
                onValueChange={handleToggleScreenSecurity}
                trackColor={{
                  false: isDark ? '#2E2F38' : '#E2E0D8',
                  true: colors.accent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Incognito Keyboard */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="globe-outline"
                  size={20}
                  color={colors.accent}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Incognito Keyboard</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Request keyboard to disable personalized learning caches
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.incognitoKeyboard}
                onValueChange={handleToggleIncognitoKeyboard}
                trackColor={{
                  false: isDark ? '#2E2F38' : '#E2E0D8',
                  true: colors.accent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 3: CRYPTOGRAPHIC IDENTITY                           */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionHeader, { color: colors.secondary }]}>
            CRYPTOGRAPHIC IDENTITY
          </Text>

          <View style={[styles.cardGroup, styles.cryptoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Keystore Status Badge */}
            <View style={styles.cryptoBadgeRow}>
              <View style={styles.badgeLeft}>
                <Ionicons name="hardware-chip-outline" size={20} color={colors.accent} />
                <Text style={[styles.cryptoCardTitle, { color: colors.text }]}>
                  Hardware Keystore
                </Text>
              </View>
              <View style={[styles.statusPill, { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.15)' : 'rgba(34, 197, 94, 0.12)' }]}>
                <View style={styles.statusDot} />
                <Text style={styles.statusPillText}>
                  {Platform.OS === 'android' ? 'Android Keystore / TEE' : 'Secure Enclave'}
                </Text>
              </View>
            </View>

            <Text style={[styles.cryptoDescription, { color: colors.secondary }]}>
              Session tokens and sensitive secrets are sealed in hardware-isolated storage on this device.
            </Text>

            {/* Fingerprint Display */}
            <View style={[styles.fingerprintBox, { backgroundColor: isDark ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.03)', borderColor: colors.border }]}>
              <Text style={[styles.fingerprintLabel, { color: colors.secondary }]}>
                DEVICE IDENTITY FINGERPRINT
              </Text>
              <Text selectable style={[styles.fingerprintCode, { color: colors.text }]}>
                {deviceFingerprint || 'LOADING FINGERPRINT...'}
              </Text>
            </View>

            {/* Copy Button */}
            <TouchableOpacity
              style={[styles.copyBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={handleCopyFingerprint}
              activeOpacity={0.7}
            >
              <Ionicons name="copy-outline" size={16} color={colors.accent} />
              <Text style={[styles.copyBtnText, { color: colors.text }]}>Copy Fingerprint</Text>
            </TouchableOpacity>

            <Text style={[styles.verifyNote, { color: colors.secondary }]}>
              Compare this fingerprint with your contacts to confirm no intermediary has tampered with your device session.
            </Text>
          </View>
        </View>

        {/* Bottom space */}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ----------------------------------------------------------- */}
      {/* TOAST NOTIFICATION                                          */}
      {/* ----------------------------------------------------------- */}
      {toastMessage && (
        <View style={[styles.toastContainer, { backgroundColor: isDark ? '#2C2D35' : '#202124' }]}>
          <Ionicons name="checkmark-circle" size={16} color={colors.accent} />
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}

      {/* ----------------------------------------------------------- */}
      {/* MODAL 1: AUTO-LOCK TIMEOUT SELECTION                        */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={timeoutModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTimeoutModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setTimeoutModalVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Auto-Lock Timeout</Text>
              <TouchableOpacity
                onPress={() => setTimeoutModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={colors.secondary} />
              </TouchableOpacity>
            </View>

            {(['immediately', '1_min', '5_min', '15_min', '1_hour'] as AutoLockTimeout[]).map(
              (item, idx, arr) => {
                const isSelected = settings.autoLockTimeout === item;
                return (
                  <React.Fragment key={item}>
                    <TouchableOpacity
                      style={styles.modalOptionRow}
                      onPress={() => handleSelectTimeout(item)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.modalOptionLeft}>
                        <View
                          style={[
                            styles.radioOuter,
                            {
                              borderColor: isSelected ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          {isSelected && (
                            <View style={[styles.radioInner, { backgroundColor: colors.accent }]} />
                          )}
                        </View>
                        <Text style={[styles.modalOptionText, { color: colors.text }]}>
                          {TIMEOUT_LABELS[item]}
                        </Text>
                      </View>
                      {isSelected && (
                        <Ionicons name="checkmark" size={18} color={colors.accent} />
                      )}
                    </TouchableOpacity>
                    {idx < arr.length - 1 && (
                      <View style={[styles.modalDivider, { backgroundColor: colors.border }]} />
                    )}
                  </React.Fragment>
                );
              }
            )}
          </View>
        </View>
      </Modal>

      {/* ----------------------------------------------------------- */}
      {/* MODAL 2: PIN SETUP (STEP 1: CREATE, STEP 2: CONFIRM)        */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={setupModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setSetupModalVisible(false)}
      >
        <Screen edges={['top', 'left', 'right', 'bottom']}>
          <View style={[styles.keypadModalContainer, { backgroundColor: colors.bg }]}>
            {/* Close Button */}
            <View style={styles.keypadModalHeader}>
              <TouchableOpacity
                onPress={() => setSetupModalVisible(false)}
                style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            {/* Top Prompt */}
            <View style={styles.modalPromptSection}>
              <Ionicons name="shield-outline" size={36} color={colors.accent} />
              <Text style={[styles.modalPinTitle, { color: colors.text }]}>
                {setupStep === 1 ? 'Create 4-Digit Passcode' : 'Confirm Your Passcode'}
              </Text>
              <Text style={[styles.modalPinSubtitle, { color: colors.secondary }]}>
                {setupStep === 1
                  ? 'Set a passcode to lock Voxora when you leave the app'
                  : 'Re-enter your passcode to verify'}
              </Text>
            </View>

            {/* PIN Dots */}
            <View style={styles.pinDotsRow}>
              {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                const isFilled = index < setupCurrentPin.length;
                return (
                  <View
                    key={index}
                    style={[
                      styles.pinDot,
                      {
                        borderColor: isFilled ? colors.accent : colors.border,
                        backgroundColor: isFilled ? colors.accent : 'transparent',
                      },
                    ]}
                  />
                );
              })}
            </View>

            {/* Error Message */}
            <View style={styles.modalErrorSlot}>
              {setupError ? (
                <Text style={[styles.modalErrorText, { color: colors.error }]}>
                  {setupError}
                </Text>
              ) : null}
            </View>

            {/* Keypad */}
            <View style={styles.keypadGrid}>
              {[
                ['1', '2', '3'],
                ['4', '5', '6'],
                ['7', '8', '9'],
                ['empty', '0', 'backspace'],
              ].map((row, rIdx) => (
                <View key={rIdx} style={styles.keypadRow}>
                  {row.map((k) => {
                    if (k === 'empty') return <View key={k} style={styles.keyBtn} />;
                    if (k === 'backspace') {
                      return (
                        <TouchableOpacity
                          key={k}
                          onPress={handleSetupBackspace}
                          style={[
                            styles.keyBtn,
                            styles.keyActionBtn,
                            { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' },
                          ]}
                          activeOpacity={0.6}
                        >
                          <Ionicons name="backspace-outline" size={24} color={colors.text} />
                        </TouchableOpacity>
                      );
                    }
                    return (
                      <TouchableOpacity
                        key={k}
                        onPress={() => handleSetupKeyPress(k)}
                        style={[
                          styles.keyBtn,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}
                        activeOpacity={0.6}
                      >
                        <Text style={[styles.keyText, { color: colors.text }]}>{k}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </Screen>
      </Modal>

      {/* ----------------------------------------------------------- */}
      {/* MODAL 3: VERIFY CURRENT PIN (TO DISABLE APP LOCK)           */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={verifyModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setVerifyModalVisible(false)}
      >
        <Screen edges={['top', 'left', 'right', 'bottom']}>
          <View style={[styles.keypadModalContainer, { backgroundColor: colors.bg }]}>
            <View style={styles.keypadModalHeader}>
              <TouchableOpacity
                onPress={() => setVerifyModalVisible(false)}
                style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalPromptSection}>
              <Ionicons name="lock-open-outline" size={36} color={colors.accent} />
              <Text style={[styles.modalPinTitle, { color: colors.text }]}>
                Disable App Lock
              </Text>
              <Text style={[styles.modalPinSubtitle, { color: colors.secondary }]}>
                Enter your current 4-digit passcode to turn off app lock
              </Text>
            </View>

            <View style={styles.pinDotsRow}>
              {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                const isFilled = index < verifyPin.length;
                return (
                  <View
                    key={index}
                    style={[
                      styles.pinDot,
                      {
                        borderColor: isFilled ? colors.accent : colors.border,
                        backgroundColor: isFilled ? colors.accent : 'transparent',
                      },
                    ]}
                  />
                );
              })}
            </View>

            <View style={styles.modalErrorSlot}>
              {verifyError ? (
                <Text style={[styles.modalErrorText, { color: colors.error }]}>
                  {verifyError}
                </Text>
              ) : null}
            </View>

            <View style={styles.keypadGrid}>
              {[
                ['1', '2', '3'],
                ['4', '5', '6'],
                ['7', '8', '9'],
                ['empty', '0', 'backspace'],
              ].map((row, rIdx) => (
                <View key={rIdx} style={styles.keypadRow}>
                  {row.map((k) => {
                    if (k === 'empty') return <View key={k} style={styles.keyBtn} />;
                    if (k === 'backspace') {
                      return (
                        <TouchableOpacity
                          key={k}
                          onPress={handleVerifyBackspace}
                          style={[
                            styles.keyBtn,
                            styles.keyActionBtn,
                            { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' },
                          ]}
                          activeOpacity={0.6}
                        >
                          <Ionicons name="backspace-outline" size={24} color={colors.text} />
                        </TouchableOpacity>
                      );
                    }
                    return (
                      <TouchableOpacity
                        key={k}
                        onPress={() => handleVerifyKeyPress(k)}
                        style={[
                          styles.keyBtn,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}
                        activeOpacity={0.6}
                      >
                        <Text style={[styles.keyText, { color: colors.text }]}>{k}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </Screen>
      </Modal>

      {/* ----------------------------------------------------------- */}
      {/* MODAL 4: CHANGE PIN                                         */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={changePinModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setChangePinModalVisible(false)}
      >
        <Screen edges={['top', 'left', 'right', 'bottom']}>
          <View style={[styles.keypadModalContainer, { backgroundColor: colors.bg }]}>
            <View style={styles.keypadModalHeader}>
              <TouchableOpacity
                onPress={() => setChangePinModalVisible(false)}
                style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalPromptSection}>
              <Ionicons name="key-outline" size={36} color={colors.accent} />
              <Text style={[styles.modalPinTitle, { color: colors.text }]}>
                {changeStep === 1
                  ? 'Enter Current Passcode'
                  : changeStep === 2
                  ? 'Enter New Passcode'
                  : 'Confirm New Passcode'}
              </Text>
              <Text style={[styles.modalPinSubtitle, { color: colors.secondary }]}>
                {changeStep === 1
                  ? 'Verify your current 4-digit passcode first'
                  : changeStep === 2
                  ? 'Choose a new 4-digit passcode'
                  : 'Re-enter your new passcode to confirm'}
              </Text>
            </View>

            <View style={styles.pinDotsRow}>
              {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                const isFilled = index < changeCurrentPin.length;
                return (
                  <View
                    key={index}
                    style={[
                      styles.pinDot,
                      {
                        borderColor: isFilled ? colors.accent : colors.border,
                        backgroundColor: isFilled ? colors.accent : 'transparent',
                      },
                    ]}
                  />
                );
              })}
            </View>

            <View style={styles.modalErrorSlot}>
              {changeError ? (
                <Text style={[styles.modalErrorText, { color: colors.error }]}>
                  {changeError}
                </Text>
              ) : null}
            </View>

            <View style={styles.keypadGrid}>
              {[
                ['1', '2', '3'],
                ['4', '5', '6'],
                ['7', '8', '9'],
                ['empty', '0', 'backspace'],
              ].map((row, rIdx) => (
                <View key={rIdx} style={styles.keypadRow}>
                  {row.map((k) => {
                    if (k === 'empty') return <View key={k} style={styles.keyBtn} />;
                    if (k === 'backspace') {
                      return (
                        <TouchableOpacity
                          key={k}
                          onPress={handleChangeBackspace}
                          style={[
                            styles.keyBtn,
                            styles.keyActionBtn,
                            { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' },
                          ]}
                          activeOpacity={0.6}
                        >
                          <Ionicons name="backspace-outline" size={24} color={colors.text} />
                        </TouchableOpacity>
                      );
                    }
                    return (
                      <TouchableOpacity
                        key={k}
                        onPress={() => handleChangeKeyPress(k)}
                        style={[
                          styles.keyBtn,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}
                        activeOpacity={0.6}
                      >
                        <Text style={[styles.keyText, { color: colors.text }]}>{k}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </Screen>
      </Modal>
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
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  themeToggleBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
    gap: 14,
  },
  heroIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextCol: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  heroSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  sectionContainer: {
    marginBottom: 24,
  },
  sectionHeader: {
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
  clickableRow: {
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
    fontSize: 15,
    fontWeight: '600',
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
  cryptoCard: {
    padding: 16,
  },
  cryptoBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  badgeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cryptoCardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#22C55E',
  },
  cryptoDescription: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  fingerprintBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  fingerprintLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  fingerprintCode: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginBottom: 12,
  },
  copyBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  verifyNote: {
    fontSize: 12,
    lineHeight: 16,
    fontStyle: 'italic',
  },
  toastContainer: {
    position: 'absolute',
    bottom: 28,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 9999,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  modalOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  modalOptionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  modalDivider: {
    height: 1,
  },
  keypadModalContainer: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    paddingBottom: 40,
  },
  keypadModalHeader: {
    paddingTop: 10,
    alignItems: 'flex-start',
  },
  modalPromptSection: {
    alignItems: 'center',
    marginTop: 20,
  },
  modalPinTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 6,
    textAlign: 'center',
  },
  modalPinSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 18,
  },
  pinDotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginVertical: 16,
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  modalErrorSlot: {
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalErrorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  keypadGrid: {
    width: '100%',
    maxWidth: 320,
    alignSelf: 'center',
    gap: 14,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  keyBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  keyActionBtn: {
    borderWidth: 0,
  },
  keyText: {
    fontSize: 24,
    fontWeight: '600',
  },
});
