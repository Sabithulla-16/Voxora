import React, { useState } from 'react';
import {
  Modal,
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  TouchableWithoutFeedback,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

const { width } = Dimensions.get('window');

export interface StrongConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmWord: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const StrongConfirmModal: React.FC<StrongConfirmModalProps> = ({
  visible,
  title,
  message,
  confirmWord,
  confirmLabel,
  cancelLabel,
  destructive = true,
  onConfirm,
  onCancel,
}) => {
  const { colors, spacing, radii } = useTheme();
  const [typedInput, setTypedInput] = useState('');

  const isMatched = typedInput.trim().toUpperCase() === confirmWord.toUpperCase();

  const handleConfirm = () => {
    if (isMatched) {
      setTypedInput('');
      onConfirm();
    }
  };

  const handleCancel = () => {
    setTypedInput('');
    onCancel();
  };

  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleCancel}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <TouchableWithoutFeedback onPress={handleCancel}>
          <View style={styles.overlayArea} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.xl,
              padding: spacing.xl,
            },
          ]}
          accessibilityRole="alert"
          aria-modal={true}
        >
          <AppText variant="title" weight="bold" style={styles.title}>
            {title}
          </AppText>

          <AppText variant="body" color="secondary" style={styles.message}>
            {message}
          </AppText>

          <AppText variant="caption" weight="semibold" color="secondary" style={{ marginBottom: 6 }}>
            Type <AppText variant="caption" weight="bold" color="text">{confirmWord}</AppText> to confirm:
          </AppText>

          <TextInput
            value={typedInput}
            onChangeText={setTypedInput}
            placeholder={confirmWord}
            placeholderTextColor={colors.secondary}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[
              styles.input,
              {
                color: colors.text,
                backgroundColor: colors.bg,
                borderColor: isMatched ? (destructive ? colors.error : colors.accent) : colors.border,
                borderRadius: radii.md,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 2,
              },
            ]}
          />

          <View style={styles.actionsRow}>
            <TouchableOpacity
              onPress={handleCancel}
              style={[
                styles.btn,
                styles.cancelBtn,
                { borderColor: colors.border, borderRadius: radii.md },
              ]}
              activeOpacity={0.7}
            >
              <AppText variant="subhead" weight="medium" color="text">
                {cancelLabel}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleConfirm}
              disabled={!isMatched}
              style={[
                styles.btn,
                styles.confirmBtn,
                {
                  backgroundColor: isMatched
                    ? (destructive ? colors.error : colors.accent)
                    : colors.border,
                  borderRadius: radii.md,
                },
              ]}
              activeOpacity={0.8}
            >
              <AppText
                variant="subhead"
                weight="semibold"
                customColor={isMatched ? '#FFFFFF' : colors.secondary}
              >
                {confirmLabel}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  overlayArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  card: {
    width: Math.min(width - 40, 420),
    borderWidth: 1,
    elevation: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    zIndex: 1,
  },
  title: {
    marginBottom: 8,
  },
  message: {
    lineHeight: 22,
    marginBottom: 16,
  },
  input: {
    borderWidth: 1.5,
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 1.5,
    marginBottom: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  btn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 90,
  },
  cancelBtn: {
    borderWidth: 1,
  },
  confirmBtn: {
    //
  },
});
