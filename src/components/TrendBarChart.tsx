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
  const maxVal = Math.max(...data.map((d) => d.value), 1);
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
    <View style={styles.container}>
      {data.map((item, idx) => {
        const targetHeight =
          item.value > 0 ? Math.max(Math.round((item.value / maxVal) * 84), 12) : 4;
        const barColor =
          item.value > 0 ? MULTI_COLORS[idx % MULTI_COLORS.length] : theme.bgSubtle;

        const animatedHeight = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [2, targetHeight],
        });

        return (
          <View key={`${item.label}-${idx}`} style={styles.barColumn}>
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
            <Text numberOfLines={1} style={[styles.axisLabel, { color: theme.textSecondary }]}>
              {item.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 132,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 8,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  amountLabel: {
    fontSize: 10,
    fontWeight: '700',
  },
  bar: {
    width: '100%',
    maxWidth: 26,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
  },
  axisLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
});
