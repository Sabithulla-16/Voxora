import React, { useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Image,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Screen, AppText, AppInput, AppButton, Header, Avatar } from '../../src/components';
import { showDialog } from '../../src/components/feedback';
import { AVATAR_COLOR_MAP, AVATAR_PRESET_ICONS } from '../../src/components/Avatar';
import { useTheme } from '../../src/theme';
import { AuthApi, accountLifecycle, accountScope } from '../../src/services';
import {
  ALLOWED_AVATAR_COLORS,
  ALLOWED_AVATAR_PRESETS,
  AvatarDescriptor,
  validatePassword,
  validateVoxoraNumber,
  COMMON_PASSWORDS,
  formatVoxoraNumber,
  extractVoxoraDigits,
} from '@voxora/shared';

export default function ProfileSetupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ number?: string }>();
  const { colors, spacing, radii } = useTheme();

  const phoneNumber = params.number || '';
  const validation = validateVoxoraNumber(phoneNumber);
  const canonicalNumber = validation.valid && validation.canonical ? validation.canonical : '';

  // Password state
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Profile state
  const [displayName, setDisplayName] = useState('');
  const [about, setAbout] = useState('');
  const [avatarTab, setAvatarTab] = useState<'initial' | 'preset' | 'photo'>('initial');
  const [selectedColor, setSelectedColor] = useState<string>('teal');
  const [selectedPreset, setSelectedPreset] = useState<string>('preset_1');
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Password rule checks
  const isLenValid = password.length >= 8 && password.length <= 128;
  const isNotCommon = !COMMON_PASSWORDS.includes(password.toLowerCase().trim());
  const cleanPhone = extractVoxoraDigits(phoneNumber);
  const isNotPhone = cleanPhone.length > 0
    ? password.trim() !== phoneNumber.trim() && password.trim() !== cleanPhone
    : true;
  const isMatch = password.length > 0 && password === confirmPassword;

  const isPasswordValid = isLenValid && isNotCommon && isNotPhone && isMatch;
  const isNameValid = displayName.trim().length >= 1 && displayName.trim().length <= 40;
  const isAboutValid = about.trim().length <= 140;

  const canSubmit = isPasswordValid && isNameValid && isAboutValid && !loading;

  const handlePickPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showDialog({
          title: 'Photo Library Permission',
          message: 'Please grant access to your photo library to choose a profile photo.',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        setPhotoUri(result.assets[0].uri);
        setAvatarTab('photo');
      }
    } catch (err) {
      console.warn('Could not pick image:', err);
    }
  };

  const handleCreateAccount = async () => {
    if (!canonicalNumber) {
      showDialog({
        title: 'Phone number required',
        message: 'Enter a valid phone number to create your account.',
        primaryAction: {
          label: 'Enter Number',
          onPress: () => router.replace('/onboarding/number-selection'),
        },
      });
      return;
    }

    if (!isPasswordValid) {
      setErrorBanner('Please satisfy all password rules and ensure passwords match.');
      return;
    }

    if (!isNameValid) {
      setErrorBanner('Display name must be between 1 and 40 characters.');
      return;
    }

    setLoading(true);
    setErrorBanner(null);

    const descriptor: AvatarDescriptor =
      avatarTab === 'preset'
        ? { kind: 'preset', value: selectedPreset }
        : { kind: 'initial', value: selectedColor };

    try {
      // 1. Call POST /v1/auth/register (stores NO password on server or device)
      const res = await AuthApi.register({
        number: canonicalNumber,
        password,
        displayName: displayName.trim(),
        about: about.trim() || undefined,
        avatar: descriptor,
      });

      // 2. Open scoped account data (creates directories, migrates DB, connects WS, registers FCM)
      const scope = await accountLifecycle.openAccount(res.number, res, {
        displayName: displayName.trim(),
        about: about.trim() || undefined,
        avatarKind: descriptor.kind === 'photo' ? 'initial' : descriptor.kind,
        avatarValue: descriptor.value,
      });

      // 3. If local photo was picked, save into scoped avatars directory
      if (avatarTab === 'photo' && photoUri) {
        try {
          const destPath = `${scope.avatarsDirectory}avatar_me_${Date.now()}.jpg`;
          await FileSystem.copyAsync({ from: photoUri, to: destPath });
          const { settingsRepository } = await import('../../src/database/repositories/settingsRepository');
          await settingsRepository.updateProfile({ avatarUri: destPath });
        } catch (copyErr) {
          console.warn('[ProfileSetup] Failed to copy local photo:', copyErr);
        }
      }

      // 4. Navigate to success
      router.push({
        pathname: '/onboarding/registration-success',
        params: { number: res.number },
      });
    } catch (err: any) {
      setLoading(false);
      setErrorBanner(err?.message || 'Registration failed. Please try again.');
    }
  };

  const currentDescriptor: AvatarDescriptor =
    avatarTab === 'preset'
      ? { kind: 'preset', value: selectedPreset }
      : { kind: 'initial', value: selectedColor };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <Header
        title="Account Setup"
        showBack
        onBack={() => router.back()}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { padding: spacing.lg }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Number badge */}
          <View style={[styles.numberBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="call-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
            <AppText variant="subhead" weight="semibold">
              Phone number: {formatVoxoraNumber(phoneNumber)}
            </AppText>
          </View>

          {/* Error Banner */}
          {errorBanner ? (
            <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.error }]}>
              <Ionicons name="alert-circle-outline" size={20} color={colors.error} style={{ marginRight: 8 }} />
              <AppText variant="caption" color="error" style={{ flex: 1 }}>
                {errorBanner}
              </AppText>
            </View>
          ) : null}

          {/* Section 1: Security & Password */}
          <View style={styles.sectionHeader}>
            <AppText variant="title" weight="bold">
              Set Your Password
            </AppText>
            <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
              Used to sign in and encrypt your identity.
            </AppText>
          </View>

          <AppInput
            label="Password"
            value={password}
            onChangeText={(txt) => {
              setPassword(txt);
              setErrorBanner(null);
            }}
            placeholder="At least 8 characters"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            leftIcon={<Ionicons name="lock-closed-outline" size={20} color={colors.secondary} />}
            rightIcon={
              <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.secondary}
                />
              </TouchableOpacity>
            }
            containerStyle={{ marginBottom: spacing.md }}
          />

          <AppInput
            label="Confirm Password"
            value={confirmPassword}
            onChangeText={(txt) => {
              setConfirmPassword(txt);
              setErrorBanner(null);
            }}
            placeholder="Re-enter password"
            secureTextEntry={!showConfirm}
            autoCapitalize="none"
            leftIcon={<Ionicons name="shield-checkmark-outline" size={20} color={colors.secondary} />}
            rightIcon={
              <TouchableOpacity onPress={() => setShowConfirm(!showConfirm)}>
                <Ionicons
                  name={showConfirm ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.secondary}
                />
              </TouchableOpacity>
            }
            containerStyle={{ marginBottom: spacing.sm }}
          />

          {/* Inline Rule Checklist */}
          <View style={[styles.rulesContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <RuleItem label="At least 8 characters (max 128)" met={isLenValid} />
            <RuleItem label="Not a common easily guessed password" met={isNotCommon} />
            <RuleItem label="Not equal to your phone number" met={isNotPhone} />
            <RuleItem label="Passwords match" met={isMatch} />
          </View>

          {/* Zero-Knowledge Disclaimer */}
          <View style={[styles.warningBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="warning-outline" size={18} color={colors.accent} style={{ marginRight: 8, marginTop: 1 }} />
            <AppText variant="caption" color="secondary" style={{ flex: 1 }}>
              There is no password reset. If you lose this password, your number and messages cannot be recovered.
            </AppText>
          </View>

          {/* Section 2: Public Profile */}
          <View style={[styles.sectionHeader, { marginTop: spacing.xl }]}>
            <AppText variant="title" weight="bold">
              Public Profile
            </AppText>
            <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
              Choose how you appear to others on Voxora.
            </AppText>
          </View>

          <AppInput
            label="Display Name *"
            value={displayName}
            onChangeText={(txt) => {
              setDisplayName(txt.slice(0, 40));
              setErrorBanner(null);
            }}
            placeholder="e.g. Alex"
            helperText={`${displayName.length}/40 characters`}
            containerStyle={{ marginBottom: spacing.md }}
          />

          <AppInput
            label="About (Optional)"
            value={about}
            onChangeText={(txt) => setAbout(txt.slice(0, 140))}
            placeholder="Available on Voxora"
            helperText={`${about.length}/140 characters`}
            containerStyle={{ marginBottom: spacing.lg }}
          />

          {/* Avatar Preview & Picker */}
          <View style={styles.avatarSection}>
            <View style={styles.avatarPreviewContainer}>
              <Avatar
                name={displayName || 'Voxora'}
                imageUri={avatarTab === 'photo' && photoUri ? photoUri : undefined}
                avatarDescriptor={currentDescriptor}
                size="xl"
              />
            </View>

            {/* Tab Selector */}
            <View style={[styles.tabsRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TouchableOpacity
                onPress={() => setAvatarTab('initial')}
                style={[
                  styles.tabButton,
                  avatarTab === 'initial' && { backgroundColor: colors.accent },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={avatarTab === 'initial' ? 'semibold' : 'regular'}
                  customColor={avatarTab === 'initial' ? '#FFFFFF' : colors.text}
                >
                  Initials Color
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setAvatarTab('preset')}
                style={[
                  styles.tabButton,
                  avatarTab === 'preset' && { backgroundColor: colors.accent },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={avatarTab === 'preset' ? 'semibold' : 'regular'}
                  customColor={avatarTab === 'preset' ? '#FFFFFF' : colors.text}
                >
                  Preset Icon
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setAvatarTab('photo')}
                style={[
                  styles.tabButton,
                  avatarTab === 'photo' && { backgroundColor: colors.accent },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={avatarTab === 'photo' ? 'semibold' : 'regular'}
                  customColor={avatarTab === 'photo' ? '#FFFFFF' : colors.text}
                >
                  Local Photo
                </AppText>
              </TouchableOpacity>
            </View>

            {/* Options per tab */}
            {avatarTab === 'initial' ? (
              <View style={styles.colorGrid}>
                {ALLOWED_AVATAR_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setSelectedColor(c)}
                    style={[
                      styles.colorCircle,
                      { backgroundColor: AVATAR_COLOR_MAP[c] || '#0D9488' },
                      selectedColor === c && styles.selectedCircle,
                    ]}
                  >
                    {selectedColor === c ? (
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    ) : null}
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {avatarTab === 'preset' ? (
              <View style={styles.presetGrid}>
                {ALLOWED_AVATAR_PRESETS.map((p) => {
                  const item = AVATAR_PRESET_ICONS[p];
                  const isSelected = selectedPreset === p;
                  return (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setSelectedPreset(p)}
                      style={[
                        styles.presetCircle,
                        { backgroundColor: item.bg },
                        isSelected && styles.selectedCircle,
                      ]}
                    >
                      <Ionicons name={item.icon} size={20} color="#FFFFFF" />
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            {avatarTab === 'photo' ? (
              <View style={{ alignItems: 'center', marginTop: 8 }}>
                <AppButton
                  title={photoUri ? 'Change Photo' : 'Select Photo from Gallery'}
                  onPress={handlePickPhoto}
                  variant="outline"
                  size="sm"
                  icon={<Ionicons name="image-outline" size={16} color={colors.accent} />}
                />
              </View>
            ) : null}

            {/* Public vs Local Photo Distinction Notice */}
            <View style={[styles.distinctionNotice, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="information-circle-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
              <AppText variant="caption" color="secondary" style={{ flex: 1 }}>
                People who find you by number see your generated avatar. People you chat with see your photo.
              </AppText>
            </View>
          </View>

          {/* Submit Button */}
          <View style={{ marginTop: spacing.xl, marginBottom: spacing.xl }}>
            <AppButton
              title="Create Account"
              onPress={handleCreateAccount}
              loading={loading}
              disabled={!canSubmit}
              fullWidth
              size="lg"
              variant="primary"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function RuleItem({ label, met }: { label: string; met: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.ruleRow}>
      <Ionicons
        name={met ? 'checkmark-circle' : 'ellipse-outline'}
        size={16}
        color={met ? colors.success : colors.secondary}
        style={{ marginRight: 8 }}
      />
      <AppText variant="caption" customColor={met ? colors.text : colors.secondary}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
  },
  numberBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
  },
  sectionHeader: {
    marginBottom: 14,
  },
  rulesContainer: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    gap: 6,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  warningBox: {
    flexDirection: 'row',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
  },
  avatarSection: {
    alignItems: 'center',
    width: '100%',
  },
  avatarPreviewContainer: {
    marginBottom: 16,
  },
  tabsRow: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: 1,
    padding: 3,
    marginBottom: 14,
    width: '100%',
  },
  tabButton: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: 16,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
    marginBottom: 14,
  },
  colorCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedCircle: {
    borderWidth: 3,
    borderColor: '#FFFFFF',
    elevation: 3,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
    marginBottom: 14,
  },
  presetCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  distinctionNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 12,
    width: '100%',
  },
});
