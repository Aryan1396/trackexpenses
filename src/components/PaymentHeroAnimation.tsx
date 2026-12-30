import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  TurboModuleRegistry,
  UIManager,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { HERO_PAYMENT_SVG_DATA_URI } from '../assets/heroPaymentSvg';

interface PaymentHeroAnimationProps {
  theme: ThemePalette;
}

const ATLAS = require('../../assets/payment-story-atlas.png');

function getWebViewComponent(): React.ComponentType<any> | null {
  try {
    const hasNative =
      Boolean(TurboModuleRegistry.get('RNCWebViewModule')) ||
      Boolean(UIManager.getViewManagerConfig('RNCWebView'));
    if (!hasNative) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView ?? null;
  } catch {
    return null;
  }
}

function GreenCheck({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="-12 -12 24 24" fill="none">
      <Circle r={11} fill="#D6F3DE" stroke="#F2FFF3" strokeWidth={0.9} />
      <Circle r={8.2} fill="#29794D" />
      <Path
        d="M-4 0 L-1.2 2.8 L4.4 -2.8"
        stroke="#FFFFFF"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function StoryCoin({ idSuffix }: { idSuffix: string }) {
  return (
    <Svg width={20} height={20} viewBox="-10 -10 20 20" fill="none">
      <Defs>
        <LinearGradient id={`story-coin-${idSuffix}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFF0AD" />
          <Stop offset="0.5" stopColor="#E5BA63" />
          <Stop offset="1" stopColor="#B17B36" />
        </LinearGradient>
      </Defs>
      <Ellipse cx={0.8} cy={1} rx={7} ry={7.3} fill="#8F6132" />
      <Circle r={7.2} fill={`url(#story-coin-${idSuffix})`} stroke="#FFE9B1" strokeWidth={0.6} />
      <Circle r={5.5} stroke="#B3813C" strokeWidth={0.55} />
      <Path
        d="M-2.7 -3.3 H2.8 M-2.7 -1.1 H2.8 M-0.2 -3.3 C2.7 -2.5 2.4 0.7 -2.3 0.7 L2.5 3.8"
        stroke="#91632B"
        strokeWidth={1.05}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

function FallbackAnimatedHero({ theme }: PaymentHeroAnimationProps) {
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(t, {
        toValue: 10.29,
        duration: 10290,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [t]);

  const act1Opacity = t.interpolate({
    inputRange: [0, 0.17, 2.23, 2.43, 10.29],
    outputRange: [0.35, 1, 1, 0, 0],
  });
  const act2Opacity = t.interpolate({
    inputRange: [0, 2.4, 2.6, 4.66, 4.86, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const act3Opacity = t.interpolate({
    inputRange: [0, 4.83, 5.09, 7.22, 7.49, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const act4Opacity = t.interpolate({
    inputRange: [0, 7.46, 7.65, 9.99, 10.29],
    outputRange: [0, 0, 1, 1, 0],
  });

  const handPhoneX = t.interpolate({
    inputRange: [0, 0.12, 0.92, 1.4, 1.92, 2.43, 10.29],
    outputRange: [-34, -34, 14, 10, -24, -34, -34],
  });
  const handPhoneY = t.interpolate({
    inputRange: [0, 0.12, 0.92, 1.4, 1.92, 2.43, 10.29],
    outputRange: [13, 13, -4, 0, 16, 16, 13],
  });
  const phonePaidOpacity = t.interpolate({
    inputRange: [0, 1.4, 1.55, 2.18, 2.38, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const handCardX = t.interpolate({
    inputRange: [0, 2.43, 3.25, 3.85, 4.45, 4.86, 10.29],
    outputRange: [-38, -38, 12, 9, -24, -38, -38],
  });
  const handCardY = t.interpolate({
    inputRange: [0, 2.43, 3.25, 3.85, 4.45, 4.86, 10.29],
    outputRange: [14, 14, -5, -3, 10, 14, 14],
  });
  const coinOpacity = t.interpolate({
    inputRange: [0, 1.55, 1.75, 2.18, 2.38, 3.85, 4.05, 4.48, 4.68, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
  });
  const coinY = t.interpolate({
    inputRange: [0, 1.55, 2.18, 2.43, 3.85, 4.48, 10.29],
    outputRange: [0, 0, -48, 0, 0, -48, 0],
  });

  const stageText = '#FFF4E4';
  const stageSaveColor = '#8EE2B7';

  return (
    <View style={styles.stageFrame}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: act1Opacity }]}>
        <View style={[styles.cropBox, { left: 217, top: 53, width: 122, height: 144.2 }]}>
          <Image source={ATLAS} style={{ width: 488, height: 325.3, position: 'absolute', left: -309.1, top: -13.3 }} />
        </View>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: handPhoneX }, { translateY: handPhoneY }] }]}>
          <View style={[styles.cropBox, { left: -17, top: 27, width: 224, height: 192.7 }]}>
            <Image source={ATLAS} style={{ width: 587.1, height: 391.4, position: 'absolute', left: -11.8, top: -3.1 }} />
          </View>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: phonePaidOpacity }]}>
            <Svg width={340} height={254} viewBox="0 0 340 254" fill="none">
              <Path d="M127 77 L179 78.6 L175.9 136.5 L122.6 134.8 Z" fill="#F3E5CF" />
              <G transform="translate(150 103) scale(0.88)">
                <Circle r={11} fill="#D6F3DE" />
                <Circle r={8.2} fill="#29794D" />
                <Path d="M-4 0 L-1.2 2.8 L4.4 -2.8" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
              </G>
              <SvgText x={149.5} y={121.8} textAnchor="middle" fill="#286B48" fontSize={6.6} fontWeight="700">PAID</SvgText>
            </Svg>
          </Animated.View>
        </Animated.View>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, { opacity: act2Opacity }]}>
        <View style={[styles.cropBox, { left: 218, top: 72, width: 121, height: 123.7 }]}>
          <Image source={ATLAS} style={{ width: 414.8, height: 276.6, position: 'absolute', left: -249.9, top: -145 }} />
        </View>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: handCardX }, { translateY: handCardY }] }]}>
          <View style={[styles.cropBox, { left: -28, top: 68, width: 245, height: 158.2 }]}>
            <Image source={ATLAS} style={{ width: 514.8, height: 343.2, position: 'absolute', left: 0, top: -185 }} />
          </View>
        </Animated.View>
      </Animated.View>

      <Animated.View style={[styles.coinSpot, { opacity: coinOpacity, transform: [{ translateY: coinY }] }]}>
        <StoryCoin idSuffix="fb" />
      </Animated.View>

      <Animated.View style={[styles.budgetCardWrap, { opacity: act3Opacity }]}>
        <View style={[styles.budgetCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={[styles.budgetHeading, { color: theme.textPrimary }]}>Tracker</Text>
          <View style={[styles.budgetSummary, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
            <Text style={[styles.budgetLabel, { color: theme.textSecondary }]}>Today&apos;s spending</Text>
            <Text style={[styles.budgetAmount, { color: theme.textPrimary }]}>₹880</Text>
            <Text style={[styles.budgetMeta, { color: theme.textSecondary }]}>
              Remaining <Text style={{ color: theme.income, fontFamily: FONTS.extraBold }}>₹2,120</Text>
            </Text>
          </View>
          <View style={styles.toastRow}>
            <GreenCheck size={16} />
            <Text style={{ fontSize: 11, fontFamily: FONTS.bold, color: theme.textPrimary }}>
              Café · UPI · ₹240 &amp; Groceries · Card · ₹640
            </Text>
          </View>
        </View>
      </Animated.View>

      <Animated.View style={[styles.endCardWrap, { opacity: act4Opacity }]}>
        <Text style={[styles.endTrack, { color: stageText }]}>Auto-track every payment.</Text>
        <Text style={[styles.endSpend, { color: stageText }]}>Spend less.</Text>
        <Text style={[styles.endSave, { color: stageSaveColor }]}>Save more.</Text>
      </Animated.View>
    </View>
  );
}

export function PaymentHeroAnimation({ theme }: PaymentHeroAnimationProps) {
  const WebViewComponent = useMemo(() => getWebViewComponent(), []);

  const html = useMemo(() => {
    const colorScheme = theme.mode === 'dark' ? 'dark' : 'light';
    return `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <meta name="color-scheme" content="${colorScheme}" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: transparent;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      img {
        width: 100%;
        height: 100%;
        max-width: 270px;
        max-height: 185px;
        object-fit: contain;
        background: transparent;
        display: block;
        pointer-events: none;
      }
    </style>
  </head>
  <body>
    <img src="${HERO_PAYMENT_SVG_DATA_URI}" alt="Tracker payment animation" />
  </body>
</html>`;
  }, [theme.mode]);

  return (
    <View style={[styles.hero, { backgroundColor: '#5C3A21' }]}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 282" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="hero-brown-bg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#896347" />
            <Stop offset="0.55" stopColor="#69452C" />
            <Stop offset="1" stopColor="#3F2614" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="375" height="282" fill="url(#hero-brown-bg)" />
      </Svg>
      {WebViewComponent ? (
        <View style={styles.webviewStage}>
          <WebViewComponent
            source={{ html }}
            originWhitelist={['*']}
            scrollEnabled={false}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            style={styles.webview}
            pointerEvents="none"
          />
        </View>
      ) : (
        <FallbackAnimatedHero theme={theme} />
      )}

      {/* Smooth S-Curve Wave Split */}
      <Svg style={styles.wave} viewBox="0 0 375 36" preserveAspectRatio="none">
        <Path
          d="M0 14 C 95 36, 240 -4, 375 16 L 375 36 L 0 36 Z"
          fill={theme.bgCanvas}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 238,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 18,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'transparent',
  },
  webviewStage: {
    width: '100%',
    height: 196,
    backgroundColor: 'transparent',
  },
  stageFrame: {
    width: 340,
    height: 248,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropBox: {
    position: 'absolute',
    overflow: 'hidden',
  },
  coinSpot: {
    position: 'absolute',
    left: 260,
    top: 95,
    width: 20,
    height: 20,
  },
  budgetCardWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budgetCard: {
    width: 294,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  budgetHeading: {
    fontSize: 15,
    fontFamily: FONTS.extraBold,
  },
  budgetSummary: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  budgetLabel: {
    fontSize: 10,
    fontFamily: FONTS.bold,
  },
  budgetAmount: {
    fontSize: 24,
    fontFamily: FONTS.extraBold,
  },
  budgetMeta: {
    fontSize: 10,
    fontFamily: FONTS.medium,
  },
  toastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  endCardWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 4,
  },
  endTrack: {
    fontSize: 19,
    fontFamily: FONTS.semiBold,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  endSpend: {
    fontSize: 31,
    fontFamily: FONTS.extraBold,
    letterSpacing: -1,
    textAlign: 'center',
  },
  endSave: {
    fontSize: 36,
    fontFamily: FONTS.extraBold,
    letterSpacing: -1.2,
    textAlign: 'center',
  },
  webviewContainer: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  wave: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    width: '100%',
    height: 36,
  },
});
