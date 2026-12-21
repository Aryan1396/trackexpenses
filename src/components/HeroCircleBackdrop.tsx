import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { ThemePalette } from '../theme/colors';

interface HeroCircleBackdropProps {
  theme: ThemePalette;
}

/**
 * Renders the Tracker contour-ring spend card background:
 * 135deg gradient + top-left warm glow + two concentric contour rings at 95% 1%.
 */
export function HeroCircleBackdrop({ theme }: HeroCircleBackdropProps) {
  const isDark = theme.mode === 'dark';

  const heroFrom = isDark ? '#3C332D' : '#76523B';
  const heroTo = isDark ? '#242326' : '#4B3020';
  const glowColor = isDark ? '#DEAE80' : '#EFC18F';
  const glowOpacity = isDark ? 0.1 : 0.16;
  const arcColor = isDark ? '#F0D9BC' : '#FFE8CC';
  const arcOpacity = isDark ? 0.055 : 0.085;
  const arcSoftOpacity = isDark ? 0.028 : 0.035;

  return (
    <View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      style={[
        StyleSheet.absoluteFill,
        { zIndex: 0, borderRadius: 27, overflow: 'hidden' },
      ]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 340 200" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="heroBaseGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={heroFrom} />
            <Stop offset="1" stopColor={heroTo} />
          </LinearGradient>
          <RadialGradient id="heroTopGlow" cx="0.08" cy="0" r="0.72">
            <Stop offset="0" stopColor={glowColor} stopOpacity={glowOpacity} />
            <Stop offset="1" stopColor={glowColor} stopOpacity={0} />
          </RadialGradient>
          <ClipPath id="heroRoundedClip">
            <Rect x="0" y="0" width="340" height="200" rx="26" ry="26" />
          </ClipPath>
        </Defs>

        <G clipPath="url(#heroRoundedClip)">
          {/* Base 135deg gradient */}
          <Rect x="0" y="0" width="340" height="200" fill="url(#heroBaseGrad)" />
          {/* Top-left warm glow */}
          <Rect x="0" y="0" width="340" height="200" fill="url(#heroTopGlow)" />

          {/* Concentric contour rings centered at 95% 1% (323, 2) */}
          <Circle
            cx="323"
            cy="2"
            r="82"
            stroke={arcColor}
            strokeOpacity={arcOpacity}
            strokeWidth="16"
            fill="none"
          />
          <Circle
            cx="323"
            cy="2"
            r="115.5"
            stroke={arcColor}
            strokeOpacity={arcSoftOpacity}
            strokeWidth="17"
            fill="none"
          />
        </G>
      </Svg>
    </View>
  );
}
