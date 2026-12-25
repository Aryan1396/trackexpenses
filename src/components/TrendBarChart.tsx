import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { MULTI_COLORS, ThemePalette } from '../theme/colors';
import { formatShortCurrency } from '../utils/format';

export interface BarDatum {
  label: string;
  value: number;
}

interface TrendBarChartProps {
  data: BarDatum[];
  theme: ThemePalette;
  currency: string;
}

export function TrendBarChart({ data, theme, currency }: TrendBarChartProps) {
  const rawMax = Math.max(...data.map((d) => d.value), 0);
  const maxVal = rawMax > 0 ? rawMax : 1000;
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 380,
      useNativeDriver: false,
    }).start();
  }, [data, anim]);

  return (
    <View style={styles.wrapper}>
      <View style={styles.yAxis}>
        <Text style={[styles.yLabel, { color: theme.textSecondary }]}>
          {formatShortCurrency(maxVal, currency)}
        </Text>
        <Text style={[styles.yLabel, { color: theme.textSecondary }]}>
          {formatShortCurrency(Math.round(maxVal / 2), currency)}
        </Text>
        <Text style={[styles.yLabel, { color: theme.textSecondary }]}>
          {formatShortCurrency(0, currency)}
        </Text>
      </View>

      <View style={styles.plotWrap}>
        {/* Horizontal gridlines + X-axis baseline */}
        <View pointerEvents="none" style={styles.gridOverlay}>
          <View style={[styles.gridLine, { borderBottomColor: theme.border }]} />
          <View style={[styles.gridLine, { borderBottomColor: theme.border }]} />
          <View style={[styles.baseLine, { backgroundColor: theme.border }]} />
        </View>

        <View style={styles.container}>
          {data.map((item, idx) => {
            const targetHeight =
              item.value > 0 ? Math.max(Math.round((item.value / maxVal) * 86), 10) : 4;
            const barColor =
              item.value > 0 ? MULTI_COLORS[idx % MULTI_COLORS.length] : theme.border;

            const animatedHeight = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [2, targetHeight],
            });

            return (
              <View key={`${item.label}-${idx}`} style={styles.barColumn}>
                <View style={styles.barArea}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.amountLabel,
                      { color: item.value > 0 ? theme.textPrimary : theme.textSecondary },
                    ]}
                  >
                    {formatShortCurrency(item.value, currency)}
                  </Text>
                  <Animated.View
                    style={[
                      styles.bar,
                      {
                        height: animatedHeight,
                        backgroundColor: barColor,
                      },
                    ]}
                  />
                </View>
                <Text numberOfLines={1} style={[styles.axisLabel, { color: theme.textSecondary }]}>
                  {item.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    paddingTop: 10,
  },
  yAxis: {
    justifyContent: 'space-between',
    paddingBottom: 20,
    alignItems: 'flex-end',
  },
  yLabel: {
    fontSize: 9,
    fontWeight: '600',
  },
  plotWrap: {
    flex: 1,
    position: 'relative',
  },
  gridOverlay: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    bottom: 20,
    justifyContent: 'space-between',
  },
  gridLine: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
  baseLine: {
    height: 1.5,
    width: '100%',
  },
  container: {
    height: 130,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  barArea: {
    height: 106,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  amountLabel: {
    fontSize: 10,
    fontWeight: '700',
  },
  bar: {
    width: '100%',
    maxWidth: 26,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  axisLabel: {
    fontSize: 10,
    fontWeight: '600',
    height: 15,
  },
});
