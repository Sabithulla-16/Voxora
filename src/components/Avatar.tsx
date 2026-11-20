import React from 'react';
import { View, Image, ViewStyle, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

export interface AvatarProps {
  name?: string;
  imageUri?: string;
  size?: AvatarSize | number;
  online?: boolean;
  style?: ViewStyle;
}

const sizeMap: Record<AvatarSize, number> = {
  sm: 32,
  md: 44,
  lg: 56,
  xl: 72,
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  imageUri,
  size = 'md',
  online,
  style,
}) => {
  const { colors, radii, spacing } = useTheme();

  const dimension = typeof size === 'number' ? size : sizeMap[size];
  const borderRadius = dimension / 2;

  const initials = name
    ? name
        .split(' ')
        .map((part) => part[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : '?';

  const textVariant = dimension >= 56 ? 'title' : dimension >= 44 ? 'body' : 'caption';

  return (
    <View style={[{ width: dimension, height: dimension, position: 'relative' }, style]}>
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={{
            width: dimension,
            height: dimension,
            borderRadius,
            backgroundColor: colors.surface,
          }}
        />
      ) : (
        <View
          style={{
            width: dimension,
            height: dimension,
            borderRadius,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText
            variant={textVariant}
            weight="semibold"
            color="accent"
          >
            {initials}
          </AppText>
        </View>
      )}

      {online !== undefined ? (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            right: 0,
            width: Math.max(8, dimension * 0.25),
            height: Math.max(8, dimension * 0.25),
            borderRadius: radii.full,
            backgroundColor: online ? colors.success : colors.secondary,
            borderWidth: 2,
            borderColor: colors.bg,
          }}
        />
      ) : null}
    </View>
  );
};
