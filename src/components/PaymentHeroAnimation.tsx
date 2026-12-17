import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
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

function QrFinder({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Rect width={11} height={11} rx={1.15} fill="#62452F" />
      <Rect x={2} y={2} width={7} height={7} rx={0.55} fill="#FFFDF8" />
      <Rect x={3.6} y={3.6} width={3.8} height={3.8} rx={0.4} fill="#62452F" />
    </G>
  );
}

function GoldCoinSvg({
  rotateDeg = 0,
  scale = 1,
  idSuffix,
}: {
  rotateDeg?: number;
  scale?: number;
  idSuffix: string;
}) {
  return (
    <Svg width={28} height={32} viewBox="-14 -16 28 32" fill="none">
      <Defs>
        <LinearGradient id={`qr-gold-${idSuffix}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFF1AE" />
          <Stop offset="0.42" stopColor="#F3C266" />
          <Stop offset="1" stopColor="#B67529" />
        </LinearGradient>
        <LinearGradient id={`qr-gold-edge-${idSuffix}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#D29B43" />
          <Stop offset="1" stopColor="#90521E" />
        </LinearGradient>
      </Defs>
      <G transform={`rotate(${rotateDeg}) scale(${scale})`}>
        <Ellipse cx={2.6} cy={2} rx={10.5} ry={12.5} fill={`url(#qr-gold-edge-${idSuffix})`} />
        <Ellipse rx={10.5} ry={12.5} fill={`url(#qr-gold-${idSuffix})`} stroke="#FFEAA4" strokeWidth={0.9} />
        <Ellipse rx={8} ry={9.7} stroke="#B5792D" strokeOpacity={0.7} strokeWidth={0.8} />
        <Path
          d="M-3.2 -5.4 H4 M-3.2 -2.7 H4 M-0.5 -5.4 C3.4 -4.6 3.5 0.9 -2.8 0.9 L3.1 6"
          stroke="#87531D"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M-7.5 -5.7 C-6.2 -8.4 -4.8 -9.7 -2.6 -10.1"
          stroke="#FFF7CE"
          strokeWidth={1}
          strokeLinecap="round"
        />
      </G>
    </Svg>
  );
}

function PosKeycap({ x, y }: { x: number; y: number }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Rect y={1.6} width={16} height={10} rx={2.5} fill="#AD9B83" />
      <Rect width={16} height={10} rx={2.5} fill="url(#pos-key)" stroke="#FDF5E8" strokeWidth={0.55} />
    </G>
  );
}

export function PaymentHeroAnimation({ theme }: PaymentHeroAnimationProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 10400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);

  // 10.4s continuous scene switching (.stage-qr / .stage-pos)
  const stageQrOpacity = progress.interpolate({
    inputRange: [0, 0.025, 0.468, 0.495, 1],
    outputRange: [0, 1, 1, 0, 0],
  });
  const stagePosOpacity = progress.interpolate({
    inputRange: [0, 0.5, 0.525, 0.968, 0.995, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });

  // Phone approach (.phone-approach)
  const phoneX = progress.interpolate({
    inputRange: [0, 0.04, 0.13, 0.215, 0.255, 0.39, 0.455, 0.5, 1],
    outputRange: [-4, -4, 5, 5, 4, 4, -4, -4, -4],
  });
  const phoneY = progress.interpolate({
    inputRange: [0, 0.04, 0.13, 0.215, 0.255, 0.39, 0.455, 0.5, 1],
    outputRange: [2, 2, -1.5, -1.5, -2, -2, 2, 2, 2],
  });

  // Card approach (.card-approach)
  const cardX = progress.interpolate({
    inputRange: [0, 0.5, 0.545, 0.635, 0.66, 0.715, 0.795, 0.895, 0.965, 1],
    outputRange: [-13, -13, -13, 3, 1, 1, -8, -8, -13, -13],
  });
  const cardY = progress.interpolate({
    inputRange: [0, 0.5, 0.545, 0.635, 0.66, 0.715, 0.795, 0.895, 0.965, 1],
    outputRange: [5, 5, 5, -1, 0, 0, 4, 4, 5, 5],
  });

  // QR scan beam & line (.scan-beam, .stand-scan, .phone-scan)
  const scanBeamOpacity = progress.interpolate({
    inputRange: [0, 0.05, 0.095, 0.2, 0.23, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const scanLineY = progress.interpolate({
    inputRange: [0, 0.055, 0.08, 0.135, 0.19, 0.215, 0.235, 1],
    outputRange: [-12, -12, -12, 11, -12, 4, 10, 10],
  });
  const scanLineOpacity = progress.interpolate({
    inputRange: [0, 0.055, 0.08, 0.215, 0.235, 1],
    outputRange: [0, 0, 1, 0.9, 0, 0],
  });

  // NFC waves (.tap-waves)
  const tapWavesOpacity = progress.interpolate({
    inputRange: [0, 0.58, 0.61, 0.635, 0.66, 0.685, 0.71, 0.735, 1],
    outputRange: [0, 0, 1, 0.36, 1, 0.36, 1, 0, 0],
  });
  const tapWavesX = progress.interpolate({
    inputRange: [0, 0.58, 0.61, 0.635, 0.66, 0.685, 0.71, 0.735, 1],
    outputRange: [-4, -4, 0, 2, 0, 2, 0, -4, -4],
  });

  // Payment status (.pay-wait / .pay-success)
  const payWait1Opacity = progress.interpolate({
    inputRange: [0, 0.21, 0.24, 0.41, 0.45, 1],
    outputRange: [1, 1, 0, 0, 1, 1],
  });
  const paySuccess1Opacity = progress.interpolate({
    inputRange: [0, 0.21, 0.24, 0.41, 0.445, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const payWait2Opacity = progress.interpolate({
    inputRange: [0, 0.71, 0.74, 0.91, 0.95, 1],
    outputRange: [1, 1, 0, 0, 1, 1],
  });
  const paySuccess2Opacity = progress.interpolate({
    inputRange: [0, 0.71, 0.74, 0.91, 0.945, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });

  // Floating coins — Scene 1 (.coin-a, .coin-b, .coin-c)
  const coinAOpacity = progress.interpolate({
    inputRange: [0, 0.24, 0.27, 0.375, 0.44, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const coinAX = progress.interpolate({
    inputRange: [0, 0.24, 0.27, 0.375, 0.44, 1],
    outputRange: [0, 0, 10, 34, 42, 42],
  });
  const coinAY = progress.interpolate({
    inputRange: [0, 0.24, 0.27, 0.375, 0.44, 1],
    outputRange: [0, 0, -20, -97, -116, -116],
  });

  const coinBOpacity = progress.interpolate({
    inputRange: [0, 0.26, 0.29, 0.395, 0.455, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const coinBX = progress.interpolate({
    inputRange: [0, 0.26, 0.29, 0.395, 0.455, 1],
    outputRange: [0, 0, -16, -32, -38, -38],
  });
  const coinBY = progress.interpolate({
    inputRange: [0, 0.26, 0.29, 0.395, 0.455, 1],
    outputRange: [0, 0, -20, -91, -106, -106],
  });

  const coinCOpacity = progress.interpolate({
    inputRange: [0, 0.29, 0.32, 0.415, 0.465, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const coinCX = progress.interpolate({
    inputRange: [0, 0.29, 0.32, 0.415, 0.465, 1],
    outputRange: [0, 0, 13, 45, 52, 52],
  });
  const coinCY = progress.interpolate({
    inputRange: [0, 0.29, 0.32, 0.415, 0.465, 1],
    outputRange: [0, 0, -24, -66, -77, -77],
  });

  // Floating coins — Scene 2 (.coin-d, .coin-e, .coin-f)
  const coinDOpacity = progress.interpolate({
    inputRange: [0, 0.74, 0.77, 0.875, 0.94, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const coinDX = progress.interpolate({
    inputRange: [0, 0.74, 0.77, 0.875, 0.94, 1],
    outputRange: [0, 0, 26, 56, 62, 62],
  });
  const coinDY = progress.interpolate({
    inputRange: [0, 0.74, 0.77, 0.875, 0.94, 1],
    outputRange: [0, 0, -16, -47, -61, -61],
  });

  const coinEOpacity = progress.interpolate({
    inputRange: [0, 0.76, 0.79, 0.895, 0.955, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const coinEX = progress.interpolate({
    inputRange: [0, 0.76, 0.79, 0.895, 0.955, 1],
    outputRange: [0, 0, -18, -49, -56, -56],
  });
  const coinEY = progress.interpolate({
    inputRange: [0, 0.76, 0.79, 0.895, 0.955, 1],
    outputRange: [0, 0, -17, -46, -62, -62],
  });

  const coinFOpacity = progress.interpolate({
    inputRange: [0, 0.79, 0.82, 0.915, 0.965, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const coinFX = progress.interpolate({
    inputRange: [0, 0.79, 0.82, 0.915, 0.965, 1],
    outputRange: [0, 0, 25, 68, 75, 75],
  });
  const coinFY = progress.interpolate({
    inputRange: [0, 0.79, 0.82, 0.915, 0.965, 1],
    outputRange: [0, 0, -7, -21, -34, -34],
  });

  // Sparkles (.coin-spark)
  const spark1Opacity = progress.interpolate({
    inputRange: [0, 0.285, 0.345, 0.4, 0.46, 1],
    outputRange: [0, 0, 0.9, 0.9, 0, 0],
  });
  const spark2Opacity = progress.interpolate({
    inputRange: [0, 0.785, 0.845, 0.9, 0.96, 1],
    outputRange: [0, 0, 0.9, 0.9, 0, 0],
  });

  return (
    <View style={[styles.hero, { backgroundColor: theme.mainComp }]}>
      {/* Subtle Isometric Grid Background */}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 290" preserveAspectRatio="none">
        <Path
          d="M0 65 L375 15 M0 140 L375 90 M0 215 L375 165"
          stroke={theme.mainCompText}
          strokeOpacity={0.09}
          strokeWidth={1}
          strokeDasharray="6 8"
        />
        <Path
          d="M75 0 L20 290 M195 0 L140 290 M315 0 L260 290"
          stroke={theme.mainCompText}
          strokeOpacity={0.09}
          strokeWidth={1}
          strokeDasharray="6 8"
        />
      </Svg>

      {/* Exact 260x220 Hero Stage from assets/hero-payment.svg.svg */}
      <View style={styles.stage}>
        {/* SCENE 1: Hand + Ultra-Slim Phone + QR Standee */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: stageQrOpacity }]}>
          {/* QR Standee Base */}
          <Svg style={StyleSheet.absoluteFill} width={260} height={220} viewBox="0 0 260 220" fill="none">
            <Defs>
              <LinearGradient id="qr-stand" x1="0" y1="0" x2="0.8" y2="1">
                <Stop offset="0" stopColor="#FFFDF8" />
                <Stop offset="0.52" stopColor="#F5EDDF" />
                <Stop offset="1" stopColor="#D4C1A8" />
              </LinearGradient>
              <LinearGradient id="qr-stand-edge" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#D6C2AA" />
                <Stop offset="1" stopColor="#8D715A" />
              </LinearGradient>
              <LinearGradient id="qr-base" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFF9EE" />
                <Stop offset="1" stopColor="#C9B293" />
              </LinearGradient>
              <LinearGradient id="qr-brand" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#966443" />
                <Stop offset="1" stopColor="#553721" />
              </LinearGradient>
            </Defs>
            <G transform="translate(0 10)">
              <Ellipse cx={135} cy={174} rx={103} ry={10} fill="#21170F" opacity={0.18} />
              <Ellipse cx={184} cy={171} rx={39} ry={5} fill="#21170F" opacity={0.16} />
              <Path d="M147 153 L196 150 L218 162 Q220 164 217 167 L163 178 L139 166 Q136 164 139 161 Z" fill="#8B7058" />
              <Path d="M147 150 L196 147 L218 159 Q220 161 217 164 L163 175 L139 163 Q136 161 139 158 Z" fill="url(#qr-base)" stroke="#F8EBD8" strokeWidth={0.9} strokeLinejoin="round" />
              <Path d="M196 51 L205 58 L204 153 Q203 157 198 159 L191 161 L191 54 Z" fill="url(#qr-stand-edge)" />
              <Path d="M151 48 Q145 48 145 55 L147 153 Q147 159 153 160 L191 161 Q198 161 198 154 L198 57 Q198 51 191 50 Z" fill="url(#qr-stand)" stroke="#FFF7E9" strokeWidth={1.25} strokeLinejoin="round" />
              <Path d="M148 55 V151 Q148 156 152 157" stroke="#FFFDF8" strokeOpacity={0.7} strokeWidth={0.75} strokeLinecap="round" />
              <Rect x={152} y={59} width={39} height={11} rx={4.5} fill="url(#qr-brand)" />
              <SvgText x={171.5} y={66.6} fill="#FFF6E6" fontSize={6.4} fontWeight="700" textAnchor="middle" letterSpacing={0.55}>
                UPI PAY
              </SvgText>
              <Rect x={152} y={76} width={40} height={41} rx={5} fill="#FFFDF9" stroke="#D4C3AD" strokeWidth={0.9} />
              <G transform="translate(156 80)">
                <QrFinder />
                <QrFinder x={21} />
                <QrFinder y={21} />
                <Path
                  fill="#62452F"
                  d="M13 0h3v6h-3zM17 4h3v6h-3zM12 9h5v3h-5zM0 13h6v3H0zM8 12h3v7H8zM3 17h5v3H3zM13 14h4v4h-4zM19 12h4v3h-4zM25 13h7v3h-7zM22 17h3v8h-3zM27 18h5v4h-5zM13 21h5v4h-5zM12 27h4v5h-4zM19 25h3v7h-3zM26 25h6v3h-6zM25 29h3v3h-3zM30 30h2v2h-2z"
                />
              </G>
              <Path d="M162 148 h19" stroke="#AD9575" strokeWidth={1.7} strokeLinecap="round" opacity={0.5} />
            </G>
          </Svg>

          {/* Stand Scan Line */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: scanLineOpacity, transform: [{ translateY: scanLineY }] }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(0 10)">
                <Rect x={156} y={93} width={32} height={1.5} rx={0.75} fill="#33B68B" opacity={0.7} />
                <Rect x={156} y={93} width={32} height={1} rx={0.5} fill="#36BD90" />
              </G>
            </Svg>
          </Animated.View>

          {/* Stand Pay Wait / Success */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: payWait1Opacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(0 10)">
                <Circle cx={171.5} cy={134} r={7.5} fill="#DCCEB8" />
                <Circle cx={171.5} cy={134} r={2} fill="#927355" />
              </G>
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: paySuccess1Opacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(0 10)">
                <Circle cx={171.5} cy={134} r={10} fill="#D5E8D2" />
                <Circle cx={171.5} cy={134} r={7.5} fill="#4B9B73" />
                <Path d="M167.5 134 l2.7 2.7 5 -5.6" stroke="#FFFDF4" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
              </G>
            </Svg>
          </Animated.View>

          {/* Scan Beam */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: scanBeamOpacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <Defs>
                <LinearGradient id="qr-beam" x1="0" y1="0.5" x2="1" y2="0.5">
                  <Stop offset="0" stopColor="#47CBA2" stopOpacity={0} />
                  <Stop offset="0.52" stopColor="#47CBA2" stopOpacity={0.12} />
                  <Stop offset="1" stopColor="#53E8AF" stopOpacity={0.36} />
                </LinearGradient>
              </Defs>
              <G transform="translate(0 10)">
                <Path d="M96 77 L152 78 V115 L96 118 Z" fill="url(#qr-beam)" />
                <Path d="M100 78 L151 78 M102 116 L152 115" stroke="#68DDB1" strokeOpacity={0.3} strokeWidth={0.8} />
              </G>
            </Svg>
          </Animated.View>

          {/* Anatomical Hand + Ultra-Slim Phone (.phone-approach) */}
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: phoneX }, { translateY: phoneY }] }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <Defs>
                <LinearGradient id="qr-phone-edge" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#A27C60" />
                  <Stop offset="0.18" stopColor="#6E4934" />
                  <Stop offset="0.58" stopColor="#392B23" />
                  <Stop offset="1" stopColor="#1B1715" />
                </LinearGradient>
                <LinearGradient id="qr-phone-frame" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#4F3A2F" />
                  <Stop offset="0.5" stopColor="#201B18" />
                  <Stop offset="1" stopColor="#100E0D" />
                </LinearGradient>
                <LinearGradient id="qr-screen" x1="0" y1="0" x2="0.8" y2="1">
                  <Stop offset="0" stopColor="#FFFCF6" />
                  <Stop offset="0.55" stopColor="#F6EFE5" />
                  <Stop offset="1" stopColor="#E1D4C3" />
                </LinearGradient>
                <LinearGradient id="qr-brand-p" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#966443" />
                  <Stop offset="1" stopColor="#553721" />
                </LinearGradient>
                <LinearGradient id="qr-hand-light" x1="0" y1="0" x2="0.9" y2="1">
                  <Stop offset="0" stopColor="#FADAB5" />
                  <Stop offset="0.35" stopColor="#F1C69D" />
                  <Stop offset="0.7" stopColor="#DD9F73" />
                  <Stop offset="1" stopColor="#B87B53" />
                </LinearGradient>
                <LinearGradient id="qr-hand-back" x1="0.15" y1="0" x2="0.85" y2="1">
                  <Stop offset="0" stopColor="#EFC198" />
                  <Stop offset="0.54" stopColor="#D8A17A" />
                  <Stop offset="1" stopColor="#AE6F4A" />
                </LinearGradient>
                <LinearGradient id="qr-thumb" x1="0" y1="0" x2="1" y2="0.85">
                  <Stop offset="0" stopColor="#F6D1A7" />
                  <Stop offset="0.42" stopColor="#EFC29C" />
                  <Stop offset="0.77" stopColor="#DFA77D" />
                  <Stop offset="1" stopColor="#D4956B" />
                </LinearGradient>
                <LinearGradient id="qr-cuff" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#B99572" />
                  <Stop offset="0.48" stopColor="#78563D" />
                  <Stop offset="1" stopColor="#513626" />
                </LinearGradient>
                <LinearGradient id="qr-nail" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#FFE1C5" />
                  <Stop offset="1" stopColor="#E7B28B" />
                </LinearGradient>
                <ClipPath id="qr-screen-clip">
                  <Rect x={0} y={0} width={49} height={96} rx={8} />
                </ClipPath>
              </Defs>

              <G transform="translate(0 10)">
                <Path d="M24 188 Q26 181 30 170 L40 149 Q41 144 42 138 Q43 128 50 123 L67 122 Q72 122 78 128 L91 146 Q93 152 86 162 Q78 174 71 185 L67 195 Z" fill="url(#qr-hand-light)" stroke="#AD7752" strokeWidth={0.9} strokeLinejoin="round" />
                <Path d="M34 169 Q47 166 53 155 Q59 144 63 139 L78 144 Q80 156 72 168 L64 184 Q50 185 35 177 Z" fill="#C6875D" opacity={0.27} />
                <Path d="M30 173 Q40 177 53 181 L75 183 L69 197 Q45 196 19 187 Z" fill="url(#qr-cuff)" stroke="#C5A481" strokeWidth={0.85} strokeLinejoin="round" />
                <Path d="M25 184 Q47 192 70 191" stroke="#C6A381" strokeWidth={0.75} strokeOpacity={0.65} strokeLinecap="round" />
                <Path d="M33 176 L28 187 M38 178 L33 189" stroke="#523A2B" opacity={0.36} strokeWidth={0.9} strokeLinecap="round" />

                <Path d="M53 130 Q55 113 65 105 Q74 99 86 102 L99 113 Q106 123 102 136 Q99 148 89 157 L75 169 Q67 171 58 165 L46 156 Z" fill="url(#qr-hand-back)" stroke="#BA835F" strokeWidth={0.8} />
                <Path d="M94 81 Q99 76 106 78 L112 80 Q118 82 117 87 Q116 92 110 91 L100 87 Z" fill="url(#qr-hand-back)" stroke="#A97551" strokeWidth={0.78} />
                <Path d="M98 93 Q103 88 110 90 L117 93 Q122 96 120 101 Q118 105 112 103 L103 99 Z" fill="url(#qr-hand-back)" stroke="#A97551" strokeWidth={0.78} />
                <Path d="M103 105 Q108 100 115 103 L120 106 Q124 111 121 115 Q119 118 114 116 L108 113 Z" fill="url(#qr-hand-back)" stroke="#A97551" strokeWidth={0.78} />
                <Path d="M105 118 Q110 114 116 117 L120 121 Q123 125 120 129 Q117 132 112 128 L108 125 Z" fill="url(#qr-hand-back)" stroke="#A97551" strokeWidth={0.78} />
                <Path d="M109 81 l4 2 m0 11 l4 3 m-1 9 l3 3 m-3 12 l2 2" stroke="#F3CDAA" strokeWidth={1} strokeLinecap="round" opacity={0.75} />

                {/* Ultra-slim phone */}
                <G transform="translate(46 43) rotate(-12 30 60)">
                  <Rect x={1.25} y={1.15} width={61} height={118} rx={12.5} fill="url(#qr-phone-edge)" stroke="#A78366" strokeWidth={0.4} />
                  <Path d="M61.6 24 v19 M61.6 47 v8" stroke="#C7A68A" strokeWidth={0.65} strokeLinecap="round" />
                  <Rect width={61} height={118} rx={12.5} fill="url(#qr-phone-frame)" stroke="#BAA58F" strokeWidth={0.6} />
                  <G transform="translate(2.45 3.6) scale(1.145 1.155)" clipPath="url(#qr-screen-clip)">
                    <Rect width={49} height={96} rx={8} fill="url(#qr-screen)" />
                    <Rect x={0} y={0} width={49} height={17} fill="#FFFDF8" />
                    <Path d="M5 10 l2.7 -2.6 M5 10 l2.7 2.6" stroke="#78583F" strokeWidth={1.2} strokeLinecap="round" />
                    <SvgText x={25} y={12} fill="#6F5139" fontSize={6} fontWeight="700" textAnchor="middle">
                      Scan to pay
                    </SvgText>
                    <Rect x={5} y={23} width={39} height={47} rx={6} fill="#A18F78" opacity={0.13} />
                    <Rect x={10} y={31} width={29} height={29} rx={5} fill="#F8F5ED" opacity={0.93} />
                    <G transform="translate(13 34) scale(0.73)" opacity={0.65}>
                      <QrFinder />
                      <QrFinder x={20} />
                      <QrFinder y={20} />
                      <Path
                        fill="#62452F"
                        d="M14 0h3v8h-3zM14 12h7v6h-7zM0 14h8v3H0zM23 13h8v4h-8zM14 22h5v9h-5zM22 22h9v4h-9zM26 28h5v3h-5z"
                      />
                    </G>
                    <Path d="M8 36 v-7 h7 m19 0 h7 v7 M8 57 v7 h7 m19 0 h7 v-7" stroke="#6E513D" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
                    <Rect x={8} y={77} width={33} height={13} rx={5} fill="url(#qr-brand-p)" />
                    <Path d="M19 83.5 h10" stroke="#FFF4E1" strokeWidth={1.4} strokeLinecap="round" />
                    <Path d="M-10 28 L34 -15 H51 V4 L-10 59 Z" fill="#FFFFFF" opacity={0.16} />
                  </G>
                  <Circle cx={30.5} cy={6.9} r={1.5} fill="#201B17" />
                  <Circle cx={30.5} cy={6.9} r={0.55} fill="#425153" />
                  <Rect x={23} y={112.6} width={15} height={1.1} rx={0.55} fill="#66574A" opacity={0.58} />
                </G>

                {/* Compact bent thumb */}
                <Path d="M39.5 155 C40.8 146.2 43.2 140.1 47.7 134.8 C50.9 131.1 53.4 128.3 56.7 128 C60.2 127.6 62.6 130.2 62.2 133.6 C61.9 137.4 59 139.4 55.4 141.2 C52.6 142.9 50.9 146.3 49.7 150.8 C48.2 156.5 43.2 159.8 39.5 155 Z" fill="url(#qr-thumb)" />
                <Path d="M47.7 134.8 C50.9 131.1 53.4 128.3 56.7 128 C60.2 127.6 62.6 130.2 62.2 133.6 C61.9 137.4 59 139.4 55.4 141.2 C53.7 142.2 52.6 143.5 51.7 145.4" stroke="#B9825D" strokeWidth={0.7} strokeLinecap="round" strokeLinejoin="round" />
                <Path d="M54.7 130.5 C56.3 129.1 58.4 129.5 59.5 131 C60.4 132.6 59.9 134.2 58.5 135.5 L56.5 136.8 C55.1 137.7 53.3 136.8 52.9 135 C52.6 133.6 53.5 131.9 54.7 130.5 Z" fill="url(#qr-nail)" stroke="#DCA783" strokeWidth={0.32} />
                <Path d="M55.3 131.2 Q56.8 130.3 58 131.4" stroke="#FFE5CC" strokeWidth={0.65} strokeLinecap="round" opacity={0.7} />
                <Path d="M45.3 145.5 Q46.9 146.1 48.4 145.8" stroke="#BD8863" strokeWidth={0.5} strokeLinecap="round" opacity={0.48} />
              </G>
            </Svg>
          </Animated.View>

          {/* Scene 1 Coins (.coin-a, .coin-b, .coin-c) */}
          <Animated.View pointerEvents="none" style={[styles.coinSpot, { left: 157, top: 127, opacity: coinAOpacity, transform: [{ translateX: coinAX }, { translateY: coinAY }] }]}>
            <GoldCoinSvg rotateDeg={-15} scale={1.05} idSuffix="a" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.coinSpot, { left: 157, top: 127, opacity: coinBOpacity, transform: [{ translateX: coinBX }, { translateY: coinBY }] }]}>
            <GoldCoinSvg rotateDeg={24} scale={0.83} idSuffix="b" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.coinSpot, { left: 157, top: 127, opacity: coinCOpacity, transform: [{ translateX: coinCX }, { translateY: coinCY }] }]}>
            <GoldCoinSvg rotateDeg={-25} scale={0.65} idSuffix="c" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: spark1Opacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(171 143)">
                <Path d="M-27 -95 v11 m-5.5 -5.5 h11 M49 -76 v8 m-4 -4 h8" stroke="#F0CF90" strokeWidth={1.45} strokeLinecap="round" />
                <Circle cx={17} cy={-99} r={1.4} fill="#E8C47F" />
              </G>
            </Svg>
          </Animated.View>
        </Animated.View>

        {/* SCENE 2: Sculpted POS Terminal + Slim Gold Card */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: stagePosOpacity }]}>
          <Svg style={StyleSheet.absoluteFill} width={260} height={220} viewBox="0 0 260 220" fill="none">
            <Defs>
              <LinearGradient id="pos-body" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFFCF6" />
                <Stop offset="0.48" stopColor="#F0E6D7" />
                <Stop offset="1" stopColor="#CDB99E" />
              </LinearGradient>
              <LinearGradient id="pos-side" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#C3AB91" />
                <Stop offset="0.55" stopColor="#9E8067" />
                <Stop offset="1" stopColor="#72543F" />
              </LinearGradient>
              <LinearGradient id="pos-dark" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#493A2D" />
                <Stop offset="0.55" stopColor="#302922" />
                <Stop offset="1" stopColor="#151814" />
              </LinearGradient>
              <LinearGradient id="pos-display" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#3D4A3D" />
                <Stop offset="0.65" stopColor="#202923" />
                <Stop offset="1" stopColor="#182019" />
              </LinearGradient>
              <LinearGradient id="pos-key" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#F5ECDD" />
                <Stop offset="1" stopColor="#D6C6B0" />
              </LinearGradient>
              <LinearGradient id="pos-paper" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFFDF7" />
                <Stop offset="1" stopColor="#E3D6C1" />
              </LinearGradient>
            </Defs>
            <G transform="translate(0 10)">
              <Ellipse cx={146} cy={178} rx={96} ry={10} fill="#24170F" opacity={0.18} />
              <Ellipse cx={168} cy={177} rx={39} ry={4.5} fill="#21160F" opacity={0.18} />

              <Path d="M141 23 Q144 19 149 20 L179 21 Q183 21 183 26 L178 48 L143 48 Q138 40 141 23 Z" fill="#AC987F" />
              <Path d="M140 20 Q142 17 147 18 L176 19 Q181 19 181 24 Q176 37 178 49 L144 47 Q138 37 140 20 Z" fill="url(#pos-paper)" stroke="#FEF6E9" strokeWidth={0.8} />
              <Path d="M147 26 h22 m-24 5 h19 m-19 5 h22 m-20 5 h13" stroke="#C5B39A" strokeWidth={0.9} strokeLinecap="round" />

              <Path d="M181 45 Q193 47 199 56 L207 151 Q207 161 197 169 L181 181 L170 163 L177 48 Z" fill="url(#pos-side)" stroke="#D4BBA2" strokeWidth={0.8} strokeLinejoin="round" />
              <Path d="M198 61 l7 88 q1 9 -6 15" stroke="#7A604C" strokeOpacity={0.75} strokeWidth={1.2} strokeLinecap="round" />
              <Path d="M132 43 L182 44 Q191 44 192 54 L196 161 Q197 172 187 176 L141 181 Q130 182 125 172 L116 63 Q114 45 132 43 Z" fill="url(#pos-body)" stroke="#FFF7EA" strokeWidth={1.3} strokeLinejoin="round" />
              <Path d="M120 62 l10 108 q2 6 9 7" stroke="#FFFDF5" strokeOpacity={0.73} strokeWidth={0.9} strokeLinecap="round" />
              <Path d="M137 48 l40 1 q4 0 4 3 H134 q-1 -3 3 -4 Z" fill="#74634F" />
              <Path d="M140 49 h38" stroke="#3D3227" strokeWidth={1} strokeLinecap="round" />

              <G transform="translate(126 57) skewX(3)">
                <Rect width={56} height={49} rx={7} fill="url(#pos-dark)" stroke="#9B856B" strokeWidth={0.8} />
                <Rect x={3} y={3} width={50} height={43} rx={5.5} fill="url(#pos-display)" />
                <Path d="M4 8 q0 -4 5 -4 h37 L9 46 H4 Z" fill="#F9F5DC" opacity={0.055} />
              </G>

              <G transform="translate(132 113) skewX(3)">
                <Rect x={-3} y={-3} width={60} height={53} rx={6} fill="#BEAA90" opacity={0.18} />
                <PosKeycap x={0} y={0} />
                <PosKeycap x={19} y={0} />
                <PosKeycap x={38} y={0} />
                <PosKeycap x={0} y={13} />
                <PosKeycap x={19} y={13} />
                <PosKeycap x={38} y={13} />
                <PosKeycap x={0} y={26} />
                <PosKeycap x={19} y={26} />
                <PosKeycap x={38} y={26} />
                <SvgText x={8} y={7} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">1</SvgText>
                <SvgText x={27} y={7} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">2</SvgText>
                <SvgText x={46} y={7} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">3</SvgText>
                <SvgText x={8} y={20} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">4</SvgText>
                <SvgText x={27} y={20} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">5</SvgText>
                <SvgText x={46} y={20} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">6</SvgText>
                <SvgText x={8} y={33} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">7</SvgText>
                <SvgText x={27} y={33} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">8</SvgText>
                <SvgText x={46} y={33} fill="#78634E" fontSize={5.7} fontWeight="700" textAnchor="middle">9</SvgText>
                <Rect x={0} y={40} width={16} height={9} rx={2.5} fill="#A6564B" stroke="#DC9D8D" strokeWidth={0.45} />
                <Rect x={19} y={40} width={16} height={9} rx={2.5} fill="#CA9A4E" stroke="#F0CE8D" strokeWidth={0.45} />
                <Rect x={38} y={40} width={16} height={9} rx={2.5} fill="#518B6C" stroke="#91C4A1" strokeWidth={0.45} />
                <Path d="M6 43 l4 4 m0 -4 l-4 4 M24 45 h6 M43 45 l2 2 l4 -4" stroke="#FFF5E8" strokeWidth={1.05} strokeLinecap="round" strokeLinejoin="round" />
              </G>
              <Path d="M151 170 l21 -1" stroke="#987D60" strokeWidth={1.8} strokeLinecap="round" />
              <Path d="M152 172 l21 -1" stroke="#FCF1DF" strokeWidth={0.7} strokeLinecap="round" />
            </G>
          </Svg>

          {/* POS Screen Wait / Success */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: payWait2Opacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(0 10)">
                <G transform="translate(126 57) skewX(3)">
                  <Circle cx={28} cy={19} r={10.4} fill="#72C7A0" fillOpacity={0.12} />
                  <G transform="translate(24 14.5) scale(0.58)">
                    <Path d="M0 4.5 Q4 8 0 11.5 M4.1 2 Q10.2 8 4.1 14 M8.4 -0.3 Q16.6 8 8.4 16.3" stroke="#9DE9C5" strokeLinecap="round" strokeWidth={1.65} />
                  </G>
                  <SvgText x={28} y={35.3} fontSize={7.2} fontWeight="700" letterSpacing={0.2} fill="#E0F4DC" textAnchor="middle">
                    TAP TO PAY
                  </SvgText>
                  <Circle cx={28} cy={41} r={1.15} fill="#7ED6B1" />
                </G>
              </G>
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: paySuccess2Opacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(0 10)">
                <G transform="translate(126 57) skewX(3)">
                  <Circle cx={28} cy={18.5} r={11.3} fill="#4FAD7B" fillOpacity={0.25} />
                  <Circle cx={28} cy={18.5} r={8.5} fill="#589E70" />
                  <Path d="M24 18.5 l2.7 2.7 5.5 -6.2" stroke="#FFFDF4" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  <SvgText x={28} y={35.3} fontSize={7.5} fontWeight="700" letterSpacing={0.25} fill="#E1F8DE" textAnchor="middle">
                    PAID
                  </SvgText>
                  <Circle cx={28} cy={41} r={1.2} fill="#91E4B6" />
                </G>
              </G>
            </Svg>
          </Animated.View>

          {/* NFC Tap Waves (.tap-waves) */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: tapWavesOpacity, transform: [{ translateX: tapWavesX }] }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <Defs>
                <LinearGradient id="pos-signal" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#9AE9C8" />
                  <Stop offset="1" stopColor="#4CBC91" />
                </LinearGradient>
              </Defs>
              <G transform="translate(0 10)">
                <G transform="translate(118 79) rotate(-4)" stroke="url(#pos-signal)" strokeLinecap="round" strokeWidth={2.15}>
                  <Path d="M0 0 q7 7 0 14" opacity={0.95} />
                  <Path d="M5 -4 q10 11 0 22" opacity={0.72} />
                  <Path d="M10 -8 q14 15 0 30" opacity={0.45} />
                </G>
              </G>
            </Svg>
          </Animated.View>

          {/* Slim Contactless Card (.card-approach) */}
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: cardX }, { translateY: cardY }] }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <Defs>
                <LinearGradient id="pos-gold" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#93704B" />
                  <Stop offset="0.17" stopColor="#E3B97B" />
                  <Stop offset="0.37" stopColor="#F6D49C" />
                  <Stop offset="0.66" stopColor="#BD874B" />
                  <Stop offset="1" stopColor="#8A5730" />
                </LinearGradient>
                <LinearGradient id="pos-card-edge" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#AD7E4D" />
                  <Stop offset="1" stopColor="#654328" />
                </LinearGradient>
                <LinearGradient id="pos-chip" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#FFF2BD" />
                  <Stop offset="1" stopColor="#B88742" />
                </LinearGradient>
                <ClipPath id="pos-card-clip">
                  <Rect width={104} height={65.5} rx={6.5} />
                </ClipPath>
              </Defs>
              <G transform="translate(0 10)">
                <G transform="translate(25 63) rotate(-14 52 33)">
                  <Rect x={1.2} y={2.1} width={104} height={65.5} rx={6.5} fill="#352315" opacity={0.14} />
                  <Rect x={0.45} y={0.72} width={104} height={65.5} rx={6.5} fill="url(#pos-card-edge)" stroke="#B2804D" strokeWidth={0.3} />
                  <Rect width={104} height={65.5} rx={6.5} fill="url(#pos-gold)" stroke="#F6D59C" strokeWidth={0.55} />
                  <G clipPath="url(#pos-card-clip)">
                    <Path d="M-15 50 L61 -24 L102 -14 L-2 91 Z" fill="#FFF2D0" opacity={0.12} />
                    <Path d="M55 82 Q72 36 114 26 M67 81 Q84 42 119 37 M77 82 Q96 48 121 48" stroke="#FFE5B6" strokeWidth={0.7} opacity={0.42} />
                    <Path d="M7 2.6 h89" stroke="#FFF0C7" strokeOpacity={0.55} strokeWidth={0.45} strokeLinecap="round" />
                  </G>
                  <Rect x={11} y={19} width={17} height={13.3} rx={3} fill="url(#pos-chip)" stroke="#A67537" strokeWidth={0.75} />
                  <Path d="M11.5 23.2 h5.3 l3 2.4 -3 2.4 h-5.3 m16 -4.8 h-5.3 l-2.4 2.4 l2.4 2.4 h5.3 M19.8 19.5 v5.6 m0 1 v5.4" stroke="#A97839" strokeWidth={0.65} strokeLinecap="round" strokeLinejoin="round" />
                  <G transform="translate(76 18) scale(0.9)">
                    <Path d="M0 4.5 Q4 8 0 11.5 M4.1 2 Q10.2 8 4.1 14 M8.4 -0.3 Q16.6 8 8.4 16.3" stroke="#FFF5D7" strokeLinecap="round" strokeWidth={1.65} />
                  </G>
                  <SvgText x={11} y={45} fill="#FFF6E0" fontSize={8} fontWeight="700" letterSpacing={0.75}>
                    •••• 4821
                  </SvgText>
                  <Path d="M11 54 h25" stroke="#FFF3D9" strokeOpacity={0.7} strokeWidth={1.5} strokeLinecap="round" />
                  <Circle cx={85} cy={50} r={7.1} fill="#F8D08F" fillOpacity={0.84} />
                  <Circle cx={93} cy={50} r={7.1} fill="#865736" fillOpacity={0.7} stroke="#EAC18B" strokeWidth={0.45} />
                </G>
              </G>
            </Svg>
          </Animated.View>

          {/* Scene 2 Coins (.coin-d, .coin-e, .coin-f) */}
          <Animated.View pointerEvents="none" style={[styles.coinSpot, { left: 148, top: 74, opacity: coinDOpacity, transform: [{ translateX: coinDX }, { translateY: coinDY }] }]}>
            <GoldCoinSvg rotateDeg={-15} scale={1.05} idSuffix="d" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.coinSpot, { left: 148, top: 74, opacity: coinEOpacity, transform: [{ translateX: coinEX }, { translateY: coinEY }] }]}>
            <GoldCoinSvg rotateDeg={24} scale={0.83} idSuffix="e" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.coinSpot, { left: 148, top: 74, opacity: coinFOpacity, transform: [{ translateX: coinFX }, { translateY: coinFY }] }]}>
            <GoldCoinSvg rotateDeg={-25} scale={0.65} idSuffix="f" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: spark2Opacity }]}>
            <Svg width={260} height={220} viewBox="0 0 260 220" fill="none">
              <G transform="translate(162 90)">
                <Path d="M-31 -49 v11 m-5.5 -5.5 h11 M49 -53 v8 m-4 -4 h8" stroke="#F0CF90" strokeWidth={1.45} strokeLinecap="round" />
                <Circle cx={17} cy={-67} r={1.4} fill="#E8C47F" />
              </G>
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>

      <Text style={[styles.caption, { color: theme.mainCompText }]}>
        AUTO TRACK EVERYTHING
      </Text>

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
    height: 294,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  stage: {
    width: 260,
    height: 220,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinSpot: {
    position: 'absolute',
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    fontSize: 10.5,
    fontFamily: FONTS.extraBold,
    letterSpacing: 2.2,
    opacity: 0.9,
    marginTop: -8,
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
