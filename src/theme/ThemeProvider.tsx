import React, { createContext, useContext, useState, useMemo, useEffect, useCallback } from 'react';
import { useColorScheme as useRNColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  setNativeSystemUIBackground,
  setNativeNavigationBarStyle,
  hideSplash,
} from './nativeTheme';
import { settingsRepository } from '../database/repositories/settingsRepository';
import {
  lightColors,
  darkColors,
  ColorTokens,
  spacing,
  SpacingTokens,
  radii,
  RadiiTokens,
  typography,
  TypographyTokens,
} from './tokens';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  isDark: boolean;
  colors: ColorTokens;
  spacing: SpacingTokens;
  radii: RadiiTokens;
  typography: TypographyTokens;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

interface ThemeProviderProps {
  children: React.ReactNode;
  initialMode?: ThemeMode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  initialMode = 'system',
}) => {
  const [mode, setModeState] = useState<ThemeMode>(initialMode);
  const [isReady, setIsReady] = useState(false);
  const systemScheme = useRNColorScheme();

  useEffect(() => {
    let isMounted = true;

    // Read saved choice before first render
    (async () => {
      try {
        const saved = await settingsRepository.getTheme();
        if (isMounted && saved) {
          setModeState(saved);
        }
      } catch {
        // Fallback to initialMode
      } finally {
        if (isMounted) {
          setIsReady(true);
        }
      }
    })();

    const unsubscribe = settingsRepository.subscribe(() => {
      settingsRepository.getTheme().then((saved) => {
        if (isMounted && saved) {
          setModeState(saved);
        }
      });
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const setMode = useCallback((newMode: ThemeMode) => {
    setModeState(newMode);
    settingsRepository.setTheme(newMode).catch(() => {});
  }, []);

  const isDark = useMemo(() => {
    if (mode === 'system') {
      return systemScheme === 'dark';
    }
    return mode === 'dark';
  }, [mode, systemScheme]);

  const colors = useMemo(() => {
    return isDark ? darkColors : lightColors;
  }, [isDark]);

  // Sync native window background and navigation bar
  useEffect(() => {
    setNativeSystemUIBackground(colors.bg);
    setNativeNavigationBarStyle(isDark ? 'light' : 'dark');
  }, [colors.bg, isDark]);

  const handleRootLayout = useCallback(async () => {
    if (isReady) {
      await hideSplash();
    }
  }, [isReady]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode,
      isDark,
      colors,
      spacing,
      radii,
      typography,
    }),
    [mode, setMode, isDark, colors]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View
        style={{ flex: 1, backgroundColor: colors.bg }}
        onLayout={handleRootLayout}
      >
        {isReady ? children : null}
      </View>
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextValue => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
