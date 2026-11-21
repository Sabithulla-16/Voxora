import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Universal Haptic & Vibration feedback service.
 * Safely handles Web, iOS, and Android with progressive fallback to Vibration.
 */
class HapticsService {
  /**
   * Subtle, crisp feedback for keyboard typing and character inputs.
   */
  public typing(): void {
    if (Platform.OS === 'web') return;
    try {
      Haptics.selectionAsync().catch(() => {});
    } catch {
      // Fallback
    }
  }

  /**
   * Light impact feedback for screen navigation, tab bar clicks, and back button presses.
   */
  public navigation(): void {
    if (Platform.OS === 'web') return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        try {
          Vibration.vibrate(12);
        } catch {}
      });
    } catch {
      try {
        Vibration.vibrate(12);
      } catch {}
    }
  }

  /**
   * Selection feedback for pickers, tabs, toggles, and radio items.
   */
  public selection(): void {
    if (Platform.OS === 'web') return;
    try {
      Haptics.selectionAsync().catch(() => {});
    } catch {}
  }

  /**
   * Medium impact feedback for primary button taps or destructive actions.
   */
  public impact(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Medium): void {
    if (Platform.OS === 'web') return;
    try {
      Haptics.impactAsync(style).catch(() => {
        try {
          Vibration.vibrate(20);
        } catch {}
      });
    } catch {
      try {
        Vibration.vibrate(20);
      } catch {}
    }
  }

  /**
   * Notification feedback for success, warning, or error events.
   */
  public notification(type: Haptics.NotificationFeedbackType = Haptics.NotificationFeedbackType.Success): void {
    if (Platform.OS === 'web') return;
    try {
      Haptics.notificationAsync(type).catch(() => {
        try {
          Vibration.vibrate([0, 30, 50, 30]);
        } catch {}
      });
    } catch {
      try {
        Vibration.vibrate([0, 30, 50, 30]);
      } catch {}
    }
  }
}

export const hapticFeedback = new HapticsService();
