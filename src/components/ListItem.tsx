import React from 'react';
import {
  TouchableOpacity,
  View,
  ViewStyle,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Divider } from './Divider';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  showDivider?: boolean;
  style?: ViewStyle;
  disabled?: boolean;
}

export const ListItem: React.FC<ListItemProps> = ({
  title,
  subtitle,
  left,
  right,
  onPress,
  showDivider = true,
  style,
  disabled = false,
}) => {
  const { colors, spacing } = useTheme();

  const ContainerComponent = onPress ? TouchableOpacity : View;

  return (
    <View style={style}>
      <ContainerComponent
        activeOpacity={0.7}
        onPress={onPress}
        disabled={disabled || !onPress}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.lg,
        }}
      >
        {left ? <View style={{ marginRight: spacing.md }}>{left}</View> : null}

        <View style={{ flex: 1, justifyContent: 'center' }}>
          <AppText variant="body" weight="medium" color="text" numberOfLines={1}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText
              variant="subhead"
              color="secondary"
              numberOfLines={1}
              style={{ marginTop: 2 }}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>

        {right ? <View style={{ marginLeft: spacing.md }}>{right}</View> : null}
      </ContainerComponent>

      {showDivider ? (
        <Divider
          marginHorizontal="lg"
          style={{ opacity: 0.6 }}
        />
      ) : null}
    </View>
  );
};
