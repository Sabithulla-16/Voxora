import React from 'react';
import { View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { ColorTokens, SpacingTokens } from '../theme/tokens';

export interface DividerProps {
  thickness?: number;
  color?: keyof ColorTokens;
  customColor?: string;
  marginVertical?: keyof SpacingTokens | number;
  marginHorizontal?: keyof SpacingTokens | number;
  style?: ViewStyle;
}

export const Divider: React.FC<DividerProps> = ({
  thickness = 1,
  color = 'border',
  customColor,
  marginVertical = 'none',
  marginHorizontal = 'none',
  style,
}) => {
  const { colors, spacing } = useTheme();

  const resolvedColor = customColor || colors[color];
  const mv = typeof marginVertical === 'number' ? marginVertical : spacing[marginVertical];
  const mh = typeof marginHorizontal === 'number' ? marginHorizontal : spacing[marginHorizontal];

  const dividerStyle: ViewStyle = {
    height: thickness,
    backgroundColor: resolvedColor,
    marginVertical: mv,
    marginHorizontal: mh,
    width: '100%',
  };

  return <View style={[dividerStyle, style]} />;
};
