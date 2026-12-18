import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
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

interface PaymentHeroAnimationProps {
  theme: ThemePalette;
}

const ATLAS = require('../../assets/payment-story-atlas.png');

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

export function PaymentHeroAnimation({ theme }: PaymentHeroAnimationProps) {
  // 10.29s 4-act story loop matching assets/hero-payment.svg.svg:
  // Act 1: QR (0..2.43s) -> Act 2: Card (2.43..4.86s) -> Act 3: Budget (4.86..7.49s) -> Act 4: Closing Message (7.49..10.29s)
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

  // Act visibility (exact 10.29s keyframes from hero-payment.svg.svg)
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

  // Act 1: Hand + Phone approach & retract (0..2.43s)
  const handPhoneX = t.interpolate({
    inputRange: [0, 0.12, 0.92, 1.4, 1.92, 2.43, 10.29],
    outputRange: [-34, -34, 14, 10, -24, -34, -34],
  });
  const handPhoneY = t.interpolate({
    inputRange: [0, 0.12, 0.92, 1.4, 1.92, 2.43, 10.29],
    outputRange: [13, 13, -4, 0, 16, 16, 13],
  });

  // Act 1: QR scan light + laser
  const qrOverlayOpacity = t.interpolate({
    inputRange: [0, 0.96, 1.07, 1.4, 1.5, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const qrLaserY = t.interpolate({
    inputRange: [0, 1.02, 1.4, 10.29],
    outputRange: [-9, -9, 33, 33],
  });
  const phonePaidOpacity = t.interpolate({
    inputRange: [0, 1.4, 1.55, 2.18, 2.38, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });

  // Act 2: Hand + Card approach & retract (2.43..4.86s)
  const handCardX = t.interpolate({
    inputRange: [0, 2.43, 2.55, 3.35, 3.83, 4.35, 4.86, 10.29],
    outputRange: [-42, -42, -42, 13, 9, -24, -42, -42],
  });
  const handCardY = t.interpolate({
    inputRange: [0, 2.43, 2.55, 3.35, 3.83, 4.35, 4.86, 10.29],
    outputRange: [16, 16, 16, -9, -6, 15, 16, 16],
  });
  const nfcOpacity = t.interpolate({
    inputRange: [0, 3.39, 3.51, 3.83, 3.95, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const terminalPaidOpacity = t.interpolate({
    inputRange: [0, 3.83, 3.98, 4.61, 4.8, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });

  // Toasts (Act 1 & Act 2)
  const toast1Opacity = t.interpolate({
    inputRange: [0, 1.47, 1.62, 2.18, 2.38, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const toast1Y = t.interpolate({
    inputRange: [0, 1.47, 1.64, 10.29],
    outputRange: [10, 10, 0, 0],
  });
  const toast2Opacity = t.interpolate({
    inputRange: [0, 3.9, 4.05, 4.61, 4.8, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const toast2Y = t.interpolate({
    inputRange: [0, 3.9, 4.07, 10.29],
    outputRange: [10, 10, 0, 0],
  });

  // Floating coins
  const coin1Opacity = t.interpolate({
    inputRange: [0, 1.5, 1.62, 1.88, 2.05, 3.93, 4.05, 4.31, 4.48, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
  });
  const coin1X = t.interpolate({
    inputRange: [0, 1.5, 1.96, 3.93, 4.39, 10.29],
    outputRange: [0, 0, -13, 0, -13, -13],
  });
  const coin1Y = t.interpolate({
    inputRange: [0, 1.5, 1.96, 3.93, 4.39, 10.29],
    outputRange: [0, 0, -50, 0, -50, -50],
  });

  const coin2Opacity = t.interpolate({
    inputRange: [0, 1.58, 1.7, 1.96, 2.13, 4.01, 4.13, 4.39, 4.56, 10.29],
    outputRange: [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
  });
  const coin2X = t.interpolate({
    inputRange: [0, 1.58, 2.04, 4.01, 4.47, 10.29],
    outputRange: [0, 0, 28, 0, 28, 28],
  });
  const coin2Y = t.interpolate({
    inputRange: [0, 1.58, 2.04, 4.01, 4.47, 10.29],
    outputRange: [0, 0, -38, 0, -38, -38],
  });

  // Act 3 staggered entries (4.86..7.49s)
  const ledger1Opacity = t.interpolate({
    inputRange: [0, 5.02, 5.38, 10.29],
    outputRange: [0, 0, 1, 1],
  });
  const ledger1X = t.interpolate({
    inputRange: [0, 5.02, 5.38, 10.29],
    outputRange: [18, 18, 0, 0],
  });
  const ledger2Opacity = t.interpolate({
    inputRange: [0, 5.42, 5.82, 10.29],
    outputRange: [0, 0, 1, 1],
  });
  const ledger2X = t.interpolate({
    inputRange: [0, 5.42, 5.82, 10.29],
    outputRange: [18, 18, 0, 0],
  });
  const autoPillOpacity = t.interpolate({
    inputRange: [0, 5.86, 6.18, 10.29],
    outputRange: [0, 0, 1, 1],
  });

  // Act 4 staggered closing lines (7.49..10.29s)
  const endLine1Y = t.interpolate({
    inputRange: [0, 7.49, 7.82, 10.29],
    outputRange: [10, 10, 0, 0],
  });
  const endLine2Y = t.interpolate({
    inputRange: [0, 7.62, 7.98, 10.29],
    outputRange: [12, 12, 0, 0],
  });
  const endLine3Y = t.interpolate({
    inputRange: [0, 7.76, 8.14, 10.29],
    outputRange: [14, 14, 0, 0],
  });

  const stageBg = theme.mode === 'dark' ? '#2A2321' : '#5C3A21';
  const stageText = theme.mode === 'dark' ? '#F1DAC0' : '#FFF4E4';

  return (
    <View style={[styles.hero, { backgroundColor: stageBg }]}>
      <View style={styles.stageFrame}>
        {/* ACT 1: Realistic Hand Holding Phone Scanning QR Stand */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: act1Opacity }]}>
          {/* QR Stand Cutout (atlas 973,42,384,454 -> 122 x 144.2) */}
          <View style={[styles.cropBox, { left: 217, top: 53, width: 122, height: 144.2 }]}>
            <Image
              source={ATLAS}
              style={{
                width: 488,
                height: 325.3,
                position: 'absolute',
                left: -309.1,
                top: -13.3,
              }}
            />
          </View>

          {/* Scan Light Cone */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: qrOverlayOpacity }]}>
            <Svg width={340} height={254} viewBox="0 0 340 254" fill="none">
              <Defs>
                <LinearGradient id="photo-scan-light" x1="0" y1="0.5" x2="1" y2="0.5">
                  <Stop offset="0" stopColor="#B8F6CE" stopOpacity={0.035} />
                  <Stop offset="1" stopColor="#B8F6CE" stopOpacity={0.3} />
                </LinearGradient>
              </Defs>
              <Path d="M179 85 L253 74 L290 76 L291 129 L249 131 L179 111 Z" fill="url(#photo-scan-light)" />
              <Path d="M179 85 L253 74 M179 111 L249 131" stroke="#B8F6CE" strokeOpacity={0.42} strokeWidth={0.6} />
            </Svg>
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: qrLaserY }] }]}>
              <Svg width={340} height={254} viewBox="0 0 340 254" fill="none">
                <Path d="M246 88 L294 90" stroke="#B7FFCB" strokeWidth={1.5} strokeLinecap="round" />
              </Svg>
            </Animated.View>
          </Animated.View>

          {/* Hand + Phone Cutout (atlas 31,8,586,504 -> 224 x 192.7) */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ translateX: handPhoneX }, { translateY: handPhoneY }] },
            ]}
          >
            <View style={[styles.cropBox, { left: -17, top: 27, width: 224, height: 192.7 }]}>
              <Image
                source={ATLAS}
                style={{
                  width: 587.1,
                  height: 391.4,
                  position: 'absolute',
                  left: -11.8,
                  top: -3.1,
                }}
              />
            </View>
            {/* PAID Overlay on Phone Screen */}
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: phonePaidOpacity }]}>
              <Svg width={340} height={254} viewBox="0 0 340 254" fill="none">
                <Defs>
                  <LinearGradient id="photo-paid-screen" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#F3E5CF" />
                    <Stop offset="1" stopColor="#EEDBBF" />
                  </LinearGradient>
                </Defs>
                <Path d="M127 77 L179 78.6 L175.9 136.5 L122.6 134.8 Z" fill="url(#photo-paid-screen)" />
                <G transform="translate(150 103) scale(0.88)">
                  <Circle r={11} fill="#D6F3DE" stroke="#F2FFF3" strokeWidth={0.9} />
                  <Circle r={8.2} fill="#29794D" />
                  <Path d="M-4 0 L-1.2 2.8 L4.4 -2.8" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                </G>
                <SvgText x={149.5} y={121.8} textAnchor="middle" fill="#286B48" fontSize={6.6} fontWeight="700" letterSpacing={0.3}>
                  PAID
                </SvgText>
              </Svg>
            </Animated.View>
          </Animated.View>

          {/* Act 1 Toast */}
          <Animated.View
            style={[
              styles.toastPill,
              { opacity: toast1Opacity, transform: [{ translateY: toast1Y }] },
            ]}
          >
            <GreenCheck size={18} />
            <View>
              <Text style={styles.toastTitle}>Expense recorded</Text>
              <Text style={styles.toastSub}>Café · UPI · ₹240</Text>
            </View>
          </Animated.View>
        </Animated.View>

        {/* ACT 2: Realistic Hand Tapping Card on POS Terminal */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: act2Opacity }]}>
          {/* POS Terminal Cutout (atlas 925,537,448,458 -> 121 x 123.7) */}
          <View style={[styles.cropBox, { left: 218, top: 72, width: 121, height: 123.7 }]}>
            <Image
              source={ATLAS}
              style={{
                width: 414.9,
                height: 276.6,
                position: 'absolute',
                left: -249.8,
                top: -145,
              }}
            />
          </View>

          {/* POS Display Paid Check */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: terminalPaidOpacity }]}>
            <Svg width={340} height={254} viewBox="0 0 340 254" fill="none">
              <Path d="M278 89 L304 89 L298 114 L272 114 Z" fill="#17281E" />
              <G transform="translate(288 102) scale(0.85)">
                <Circle r={11} fill="#D6F3DE" stroke="#F2FFF3" strokeWidth={0.9} />
                <Circle r={8.2} fill="#29794D" />
                <Path d="M-4 0 L-1.2 2.8 L4.4 -2.8" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
              </G>
            </Svg>
          </Animated.View>

          {/* Hand + Card Cutout (atlas 0,552,731,472 -> 245 x 158.2) */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ translateX: handCardX }, { translateY: handCardY }] },
            ]}
          >
            <View style={[styles.cropBox, { left: -28, top: 68, width: 245, height: 158.2 }]}>
              <Image
                source={ATLAS}
                style={{
                  width: 514.8,
                  height: 343.2,
                  position: 'absolute',
                  left: 0,
                  top: -185,
                }}
              />
            </View>
          </Animated.View>

          {/* NFC Radio Arcs */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: nfcOpacity }]}>
            <Svg width={340} height={254} viewBox="0 0 340 254" fill="none">
              <Path d="M219 109 Q225 114 219 119" stroke="#D8F7DD" strokeWidth={1.9} strokeLinecap="round" />
              <Path d="M225 105 Q235 114 225 123" stroke="#D8F7DD" strokeWidth={1.9} strokeLinecap="round" opacity={0.82} />
              <Path d="M232 101 Q246 114 232 127" stroke="#D8F7DD" strokeWidth={1.9} strokeLinecap="round" opacity={0.62} />
            </Svg>
          </Animated.View>

          {/* Act 2 Toast */}
          <Animated.View
            style={[
              styles.toastPill,
              { opacity: toast2Opacity, transform: [{ translateY: toast2Y }] },
            ]}
          >
            <GreenCheck size={18} />
            <View>
              <Text style={styles.toastTitle}>Expense recorded</Text>
              <Text style={styles.toastSub}>Groceries · Card · ₹640</Text>
            </View>
          </Animated.View>
        </Animated.View>

        {/* Shared Floating Gold Coins */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.coinSpot,
            { opacity: coin1Opacity, transform: [{ translateX: coin1X }, { translateY: coin1Y }] },
          ]}
        >
          <StoryCoin idSuffix="1" />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.coinSpot,
            { opacity: coin2Opacity, transform: [{ translateX: coin2X }, { translateY: coin2Y }] },
          ]}
        >
          <StoryCoin idSuffix="2" />
        </Animated.View>

        {/* ACT 3: Tracker Budget Overview Ledger Card */}
        <Animated.View style={[styles.budgetCardWrap, { opacity: act3Opacity }]}>
          <View
            style={[
              styles.budgetCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={styles.budgetHeader}>
              <View style={styles.budgetBrandRow}>
                <View style={[styles.budgetLogo, { backgroundColor: theme.mainComp }]}>
                  <Text style={[styles.budgetLogoText, { color: theme.mainCompText }]}>₹</Text>
                </View>
                <View>
                  <Text style={[styles.budgetTitle, { color: theme.textPrimary }]}>Tracker</Text>
                  <Text style={[styles.budgetSub, { color: theme.textSecondary }]}>Monthly Budget · ₹3,000</Text>
                </View>
              </View>
              <Animated.View style={[styles.autoPill, { opacity: autoPillOpacity }]}>
                <Text style={styles.autoPillText}>✓ Auto-tracked</Text>
              </Animated.View>
            </View>

            <Animated.View
              style={[
                styles.ledgerRow,
                { backgroundColor: theme.bgSubtle, opacity: ledger1Opacity, transform: [{ translateX: ledger1X }] },
              ]}
            >
              <Text style={[styles.ledgerTitle, { color: theme.textPrimary }]}>☕ Café · UPI</Text>
              <Text style={[styles.ledgerAmt, { color: theme.expense }]}>-₹240</Text>
            </Animated.View>

            <Animated.View
              style={[
                styles.ledgerRow,
                { backgroundColor: theme.bgSubtle, opacity: ledger2Opacity, transform: [{ translateX: ledger2X }] },
              ]}
            >
              <Text style={[styles.ledgerTitle, { color: theme.textPrimary }]}>🛒 Groceries · Card</Text>
              <Text style={[styles.ledgerAmt, { color: theme.expense }]}>-₹640</Text>
            </Animated.View>

            <View style={styles.budgetFooter}>
              <View style={styles.budgetTotals}>
                <Text style={[styles.budgetMeta, { color: theme.textSecondary }]}>
                  Spent <Text style={{ color: theme.textPrimary, fontFamily: FONTS.extraBold }}>₹880</Text>
                </Text>
                <Text style={[styles.budgetMeta, { color: theme.textSecondary }]}>
                  Remaining <Text style={{ color: theme.income, fontFamily: FONTS.extraBold }}>₹2,120</Text>
                </Text>
              </View>
              <View style={[styles.budgetTrack, { backgroundColor: theme.bgSubtle }]}>
                <View style={[styles.budgetFill, { width: '29.3%', backgroundColor: theme.mainComp }]} />
              </View>
            </View>
          </View>
        </Animated.View>

        {/* ACT 4: Closing Message (#photo-end from hero-payment.svg.svg) */}
        <Animated.View style={[styles.endCardWrap, { opacity: act4Opacity }]}>
          <Animated.Text
            style={[
              styles.endTrack,
              { color: stageText, transform: [{ translateY: endLine1Y }] },
            ]}
          >
            Auto-track every payment.
          </Animated.Text>
          <Animated.Text
            style={[
              styles.endSpend,
              { color: stageText, transform: [{ translateY: endLine2Y }] },
            ]}
          >
            Spend less.
          </Animated.Text>
          <Animated.Text
            style={[
              styles.endSave,
              { transform: [{ translateY: endLine3Y }] },
            ]}
          >
            Save more.
          </Animated.Text>
        </Animated.View>
      </View>

      {/* Smooth S-Curve Wave Split */}
      <Svg style={styles.wave} viewBox="0 0 375 38" preserveAspectRatio="none">
        <Path
          d="M0 24 C 105 46, 255 -4, 375 20 L 375 38 L 0 38 Z"
          fill={theme.bgCard}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 282,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 20,
    overflow: 'hidden',
    position: 'relative',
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
  toastPill: {
    position: 'absolute',
    left: 192,
    top: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(26, 33, 28, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(219, 234, 216, 0.38)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  toastTitle: {
    color: '#F8F5EA',
    fontSize: 9.5,
    fontFamily: FONTS.extraBold,
  },
  toastSub: {
    color: '#BDD9C1',
    fontSize: 8,
    fontFamily: FONTS.medium,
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
    paddingHorizontal: 18,
  },
  budgetCard: {
    width: '100%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  budgetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  budgetBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  budgetLogo: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budgetLogoText: {
    fontSize: 13,
    fontFamily: FONTS.extraBold,
  },
  budgetTitle: {
    fontSize: 12.5,
    fontFamily: FONTS.extraBold,
  },
  budgetSub: {
    fontSize: 10,
    fontFamily: FONTS.medium,
  },
  autoPill: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  autoPillText: {
    color: '#34D399',
    fontSize: 9.5,
    fontFamily: FONTS.extraBold,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  ledgerTitle: {
    fontSize: 11.5,
    fontFamily: FONTS.bold,
  },
  ledgerAmt: {
    fontSize: 11.5,
    fontFamily: FONTS.extraBold,
  },
  budgetFooter: {
    gap: 5,
    marginTop: 2,
  },
  budgetTotals: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  budgetMeta: {
    fontSize: 10.5,
    fontFamily: FONTS.medium,
  },
  budgetTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  budgetFill: {
    height: '100%',
    borderRadius: 999,
  },
  caption: {
    fontSize: 10.5,
    fontFamily: FONTS.extraBold,
    letterSpacing: 2.2,
    opacity: 0.9,
    marginTop: -6,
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
    color: '#BCEACD',
    textAlign: 'center',
  },
  wave: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    width: '100%',
    height: 38,
  },
});
