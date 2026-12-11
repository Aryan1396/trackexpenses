import React, { useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureType } from '../types';
import { ThemePalette } from '../theme/colors';
import { useDoubleShake } from '../hooks/useDoubleShake';

interface GestureGateScreenProps {
  theme: ThemePalette;
  onComplete: (gestureType: GestureType) => Promise<void>;
}

export function GestureGateScreen({ theme, onComplete }: GestureGateScreenProps) {
  const insets = useSafeAreaInsets();
  const [openedSettings, setOpenedSettings] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [shakeTested, setShakeTested] = useState(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && openedSettings) {
        setPermissionGranted(true);
      }
    });
    return () => sub.remove();
  }, [openedSettings]);

  useDoubleShake({
    enabled: !shakeTested,
    onDoubleShake: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setShakeTested(true);
    },
  });

  const handleRequestPermission = async () => {
    setOpenedSettings(true);
    if (Platform.OS === 'android') {
      try {
        await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION');
        return;
      } catch {
        // Fallback to general app settings
      }
    }
    await Linking.openSettings();
  };

  const canStart = permissionGranted || shakeTested;

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.bgCanvas,
          paddingTop: insets.top + 20,
          paddingBottom: Math.max(insets.bottom, 20),
        },
      ]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.heroWrap}>
          <View style={[styles.logoBox, { backgroundColor: theme.mainComp }]}>
            <Ionicons name="phone-portrait-outline" size={28} color={theme.mainCompText} />
          </View>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Double Shake Gesture
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Double-shake your phone anytime to pop open &ldquo;Enter the amount&rdquo; and log expenses in 2 seconds.
          </Text>
        </View>

        {/* How Double Shake Works */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={styles.stepRow}>
            <View style={[styles.stepBadge, { backgroundColor: theme.bgSubtle }]}>
              <Text style={[styles.stepNum, { color: theme.mainComp }]}>1</Text>
            </View>
            <View style={styles.stepText}>
              <Text style={[styles.stepTitle, { color: theme.textPrimary }]}>
                Double-Shake Your Phone
              </Text>
              <Text style={[styles.stepDesc, { color: theme.textSecondary }]}>
                Works on all Android phones using the built-in motion sensor.
              </Text>
            </View>
          </View>

          <View style={styles.stepRow}>
            <View style={[styles.stepBadge, { backgroundColor: theme.bgSubtle }]}>
              <Text style={[styles.stepNum, { color: theme.mainComp }]}>2</Text>
            </View>
            <View style={styles.stepText}>
              <Text style={[styles.stepTitle, { color: theme.textPrimary }]}>
                Enter Amount &amp; Payment Mode
              </Text>
              <Text style={[styles.stepDesc, { color: theme.textSecondary }]}>
                Tap UPI, Cash, or Card — then tap Category to save instantly.
              </Text>
            </View>
          </View>
        </View>

        {/* Live Status Box */}
        <View
          style={[
            styles.statusCard,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={styles.statusRow}>
            <Ionicons
              name={canStart ? 'checkmark-circle' : 'lock-closed'}
              size={18}
              color={canStart ? theme.income : theme.expense}
            />
            <Text style={[styles.statusText, { color: theme.textPrimary }]}>
              {shakeTested
                ? 'Double Shake Detected!'
                : permissionGranted
                ? 'Gesture Permission Granted'
                : 'Gesture Required to Continue'}
            </Text>
          </View>
          <Text style={[styles.statusSub, { color: theme.textSecondary }]}>
            {canStart
              ? 'Double Shake is ready. Tap Start Tacker below.'
              : 'Double-shake your phone now to test it, or grant overlay permission in Android Settings.'}
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={handleRequestPermission}
          style={[
            styles.permBtn,
            {
              backgroundColor: canStart ? theme.bgCard : theme.mainComp,
              borderColor: theme.border,
              borderWidth: canStart ? 1 : 0,
            },
          ]}
        >
          <Text
            style={[
              styles.permBtnText,
              { color: canStart ? theme.textPrimary : theme.mainCompText },
            ]}
          >
            {permissionGranted ? 'Android Settings Opened' : 'Grant Gesture Permission'}
          </Text>
        </Pressable>

        <Pressable
          disabled={!canStart}
          onPress={() => onComplete('shake')}
          style={[
            styles.continueBtn,
            {
              backgroundColor: canStart ? theme.mainComp : theme.bgSubtle,
              opacity: canStart ? 1 : 0.55,
            },
          ]}
        >
          <Text
            style={[
              styles.continueText,
              { color: canStart ? theme.mainCompText : theme.textSecondary },
            ]}
          >
            {canStart ? 'Start Tacker →' : 'Locked Until Gesture Enabled'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18 },
  scroll: { gap: 18, paddingBottom: 20 },
  heroWrap: { alignItems: 'center', gap: 8, marginTop: 8 },
  logoBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  subtitle: { fontSize: 13, fontWeight: '500', textAlign: 'center', lineHeight: 19 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: { fontSize: 14, fontWeight: '800' },
  stepText: { flex: 1, gap: 2 },
  stepTitle: { fontSize: 13, fontWeight: '800' },
  stepDesc: { fontSize: 11, fontWeight: '500', lineHeight: 16 },
  statusCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusText: { fontSize: 13, fontWeight: '800' },
  statusSub: { fontSize: 12, fontWeight: '500', lineHeight: 17 },
  footer: { gap: 10, paddingTop: 8 },
  permBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  permBtnText: { fontSize: 14, fontWeight: '800' },
  continueBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  continueText: { fontSize: 14, fontWeight: '800' },
});
