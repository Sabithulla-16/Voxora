export interface ColorTokens {
  bg: string;
  surface: string;
  text: string;
  secondary: string;
  accent: string;
  border: string;
  error: string;
  success: string;
  statusBar: string;
  glow: string;
  subtle: string;
  overlay: string;
}

export const lightColors: ColorTokens = {
  bg: '#F6F5F1',
  surface: '#FFFFFF',
  text: '#202124',
  secondary: '#85847F',
  accent: '#D97757',
  border: '#E8E6E0',
  error: '#BA1A1A',
  success: '#1B873F',
  statusBar: '#202124',
  glow: 'rgba(217, 119, 87, 0)',
  subtle: 'rgba(32, 33, 36, 0.05)',
  overlay: 'rgba(0, 0, 0, 0.4)',
};

export const darkColors: ColorTokens = {
  bg: '#101114',
  surface: '#1A1B20',
  text: '#F5F5F5',
  secondary: '#92939B',
  accent: '#E58B6D',
  border: '#292A30',
  error: '#FFB4AB',
  success: '#62DD9E',
  statusBar: '#F5F5F5',
  glow: 'rgba(229, 139, 109, 0.18)',
  subtle: 'rgba(245, 245, 245, 0.06)',
  overlay: 'rgba(0, 0, 0, 0.65)',
};

export const spacing = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
  massive: 64,
} as const;

export type SpacingTokens = typeof spacing;

export const radii = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  chamfer: 22,
  full: 9999,
} as const;

export type RadiiTokens = typeof radii;

export const typography = {
  fontSize: {
    caption: 12,
    subhead: 13,
    bodySm: 14,
    body: 15,
    bodyLg: 16,
    title: 18,
    headline: 22,
    display: 28,
    hero: 36,
  },
  fontWeight: {
    regular: '400' as const,
    medium: '500' as const,
    semibold: '600' as const,
    bold: '700' as const,
  },
  lineHeight: {
    caption: 16,
    subhead: 18,
    bodySm: 20,
    body: 22,
    bodyLg: 24,
    title: 24,
    headline: 28,
    display: 34,
    hero: 42,
  },
  letterSpacing: {
    tight: -1.0,
    snug: -0.5,
    normal: 0,
    wide: 0.5,
    wider: 1.5,
    tagline: 3.2,
  },
} as const;

export type TypographyTokens = typeof typography;
