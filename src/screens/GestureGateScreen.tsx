import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureType } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { sanitizeAmountInput } from '../utils/format';
import {
  canDrawOverlays,
  hasSmsPermissions,
  isAccessibilityEnabled,
  isNotificationListenerEnabled,
  openAccessibilitySettings,
  openNotificationListenerSettings,
  requestSmsPermissions,
} from '../native/tackerGesture';

interface GestureGateScreenProps {
  theme: ThemePalette;
  initialName: string;
  initialBudget: number;
  onComplete: (data: {
    userName: string;
    monthlyBudget: number;
    gestureType: GestureType;
  }) => Promise<void>;
}

const GESTURE_OPTIONS: Array<{
  id: GestureType;
  title: string;
  desc: string;
  badge: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    id: 'all',
    title: 'All Global Gestures (Recommended)',
    desc: 'Double Shake + Volume Down Double-Click + Floating ₹ Bubble from anywhere.',
    badge: 'Best',
    icon: 'sparkles-outline',
  },
  {
    id: 'shake',
    title: 'Double Shake (Global)',
    desc: 'Shake twice from Home Screen or any app to pop open Quick Add.',
    badge: 'Motion',
    icon: 'phone-portrait-outline',
  },
  {
    id: 'volume',
    title: 'Volume Down Double-Click',
    desc: 'Press Volume Down twice from anywhere to open Quick Add.',
    badge: 'Button',
    icon: 'volume-medium-outline',
  },
  {
    id: 'overlay',
    title: 'Floating ₹ Bubble',
    desc: 'Draggable ₹ bubble over any app. 1 tap opens Quick Add.',
    badge: '1-Tap',
    icon: 'layers-outline',
  },
];

type PermissionKey = 'overlay' | 'accessibility' | 'sms' | 'notification';

const PERMISSION_STEPS: Array<{
  key: PermissionKey;
  title: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    key: 'overlay',
    title: 'Display Over Other Apps',
    desc: 'Allows the Quick-Add popup to appear on top of your Home Screen or any app.',
    icon: 'layers-outline',
  },
  {
    key: 'accessibility',
    title: 'Global Gesture Service',
    desc: 'Turn on "Tracker Global Gesture" so Double Shake & Volume shortcuts work from anywhere.',
    icon: 'hand-left-outline',
  },
  {
    key: 'sms',
    title: 'SMS Auto-Pay Reader',
    desc: 'Reads bank deduction SMS offline so your payments are logged automatically.',
    icon: 'chatbubble-ellipses-outline',
  },
  {
    key: 'notification',
    title: 'Notification Access',
    desc: 'Turn on "Tracker Auto-Pay Reader" to catch UPI (GPay / PhonePe / Paytm) alerts offline.',
    icon: 'notifications-outline',
  },
];

export function GestureGateScreen({
  theme,
  initialName,
  initialBudget,
  onComplete,
}: GestureGateScreenProps) {
  const insets = useSafeAreaInsets();
  const [userName, setUserName] = useState(initialName || 'Aryan');
  const [budgetText, setBudgetText] = useState(String(initialBudget || 30000));
  const [selected, setSelected] = useState<GestureType>('all');

  // step 0 = profile & gesture, steps 1..4 = compact permission modal popup
  const [step, setStep] = useState(0);
  const [deniedMsg, setDeniedMsg] = useState('');
  const [permStatus, setPermStatus] = useState<Record<PermissionKey, boolean>>({
    overlay: false,
    accessibility: false,
    sms: false,
    notification: false,
  });

  // Keep local name/budget synced if DB settings load after mount
  useEffect(() => {
    if (initialName) setUserName(initialName);
  }, [initialName]);
  useEffect(() => {
    if (initialBudget > 0) setBudgetText(String(initialBudget));
  }, [initialBudget]);

  const completedRef = useRef(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(18)).current;

  const finishSetup = useCallback(async () => {
    if (completedRef.current) return;
    completedRef.current = true;
    await onComplete({
      userName: userName.trim() || 'Aryan',
      monthlyBudget: parseInt(budgetText, 10) || 30000,
      gestureType: selected,
    });
  }, [onComplete, userName, budgetText, selected]);

  const checkPermissions = useCallback(async () => {
    const [overlay, accessibility, sms, notification] = await Promise.all([
      canDrawOverlays(),
      isAccessibilityEnabled(),
      hasSmsPermissions(),
      isNotificationListenerEnabled(),
    ]);
    const next = { overlay, accessibility, sms, notification };
    setPermStatus(next);

    if (step >= 1) {
      const currentPerm = PERMISSION_STEPS[step - 1];
      if (currentPerm && next[currentPerm.key]) {
        setDeniedMsg('');
        const firstUnresolved = PERMISSION_STEPS.findIndex((p) => !next[p.key]);
        if (firstUnresolved === -1) {
          finishSetup();
        } else {
          setStep(firstUnresolved + 1);
        }
      }
    }
  }, [step, finishSetup]);

  useEffect(() => {
    checkPermissions();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkPermissions();
      }
    });
    return () => sub.remove();
  }, [checkPermissions]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 8,
        tension: 65,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  const handleAllowCurrent = async () => {
    const current = PERMISSION_STEPS[step - 1];
    if (!current) return;
    setDeniedMsg('');

    if (permStatus[current.key]) {
      checkPermissions();
      return;
    }

    if (current.key === 'overlay') {
      if (Platform.OS === 'android') {
        try {
          await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION');
          return;
        } catch {}
      }
      await Linking.openSettings();
      return;
    }

    if (current.key === 'accessibility') {
      await openAccessibilitySettings();
      return;
    }

    if (current.key === 'sms') {
      const ok = await requestSmsPermissions();
      if (ok) {
        await checkPermissions();
      } else {
        setDeniedMsg(
          'All permissions are necessary to run Tracker. If Android blocked SMS, tap Allow again or enable SMS in App Info → Permissions (⋮ Allow restricted settings).'
        );
      }
      return;
    }

    if (current.key === 'notification') {
      await openNotificationListenerSettings();
    }
  };

  const handleDenyCurrent = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setDeniedMsg(
      'It is necessary to allow all permissions for Tracker to work properly. Please tap Allow to continue.'
    );
  };

  const currentPerm = step >= 1 ? PERMISSION_STEPS[step - 1] : null;
  const currentGranted = currentPerm ? permStatus[currentPerm.key] : false;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[
        styles.root,
        {
          backgroundColor: theme.bgCanvas,
          paddingTop: insets.top + 14,
          paddingBottom: Math.max(insets.bottom, 18),
        },
      ]}
    >
      <Animated.View
        style={{
          flex: 1,
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        }}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.heroWrap}>
            <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
              WELCOME TO TRACKER
            </Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Tell us your name &amp; monthly budget.
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              100% offline. Next, we&apos;ll ask for the required permissions one by one.
            </Text>
          </View>

          {/* Profile Card */}
          <View
            style={[
              styles.profileCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                YOUR FIRST NAME
              </Text>
              <TextInput
                value={userName}
                onChangeText={setUserName}
                placeholder="e.g. Aryan"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.bigInput,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                MONTHLY BUDGET (₹ INR)
              </Text>
              <TextInput
                value={budgetText}
                onChangeText={(t) => setBudgetText(sanitizeAmountInput(t))}
                keyboardType="numeric"
                placeholder="30000"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.bigInput,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
              <View style={styles.presetRow}>
                {[15000, 30000, 50000].map((preset) => (
                  <Pressable
                    key={preset}
                    onPress={() => setBudgetText(String(preset))}
                    style={[
                      styles.presetBtn,
                      {
                        backgroundColor: theme.bgSubtle,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: theme.textPrimary }]}>
                      ₹{preset / 1000}k
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          {/* Choose Global Gesture */}
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            PREFERRED QUICK GESTURE
          </Text>
          <View style={styles.options}>
            {GESTURE_OPTIONS.map((opt) => {
              const active = selected === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelected(opt.id);
                  }}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: theme.bgCard,
                      borderColor: active ? theme.mainComp : theme.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
                    <Ionicons name={opt.icon} size={18} color={theme.mainComp} />
                  </View>
                  <View style={styles.optionText}>
                    <View style={styles.optionTop}>
                      <Text style={[styles.optionTitle, { color: theme.textPrimary }]}>
                        {opt.title}
                      </Text>
                      <View style={[styles.badge, { backgroundColor: theme.bgSubtle }]}>
                        <Text style={[styles.badgeText, { color: theme.mainComp }]}>
                          {opt.badge}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.optionDesc, { color: theme.textSecondary }]}>
                      {opt.desc}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={() => {
              const firstUnresolved = PERMISSION_STEPS.findIndex(
                (p) => !permStatus[p.key]
              );
              if (firstUnresolved === -1) {
                finishSetup();
              } else {
                setDeniedMsg('');
                setStep(firstUnresolved + 1);
              }
            }}
            style={[styles.continueBtn, { backgroundColor: theme.mainComp }]}
          >
            <Text style={[styles.continueText, { color: theme.mainCompText }]}>
              Continue →
            </Text>
          </Pressable>
        </View>
      </Animated.View>

      {/* Compact Default-Style Permission Popup Dialog */}
      <Modal
        visible={currentPerm !== null}
        transparent
        animationType="fade"
        onRequestClose={handleDenyCurrent}
      >
        <View style={styles.permModalBackdrop}>
          <View
            style={[
              styles.permModalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.permModalCount, { color: theme.textSecondary }]}>
              PERMISSION {step} OF {PERMISSION_STEPS.length}
            </Text>
            <View style={[styles.permIconCircle, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons
                name={
                  currentGranted
                    ? 'checkmark-circle'
                    : currentPerm?.icon ?? 'shield-checkmark-outline'
                }
                size={28}
                color={currentGranted ? theme.income : theme.mainComp}
              />
            </View>
            <Text style={[styles.permModalTitle, { color: theme.textPrimary }]}>
              {currentPerm?.title}
            </Text>
            <Text style={[styles.permModalDesc, { color: theme.textSecondary }]}>
              {currentPerm?.desc}
            </Text>

            {deniedMsg.length > 0 && (
              <View
                style={[
                  styles.warningBox,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.expense },
                ]}
              >
                <Ionicons name="alert-circle" size={16} color={theme.expense} />
                <Text style={[styles.warningText, { color: theme.expense }]}>
                  {deniedMsg}
                </Text>
              </View>
            )}

            <View style={styles.permModalBtns}>
              <Pressable
                onPress={handleDenyCurrent}
                style={[
                  styles.permModalBtn,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text style={[styles.permModalBtnText, { color: theme.expense }]}>
                  Deny
                </Text>
              </Pressable>
              <Pressable
                onPress={handleAllowCurrent}
                style={[styles.permModalBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text
                  style={[styles.permModalBtnText, { color: theme.mainCompText }]}
                >
                  Allow
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18 },
  scroll: { paddingBottom: 24, gap: 12 },
  heroWrap: { gap: 4, marginBottom: 4 },
  eyebrow: { fontSize: 11, fontFamily: FONTS.bold, letterSpacing: 1.1 },
  title: { fontSize: 26, fontFamily: FONTS.extraBold, letterSpacing: -0.5, lineHeight: 32 },
  subtitle: { fontSize: 13, fontFamily: FONTS.medium, lineHeight: 19 },
  profileCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  field: { gap: 6 },
  label: { fontSize: 11, fontFamily: FONTS.bold, letterSpacing: 0.8 },
  bigInput: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  presetBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 8,
    alignItems: 'center',
  },
  presetText: { fontSize: 12, fontFamily: FONTS.bold },
  sectionLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.9,
    marginTop: 6,
  },
  options: { gap: 10 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    padding: 14,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, gap: 3 },
  optionTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  optionTitle: { fontSize: 13, fontFamily: FONTS.extraBold, flex: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 10, fontFamily: FONTS.extraBold },
  optionDesc: { fontSize: 11, fontFamily: FONTS.medium, lineHeight: 16 },
  footer: { paddingTop: 10 },
  continueBtn: { borderRadius: 18, paddingVertical: 15, alignItems: 'center' },
  continueText: { fontSize: 14, fontFamily: FONTS.extraBold },
  permIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  permModalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 26,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  permModalCount: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    letterSpacing: 1,
  },
  permModalTitle: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    textAlign: 'center',
  },
  permModalDesc: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 18,
  },
  permModalBtns: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6,
  },
  permModalBtn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  permModalBtnText: {
    fontSize: 14,
    fontFamily: FONTS.extraBold,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 6,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.bold,
    lineHeight: 17,
  },
  twoBtnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  halfBtn: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
  },
  halfBtnText: {
    fontSize: 15,
    fontFamily: FONTS.extraBold,
  },
});
