import React from 'react';
import { View, Image, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { AvatarDescriptor } from '@voxora/shared';

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

export const AVATAR_COLOR_MAP: Record<string, string> = {
  teal: '#0D9488',
  coral: '#E58B6D',
  amber: '#D97706',
  emerald: '#059669',
  indigo: '#4F46E5',
  violet: '#7C3AED',
  rose: '#E11D48',
  sky: '#0284C7',
  slate: '#475569',
  blue: '#2563EB',
};

export const AVATAR_PRESET_ICONS: Record<string, { icon: keyof typeof Ionicons.glyphMap; bg: string }> = {
  preset_1: { icon: 'sparkles', bg: '#4F46E5' },
  preset_2: { icon: 'planet', bg: '#0284C7' },
  preset_3: { icon: 'leaf', bg: '#059669' },
  preset_4: { icon: 'flame', bg: '#E58B6D' },
  preset_5: { icon: 'flash', bg: '#D97706' },
  preset_6: { icon: 'shield-checkmark', bg: '#0D9488' },
  preset_7: { icon: 'cube', bg: '#7C3AED' },
  preset_8: { icon: 'heart', bg: '#E11D48' },
};

export interface AvatarProps {
  name?: string;
  imageUri?: string;
  avatarDescriptor?: AvatarDescriptor;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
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
  avatarDescriptor,
  avatarKind,
  avatarValue,
  size = 'md',
  online,
  style,
}) => {
  const { colors, radii } = useTheme();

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

  // Determine effective descriptor
  const kind = avatarDescriptor?.kind || avatarKind;
  const value = avatarDescriptor?.value || avatarValue;

  const renderContent = () => {
    // 1. Preset avatar icon
    if (kind === 'preset' && value && AVATAR_PRESET_ICONS[value]) {
      const preset = AVATAR_PRESET_ICONS[value];
      const iconSize = Math.round(dimension * 0.52);
      return (
        <View
          style={{
            width: dimension,
            height: dimension,
            borderRadius,
            backgroundColor: preset.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={preset.icon} size={iconSize} color="#FFFFFF" />
        </View>
      );
    }

    // 2. Local photo image
    if (imageUri) {
      return (
        <Image
          source={{ uri: imageUri }}
          style={{
            width: dimension,
            height: dimension,
            borderRadius,
            backgroundColor: colors.surface,
          }}
        />
      );
    }

    // 3. Initial on chosen background color
    if (kind === 'initial' && value && AVATAR_COLOR_MAP[value]) {
      const bgColor = AVATAR_COLOR_MAP[value];
      return (
        <View
          style={{
            width: dimension,
            height: dimension,
            borderRadius,
            backgroundColor: bgColor,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText
            variant={textVariant}
            weight="semibold"
            customColor="#FFFFFF"
          >
            {initials}
          </AppText>
        </View>
      );
    }

    // 4. Default fallback: initial on neutral surface
    return (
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
    );
  };

  return (
    <View style={[{ width: dimension, height: dimension, position: 'relative' }, style]}>
      {renderContent()}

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
