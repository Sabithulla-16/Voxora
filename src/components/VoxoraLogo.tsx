import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, Easing } from 'react-native';
import Svg, { Rect, Circle, G } from 'react-native-svg';
import { useTheme } from '../theme';

export interface VoxoraLogoProps {
  size?: number;
  animated?: boolean;
}

export const VoxoraLogo: React.FC<VoxoraLogoProps> = ({
  size = 96,
  animated = true,
}) => {
  const { colors } = useTheme();

  // Subtle pulsing animations for acoustic bars
  const pulseAnim1 = useRef(new Animated.Value(0.5)).current;
  const pulseAnim2 = useRef(new Animated.Value(0.85)).current;
  const pulseAnim3 = useRef(new Animated.Value(1)).current;
  const pulseAnim4 = useRef(new Animated.Value(0.85)).current;
  const pulseAnim5 = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (!animated) return;

    const createLoop = (anim: Animated.Value, minVal: number, maxVal: number, duration: number, delay: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: maxVal,
            duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
          Animated.timing(anim, {
            toValue: minVal,
            duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    };

    const loop1 = createLoop(pulseAnim1, 0.35, 0.7, 900, 100);
    const loop2 = createLoop(pulseAnim2, 0.55, 1, 900, 250);
    const loop3 = createLoop(pulseAnim3, 0.7, 1.15, 900, 400);
    const loop4 = createLoop(pulseAnim4, 0.55, 1, 900, 200);
    const loop5 = createLoop(pulseAnim5, 0.35, 0.7, 900, 350);

    Animated.parallel([loop1, loop2, loop3, loop4, loop5]).start();

    return () => {
      loop1.stop();
      loop2.stop();
      loop3.stop();
      loop4.stop();
      loop5.stop();
    };
  }, [animated]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 96 96" fill="none">
        {/* Outer Privacy Boundary: Modern Continuous Geometric Chamfer */}
        <Rect
          x="14"
          y="14"
          width="68"
          height="68"
          rx="22"
          stroke={colors.text}
          strokeWidth="2.5"
          opacity={0.14}
        />
        <Rect
          x="19"
          y="19"
          width="58"
          height="58"
          rx="18"
          stroke={colors.border}
          strokeWidth="1.2"
        />

        {/* Subtle Acoustic Concentric Touch Rings */}
        <Circle
          cx="48"
          cy="48"
          r="33"
          stroke={colors.accent}
          strokeWidth="1"
          strokeDasharray="3 4"
          opacity={0.35}
        />
        <Circle
          cx="48"
          cy="48"
          r="24"
          stroke={colors.text}
          strokeWidth="1"
          opacity={0.12}
        />

        {/* Central Acoustic Soundwave & Voiceform Bars */}
        {/* Bar 1 (Outer left) */}
        <Rect
          x="29.5"
          y="41"
          width="3"
          height="14"
          rx="1.5"
          fill={colors.text}
          opacity={0.45}
        />
        {/* Bar 2 (Mid left) */}
        <Rect
          x="37"
          y="34"
          width="3.2"
          height="28"
          rx="1.6"
          fill={colors.text}
          opacity={0.85}
        />
        {/* Bar 3 (Center Anchor - Signature Accent Soundwave) */}
        <Rect
          x="46.4"
          y="27"
          width="3.2"
          height="42"
          rx="1.6"
          fill={colors.accent}
        />
        {/* Bar 4 (Mid right) */}
        <Rect
          x="55.8"
          y="34"
          width="3.2"
          height="28"
          rx="1.6"
          fill={colors.text}
          opacity={0.85}
        />
        {/* Bar 5 (Outer right) */}
        <Rect
          x="63.5"
          y="41"
          width="3"
          height="14"
          rx="1.5"
          fill={colors.text}
          opacity={0.45}
        />

        {/* Tap Interaction Nodes: Micro Precision Anchor Dots */}
        <Circle cx="48" cy="19" r="2.2" fill={colors.accent} />
        <Circle cx="48" cy="77" r="2" fill={colors.secondary} opacity={0.5} />
      </Svg>
    </View>
  );
};
