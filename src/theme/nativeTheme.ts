import { Platform } from 'react-native';

function hasNativeModule(name: string): boolean {
  try {
    return Boolean((globalThis as any)?.expo?.modules?.[name]);
  } catch {
    return false;
  }
}

export async function setNativeSystemUIBackground(color: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!hasNativeModule('ExpoSystemUI')) return;
  try {
    const SystemUI = require('expo-system-ui');
    if (SystemUI && typeof SystemUI.setBackgroundColorAsync === 'function') {
      await SystemUI.setBackgroundColorAsync(color);
    }
  } catch {
    // Ignore fallback
  }
}

export function setNativeNavigationBarStyle(style: 'light' | 'dark'): void {
  if (Platform.OS !== 'android') return;
  if (!hasNativeModule('ExpoNavigationBar')) return;
  try {
    const NavigationBar = require('expo-navigation-bar');
    if (NavigationBar && typeof NavigationBar.setStyle === 'function') {
      NavigationBar.setStyle(style)?.catch?.(() => {});
    }
  } catch {
    // Ignore fallback
  }
}

export async function preventAutoHideSplash(): Promise<void> {
  if (!hasNativeModule('ExpoSplashScreen')) return;
  try {
    const SplashScreen = require('expo-splash-screen');
    if (SplashScreen && typeof SplashScreen.preventAutoHideAsync === 'function') {
      await SplashScreen.preventAutoHideAsync();
    }
  } catch {
    // Ignore fallback
  }
}

export async function hideSplash(): Promise<void> {
  if (!hasNativeModule('ExpoSplashScreen')) return;
  try {
    const SplashScreen = require('expo-splash-screen');
    if (SplashScreen && typeof SplashScreen.hideAsync === 'function') {
      await SplashScreen.hideAsync();
    }
  } catch {
    // Ignore fallback
  }
}
