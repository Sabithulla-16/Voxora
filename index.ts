import { preventAutoHideSplash } from './src/theme/nativeTheme';
import { notificationService } from './src/services/notifications/notificationService';

// Keep native splash screen visible while app initializes and reads saved theme
preventAutoHideSplash().catch(() => {});

// Register background/headless notification event handler before UI mounts
notificationService.registerBackgroundHandler();

// Boot the Expo Router application
import 'expo-router/entry';
