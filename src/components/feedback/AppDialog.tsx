import React, { useEffect } from 'react';
import {
  Modal,
  View,
  TouchableOpacity,
  StyleSheet,
  BackHandler,
  TouchableWithoutFeedback,
  Dimensions,
  Platform,
} from 'react-native';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

const { width } = Dimensions.get('window');

export interface DialogAction {
  label: string;
  onPress?: () => void | Promise<void>;
  destructive?: boolean;
}

export interface AppDialogProps {
  visible: boolean;
  title: string;
  message: string;
  primaryAction?: DialogAction;
  secondaryAction?: DialogAction;
  thirdAction?: DialogAction;
  onDismiss: () => void;
  dismissible?: boolean;
}

export const AppDialog: React.FC<AppDialogProps> = ({
  visible,
  title,
  message,
  primaryAction = { label: 'OK' },
  secondaryAction,
  thirdAction,
  onDismiss,
  dismissible = true,
}) => {
  const { colors, spacing, radii, isDark } = useTheme();

  useEffect(() => {
    if (!visible) return;

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dismissible) {
        onDismiss();
        return true;
      }
      return true; // prevent back button from bypassing mandatory dialog
    });

    return () => backHandler.remove();
  }, [visible, dismissible, onDismiss]);

  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (dismissible) onDismiss();
      }}
    >
      <TouchableWithoutFeedback
        onPress={() => {
          if (dismissible) onDismiss();
        }}
        accessibilityRole="none"
      >
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback accessibilityRole="none">
            <View
              style={[
                styles.dialogCard,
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
              {/* Title */}
              <AppText variant="title" weight="bold" style={styles.title}>
                {title}
              </AppText>

              {/* Message */}
              <AppText variant="body" color="secondary" style={styles.message}>
                {message}
              </AppText>

              {/* Actions Column / Row */}
              <View style={styles.actionsContainer}>
                {/* Secondary Button */}
                {secondaryAction ? (
                  <TouchableOpacity
                    style={[
                      styles.actionButton,
                      styles.secondaryButton,
                      { borderColor: colors.border, borderRadius: radii.md },
                    ]}
                    onPress={secondaryAction.onPress || onDismiss}
                    activeOpacity={0.7}
                  >
                    <AppText variant="subhead" weight="medium" color="text">
                      {secondaryAction.label}
                    </AppText>
                  </TouchableOpacity>
                ) : null}

                {/* Third Button if provided */}
                {thirdAction ? (
                  <TouchableOpacity
                    style={[
                      styles.actionButton,
                      styles.secondaryButton,
                      { borderColor: colors.border, borderRadius: radii.md },
                    ]}
                    onPress={thirdAction.onPress || onDismiss}
                    activeOpacity={0.7}
                  >
                    <AppText variant="subhead" weight="medium" color="text">
                      {thirdAction.label}
                    </AppText>
                  </TouchableOpacity>
                ) : null}

                {/* Primary Button */}
                <TouchableOpacity
                  style={[
                    styles.actionButton,
                    styles.primaryButton,
                    {
                      backgroundColor: primaryAction?.destructive
                        ? colors.error
                        : colors.accent,
                      borderRadius: radii.md,
                    },
                  ]}
                  onPress={primaryAction?.onPress || onDismiss}
                  activeOpacity={0.8}
                >
                  <AppText variant="subhead" weight="semibold" customColor="#FFFFFF">
                    {primaryAction?.label || 'OK'}
                  </AppText>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  dialogCard: {
    width: Math.min(width - 48, 400),
    borderWidth: 1,
    elevation: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
  },
  title: {
    marginBottom: 8,
  },
  message: {
    lineHeight: 22,
    marginBottom: 24,
  },
  actionsContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 12,
  },
  actionButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 84,
  },
  secondaryButton: {
    borderWidth: 1,
  },
  primaryButton: {
    // Primary styles
  },
});
