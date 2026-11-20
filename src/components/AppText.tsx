import React from 'react';
import { Text, TextProps, TextStyle, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { ColorTokens } from '../theme/tokens';

export type TextVariant =
  | 'caption'
  | 'subhead'
  | 'bodySm'
  | 'body'
  | 'bodyLg'
  | 'title'
  | 'headline'
  | 'display'
  | 'hero';

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: keyof ColorTokens;
  customColor?: string;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  align?: TextStyle['textAlign'];
  uppercase?: boolean;
  letterSpacing?: number;
}

export const AppText: React.FC<AppTextProps> = ({
  variant = 'body',
  color,
  customColor,
  weight,
  align,
  uppercase,
  letterSpacing,
  style,
  children,
  ...props
}) => {
  const { colors, typography } = useTheme();

  const textColor = customColor || (color ? colors[color] : colors.text);
  const fontSize = typography.fontSize[variant];
  const lineHeight = typography.lineHeight[variant];
  const fontWeight = weight ? typography.fontWeight[weight] : typography.fontWeight.regular;

  const textStyle: TextStyle = {
    color: textColor,
    fontSize,
    lineHeight,
    fontWeight,
    textAlign: align,
    textTransform: uppercase ? 'uppercase' : 'none',
    letterSpacing,
  };

  return (
    <Text style={[textStyle, style]} {...props}>
      {children}
    </Text>
  );
};
