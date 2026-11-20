import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Image,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Paths, File } from 'expo-file-system';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import { settingsRepository, LocalProfile } from '../../src/database/repositories/settingsRepository';

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, isDark } = useTheme();

  const [originalProfile, setOriginalProfile] = useState<LocalProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [about, setAbout] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    settingsRepository.getProfile().then((p) => {
      setOriginalProfile(p);
      setDisplayName(p.displayName);
      setAbout(p.about);
      setAvatarUri(p.avatarUri);
      setPhoneNumber(p.phoneNumber);
    });
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!originalProfile) return false;
    return (
      displayName.trim() !== originalProfile.displayName.trim() ||
      about.trim() !== originalProfile.about.trim() ||
      avatarUri !== originalProfile.avatarUri
    );
  }, [originalProfile, displayName, about, avatarUri]);

  const initials = useMemo(() => {
    const text = displayName.trim() || originalProfile?.displayName || 'VU';
    const parts = text.split(' ');
    if (parts.length > 1) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return text.slice(0, 2).toUpperCase();
  }, [displayName, originalProfile]);

  const formattedNumber = useMemo(() => {
    const clean = phoneNumber.replace(/\D/g, '');
    if (clean.length === 10) {
      return `+91 ${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
    }
    return phoneNumber || '+91 8400 123456';
  }, [phoneNumber]);

  const handleBack = useCallback(() => {
    if (hasUnsavedChanges) {
      Alert.alert(
        'Discard changes?',
        'You have unsaved changes. Are you sure you want to discard them?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => router.back(),
          },
        ]
      );
    } else {
      router.back();
    }
  }, [hasUnsavedChanges, router]);

  const handlePickPhoto = useCallback(async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Needed', 'Photo gallery permission is required to select an avatar.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const sourceUri = result.assets[0].uri;
        // Save locally to document directory without uploading
        const fileName = `avatar_${Date.now()}.jpg`;
        const localDest = `${Paths.document.uri}/${fileName}`;

        try {
          const sourceFile = new File(sourceUri);
          const destFile = new File(localDest);
          sourceFile.copy(destFile);
          setAvatarUri(destFile.uri);
        } catch {
          // If copy fails, use direct picked file uri
          setAvatarUri(sourceUri);
        }
      }
    } catch {
      Alert.alert('Error', 'Unable to pick photo. Please try again.');
    }
  }, []);

  const handleSave = useCallback(async () => {
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setErrorMessage('Display name cannot be empty');
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);

    try {
      await settingsRepository.updateProfile({
        displayName: trimmedName,
        about: about.trim(),
        avatarUri,
      });

      router.back();
    } catch {
      Alert.alert('Error', 'Failed to save profile changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }, [displayName, about, avatarUri, router]);

  const handleCopyNumber = useCallback(async () => {
    await Clipboard.setStringAsync(formattedNumber);
    Alert.alert('Copied', 'Voxora number copied to clipboard');
  }, [formattedNumber]);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>Edit Profile</Text>

        <TouchableOpacity
          onPress={handleSave}
          disabled={isSaving}
          style={[
            styles.headerSaveBtn,
            { backgroundColor: hasUnsavedChanges ? colors.accent : colors.surface, borderColor: colors.border },
          ]}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.headerSaveText,
              { color: hasUnsavedChanges ? '#FFFFFF' : colors.secondary },
            ]}
          >
            Save
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingHorizontal: spacing.lg }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Avatar Picture Picker Card */}
          <View
            style={[
              styles.avatarCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.avatarPreviewWrap}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarPreview} />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: colors.accent }]}>
                  <Text style={styles.avatarFallbackText}>{initials}</Text>
                </View>
              )}
            </View>

            <View style={styles.avatarTextCol}>
              <Text style={[styles.avatarCardTitle, { color: colors.text }]}>Profile Picture</Text>
              <Text style={[styles.avatarCardSub, { color: colors.secondary }]}>
                Customize initial letter or photo
              </Text>

              <View style={styles.avatarBtnRow}>
                <TouchableOpacity
                  style={[styles.changePhotoBtn, { backgroundColor: 'rgba(217, 119, 87, 0.12)' }]}
                  onPress={handlePickPhoto}
                  activeOpacity={0.8}
                >
                  <Ionicons name="camera-outline" size={14} color={colors.accent} style={{ marginRight: 6 }} />
                  <Text style={[styles.changePhotoBtnText, { color: colors.accent }]}>Change Photo</Text>
                </TouchableOpacity>

                {avatarUri ? (
                  <TouchableOpacity
                    style={styles.removePhotoBtn}
                    onPress={() => setAvatarUri(null)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.removePhotoText, { color: '#F43F5E' }]}>Remove</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>

          {/* Error Message if Validation Fails */}
          {errorMessage ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color="#F43F5E" style={{ marginRight: 6 }} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Form Inputs */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={[styles.inputLabel, { color: colors.secondary }]}>Display Name</Text>
              <Text style={[styles.charCounter, { color: colors.secondary }]}>
                {displayName.length}/32
              </Text>
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surface,
                  borderColor: errorMessage ? '#F43F5E' : colors.border,
                  color: colors.text,
                },
              ]}
              value={displayName}
              onChangeText={(text) => {
                setDisplayName(text);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Your name"
              placeholderTextColor={colors.secondary}
              maxLength={32}
              autoCapitalize="words"
            />
          </View>

          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={[styles.inputLabel, { color: colors.secondary }]}>About / Status</Text>
              <Text style={[styles.charCounter, { color: colors.secondary }]}>
                {about.length}/80
              </Text>
            </View>
            <TextInput
              style={[
                styles.input,
                styles.textArea,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={about}
              onChangeText={setAbout}
              placeholder="Status or bio"
              placeholderTextColor={colors.secondary}
              maxLength={80}
              multiline
              numberOfLines={3}
            />
          </View>

          {/* Read-Only Voxora Number */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Text style={[styles.inputLabel, { color: colors.secondary }]}>Voxora Number</Text>
              <View style={[styles.readOnlyTag, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}>
                <Ionicons name="lock-closed" size={10} color={colors.secondary} style={{ marginRight: 4 }} />
                <Text style={[styles.readOnlyTagText, { color: colors.secondary }]}>Permanent • Read-only</Text>
              </View>
            </View>
            <View
              style={[
                styles.readOnlyInput,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.readOnlyNumberText, { color: colors.secondary }]}>
                {formattedNumber}
              </Text>
              <TouchableOpacity onPress={handleCopyNumber} style={styles.readOnlyCopyBtn} activeOpacity={0.6}>
                <Ionicons name="copy-outline" size={16} color={colors.secondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={[styles.cancelBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={handleBack}
              activeOpacity={0.7}
            >
              <Text style={[styles.cancelBtnText, { color: colors.secondary }]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.saveBtn,
                { backgroundColor: colors.accent, opacity: isSaving ? 0.7 : 1 },
              ]}
              onPress={handleSave}
              disabled={isSaving}
              activeOpacity={0.8}
            >
              <Text style={styles.saveBtnText}>{isSaving ? 'Saving...' : 'Save Changes'}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSaveText: {
    fontSize: 13,
    fontWeight: '600',
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  avatarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 20,
  },
  avatarPreviewWrap: {
    marginRight: 14,
  },
  avatarPreview: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  avatarTextCol: {
    flex: 1,
  },
  avatarCardTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  avatarCardSub: {
    fontSize: 11.5,
    marginBottom: 8,
  },
  avatarBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  changePhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 10,
  },
  changePhotoBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  removePhotoBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  removePhotoText: {
    fontSize: 12,
    fontWeight: '500',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(244, 63, 94, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 14,
  },
  errorText: {
    color: '#F43F5E',
    fontSize: 12.5,
    fontWeight: '500',
  },
  formGroup: {
    marginBottom: 18,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  charCounter: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  textArea: {
    height: 72,
    textAlignVertical: 'top',
  },
  readOnlyTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  readOnlyTagText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  readOnlyInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  readOnlyNumberText: {
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '500',
  },
  readOnlyCopyBtn: {
    padding: 4,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});
