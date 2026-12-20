import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Clipboard from 'expo-clipboard';
import { Screen, AppText, AppInput, AppButton, Avatar } from '../../src/components';
import { showDialog, confirm } from '../../src/components/feedback';
import { AVATAR_COLOR_MAP, AVATAR_PRESET_ICONS } from '../../src/components/Avatar';
import { useTheme } from '../../src/theme';
import { settingsRepository, LocalProfile } from '../../src/database/repositories/settingsRepository';
import { AuthApi, accountScope } from '../../src/services';
import { ALLOWED_AVATAR_COLORS, ALLOWED_AVATAR_PRESETS, AvatarDescriptor } from '@voxora/shared';

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, isDark } = useTheme();

  const [originalProfile, setOriginalProfile] = useState<LocalProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [about, setAbout] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');

  // Descriptor selection
  const [avatarTab, setAvatarTab] = useState<'initial' | 'preset' | 'photo'>('initial');
  const [selectedColor, setSelectedColor] = useState<string>('teal');
  const [selectedPreset, setSelectedPreset] = useState<string>('preset_1');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    settingsRepository.getProfile().then((p) => {
      setOriginalProfile(p);
      setDisplayName(p.displayName);
      setAbout(p.about);
      setAvatarUri(p.avatarUri);
      setPhoneNumber(p.phoneNumber);

      if (p.avatarKind === 'preset') {
        setAvatarTab('preset');
        if (p.avatarValue) setSelectedPreset(p.avatarValue);
      } else {
        setAvatarTab('initial');
        if (p.avatarValue) setSelectedColor(p.avatarValue);
      }

      if (p.avatarUri) {
        setAvatarTab('photo');
      }
    });
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!originalProfile) return false;
    const origKind = originalProfile.avatarKind || 'initial';
    const origVal = originalProfile.avatarValue || 'teal';
    const currKind = avatarTab === 'preset' ? 'preset' : 'initial';
    const currVal = avatarTab === 'preset' ? selectedPreset : selectedColor;

    return (
      displayName.trim() !== originalProfile.displayName.trim() ||
      about.trim() !== originalProfile.about.trim() ||
      avatarUri !== originalProfile.avatarUri ||
      currKind !== origKind ||
      currVal !== origVal
    );
  }, [originalProfile, displayName, about, avatarUri, avatarTab, selectedPreset, selectedColor]);

  const formattedNumber = useMemo(() => {
    const clean = phoneNumber.replace(/\D/g, '');
    if (clean.length === 10) {
      return `+91 ${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
    }
    return phoneNumber || '+91 8400 123456';
  }, [phoneNumber]);

  const handleBack = useCallback(async () => {
    if (hasUnsavedChanges) {
      const ok = await confirm({
        title: 'Discard Changes?',
        message: 'You have unsaved changes. Are you sure you want to discard them?',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep Editing',
        destructive: true,
      });
      if (ok) {
        router.back();
      }
    } else {
      router.back();
    }
  }, [hasUnsavedChanges, router]);

  const handlePickPhoto = useCallback(async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showDialog({
          title: 'Permission Needed',
          message: 'Photo gallery permission is required to select an avatar.',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const sourceUri = result.assets[0].uri;
        const scope = accountScope.getActiveScope();
        if (scope) {
          const destPath = `${scope.avatarsDirectory}avatar_${Date.now()}.jpg`;
          try {
            await FileSystem.copyAsync({ from: sourceUri, to: destPath });
            setAvatarUri(destPath);
          } catch {
            setAvatarUri(sourceUri);
          }
        } else {
          setAvatarUri(sourceUri);
        }
        setAvatarTab('photo');
      }
    } catch {
      showDialog({
        title: 'Photo Selection Failed',
        message: 'Unable to pick photo. Please try again.',
      });
    }
  }, []);

  const handleRemovePhoto = useCallback(async () => {
    const ok = await confirm({
      title: 'Remove Profile Photo?',
      message: 'Are you sure you want to remove your custom profile photo?',
      confirmLabel: 'Remove',
      destructive: true,
      cancelLabel: 'Cancel',
    });
    if (!ok) return;
    setAvatarUri(null);
    setAvatarTab('initial');
  }, []);

  const handleSave = useCallback(async () => {
    const trimmedName = displayName.trim();
    if (!trimmedName || trimmedName.length < 1 || trimmedName.length > 40) {
      setErrorMessage('Display name must be between 1 and 40 characters');
      return;
    }

    if (about.trim().length > 140) {
      setErrorMessage('About cannot exceed 140 characters');
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);

    const descriptor: AvatarDescriptor =
      avatarTab === 'preset'
        ? { kind: 'preset', value: selectedPreset }
        : { kind: 'initial', value: selectedColor };

    try {
      // 1. Save to local SQLite database immediately
      const effectiveAvatarUri = avatarTab === 'photo' ? avatarUri : null;
      await settingsRepository.updateProfile({
        displayName: trimmedName,
        about: about.trim(),
        avatarUri: effectiveAvatarUri,
        avatarKind: descriptor.kind === 'photo' ? 'initial' : descriptor.kind,
        avatarValue: descriptor.value,
      });

      // 2. Immediately PUT to /v1/profile
      try {
        await AuthApi.updateProfile({
          displayName: trimmedName,
          about: about.trim() || undefined,
          avatar: descriptor,
        });
      } catch (networkErr) {
        console.warn('[EditProfile] Server update failed, saving offline sync state:', networkErr);
      }

      router.back();
    } catch (err: any) {
      showDialog({
        title: 'Save Failed',
        message: err?.message || 'Failed to save profile changes. Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  }, [displayName, about, avatarUri, avatarTab, selectedPreset, selectedColor, router]);

  const currentDescriptor: AvatarDescriptor =
    avatarTab === 'preset'
      ? { kind: 'preset', value: selectedPreset }
      : { kind: 'initial', value: selectedColor };

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>Edit Profile</Text>

        <TouchableOpacity
          onPress={handleSave}
          disabled={isSaving || !hasUnsavedChanges}
          style={[
            styles.headerSaveBtn,
            {
              backgroundColor: hasUnsavedChanges ? colors.accent : colors.surface,
              borderColor: colors.border,
              opacity: hasUnsavedChanges ? 1 : 0.6,
            },
          ]}
          activeOpacity={0.8}
        >
          <Text style={[styles.headerSaveText, { color: hasUnsavedChanges ? '#FFFFFF' : colors.secondary }]}>
            Save
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { padding: spacing.lg }]}
          keyboardShouldPersistTaps="handled"
        >
          {errorMessage ? (
            <View style={[styles.errorBanner, { borderColor: colors.error, backgroundColor: colors.surface }]}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.error} style={{ marginRight: 8 }} />
              <AppText variant="caption" color="error" style={{ flex: 1 }}>
                {errorMessage}
              </AppText>
            </View>
          ) : null}

          {/* Avatar Preview & Options */}
          <View style={styles.avatarContainer}>
            <Avatar
              name={displayName || 'Voxora'}
              imageUri={avatarTab === 'photo' && avatarUri ? avatarUri : undefined}
              avatarDescriptor={currentDescriptor}
              size="xl"
            />

            {/* Tab Selector */}
            <View style={[styles.tabsRow, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 16 }]}>
              <TouchableOpacity
                onPress={() => setAvatarTab('initial')}
                style={[styles.tabButton, avatarTab === 'initial' && { backgroundColor: colors.accent }]}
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
                style={[styles.tabButton, avatarTab === 'preset' && { backgroundColor: colors.accent }]}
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
                style={[styles.tabButton, avatarTab === 'photo' && { backgroundColor: colors.accent }]}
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
                    {selectedColor === c ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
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
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <AppButton
                  title={avatarUri ? 'Change Photo' : 'Select Photo'}
                  onPress={handlePickPhoto}
                  variant="outline"
                  size="sm"
                  icon={<Ionicons name="image-outline" size={16} color={colors.accent} />}
                />
                {avatarUri ? (
                  <AppButton
                    title="Remove Photo"
                    onPress={handleRemovePhoto}
                    variant="ghost"
                    size="sm"
                  />
                ) : null}
              </View>
            ) : null}

            {/* Public vs Local Photo Distinction Notice */}
            <View style={[styles.distinctionNotice, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="information-circle-outline" size={16} color={colors.accent} style={{ marginRight: 6 }} />
              <AppText variant="caption" color="secondary" style={{ flex: 1 }}>
                People who find you by number see this avatar. People you chat with see your photo.
              </AppText>
            </View>
          </View>

          {/* Form Fields */}
          <View style={{ marginTop: spacing.lg }}>
            <AppInput
              label="Display Name *"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="e.g. Alex"
              helperText={`${displayName.length}/40 characters`}
              containerStyle={{ marginBottom: spacing.md }}
            />

            <AppInput
              label="About"
              value={about}
              onChangeText={setAbout}
              placeholder="Available on Voxora"
              helperText={`${about.length}/140 characters`}
              containerStyle={{ marginBottom: spacing.md }}
            />

            <AppInput
              label="Voxora Number"
              value={formattedNumber}
              editable={false}
              helperText="Voxora numbers cannot be changed."
              leftIcon={<Ionicons name="call-outline" size={18} color={colors.secondary} />}
              containerStyle={{ marginBottom: spacing.lg }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  headerSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  headerSaveText: {
    fontSize: 14,
    fontWeight: '600',
  },
  content: {
    paddingBottom: 40,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
  },
  avatarContainer: {
    alignItems: 'center',
    marginTop: 8,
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
    width: 36,
    height: 36,
    borderRadius: 18,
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
    width: 40,
    height: 40,
    borderRadius: 20,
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
