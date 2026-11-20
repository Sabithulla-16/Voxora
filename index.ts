import { notificationService } from './src/services/notifications/notificationService';

// Register background/headless notification event handler before UI mounts
notificationService.registerBackgroundHandler();

// Boot the Expo Router application
import 'expo-router/entry';
