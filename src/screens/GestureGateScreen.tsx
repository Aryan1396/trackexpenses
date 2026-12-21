import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import Svg, { Path } from 'react-native-svg';
import { PaymentHeroAnimation } from '../components/PaymentHeroAnimation';
import { ThemedDialogModal, ThemedDialogState } from '../components/ThemedDialogModal';
import { GestureType } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { sanitizeAmountInput } from '../utils/format';
import {
  canDrawOverlays,
  hasSmsPermissions,
  isNotificationListenerEnabled,
  openNotificationListenerSettings,
  requestSmsPermissions,
} from '../native/tackerGesture';
import {
  getSignedInGoogleUser,
  GoogleDriveUser,
  hasExistingDriveBackup,
  restoreFromGoogleDrive,
  signInGoogleDrive,
} from '../services/googleDriveBackup';

interface GestureGateScreenProps {
  theme: ThemePalette;
  initialName: string;
  initialBudget: number;
  initialGestureType?: GestureType;
  profileDone?: boolean;
  requirePermissionsNow?: boolean;
  onSaveProfile?: (data: {
    userName: string;
    monthlyBudget: number;
    gestureType: GestureType;
  }) => Promise<void>;
  onRestoredFromDrive?: () => Promise<void>;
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
    desc: 'Double Shake + Floating ₹ Bubble from Home Screen or any app.',
    badge: 'Best',
    icon: 'sparkles-outline',
  },
  {
    id: 'shake',
    title: 'Double Shake (Global)',
    desc: 'Shake firmly twice from Home Screen or any app to pop open Quick Add.',
    badge: 'Motion',
    icon: 'phone-portrait-outline',
  },
  {
    id: 'overlay',
    title: 'Floating ₹ Bubble',
    desc: 'Draggable ₹ bubble over any app. 1 tap opens Quick Add.',
    badge: '1-Tap',
    icon: 'layers-outline',
  },
];

type PermissionKey = 'overlay' | 'sms' | 'notification';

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
  initialGestureType = 'all',
  profileDone = false,
  requirePermissionsNow = false,
  onSaveProfile,
  onRestoredFromDrive,
  onComplete,
}: GestureGateScreenProps) {
  const insets = useSafeAreaInsets();
  const [userName, setUserName] = useState(initialName || 'Aryan');
  const [budgetText, setBudgetText] = useState(String(initialBudget || 30000));
  const [selected, setSelected] = useState<GestureType>(initialGestureType || 'all');
  const [driveUser, setDriveUser] = useState<GoogleDriveUser | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [dialog, setDialog] = useState<ThemedDialogState>({
    visible: false,
    title: '',
    message: '',
  });

  // stage: 'google' (Continue with Google) -> 'profile' (only if new user) -> 'gesture' (Gesture + Permission popups)
  const [stage, setStage] = useState<'google' | 'profile' | 'gesture'>(
    profileDone ? 'gesture' : 'google'
  );
  const [permStep, setPermStep] = useState(0);
  const [deniedMsg, setDeniedMsg] = useState('');
  const [permStatus, setPermStatus] = useState<Record<PermissionKey, boolean>>({
    overlay: false,
    sms: false,
    notification: false,
  });

  const completedRef = useRef(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(18)).current;

  useEffect(() => {
    getSignedInGoogleUser().then((u) => setDriveUser(u));
  }, []);

  useEffect(() => {
    if (initialName) setUserName(initialName);
  }, [initialName]);
  useEffect(() => {
    if (initialBudget > 0) setBudgetText(String(initialBudget));
  }, [initialBudget]);
  useEffect(() => {
    if (initialGestureType) setSelected(initialGestureType);
  }, [initialGestureType]);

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
    const [overlay, sms, notification] = await Promise.all([
      canDrawOverlays(),
      hasSmsPermissions(),
      isNotificationListenerEnabled(),
    ]);
    const next = { overlay, sms, notification };
    setPermStatus(next);

    if (permStep >= 1) {
      const currentPerm = PERMISSION_STEPS[permStep - 1];
      if (currentPerm && next[currentPerm.key]) {
        setDeniedMsg('');
        const firstUnresolved = PERMISSION_STEPS.findIndex((p) => !next[p.key]);
        if (firstUnresolved === -1) {
          finishSetup();
        } else {
          setPermStep(firstUnresolved + 1);
        }
      }
    } else if (requirePermissionsNow && stage === 'gesture') {
      const firstUnresolved = PERMISSION_STEPS.findIndex((p) => !next[p.key]);
      if (firstUnresolved === -1) {
        finishSetup();
      } else {
        setPermStep(firstUnresolved + 1);
        setDeniedMsg('All permissions are mandatory to use Tracker. Please allow to continue.');
      }
    }
  }, [permStep, finishSetup, requirePermissionsNow, stage]);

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
        duration: 300,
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

  const handleGoogleDriveAuth = async () => {
    setDriveBusy(true);
    try {
      const user = await signInGoogleDrive();
      setDriveUser(user);
      const existing = await hasExistingDriveBackup();
      if (existing.exists) {
        const restored = await restoreFromGoogleDrive();
        setStage('gesture');
        if (onRestoredFromDrive) await onRestoredFromDrive();
        const [o, s, n] = await Promise.all([
          canDrawOverlays(),
          hasSmsPermissions(),
          isNotificationListenerEnabled(),
        ]);
        const nextStatus = { overlay: o, sms: s, notification: n };
        setPermStatus(nextStatus);
        const firstMissing = PERMISSION_STEPS.findIndex((p) => !nextStatus[p.key]);
        if (firstMissing !== -1) {
          setPermStep(firstMissing + 1);
        } else {
          await finishSetup();
        }
        setDialog({
          visible: true,
          title: 'Welcome Back!',
          message: `Restored ${restored.txnCount} transaction(s) from ${user.email}.`,
          tone: 'success',
          confirmLabel: 'Continue',
        });
      } else {
        const first = user.name?.split(' ')[0]?.trim();
        if (first) setUserName(first);
        setStage('profile');
      }
    } catch (err: any) {
      setDialog({
        visible: true,
        title: 'Google Sign-In',
        message: err?.message || 'Sign-in failed.',
        tone: 'danger',
        confirmLabel: 'OK',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleAllowCurrent = async () => {
    const current = PERMISSION_STEPS[permStep - 1];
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

  const currentPerm = permStep >= 1 ? PERMISSION_STEPS[permStep - 1] : null;
  const currentGranted = currentPerm ? permStatus[currentPerm.key] : false;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[
        styles.root,
        {
          backgroundColor: stage === 'google' ? theme.bgCard : theme.bgCanvas,
          paddingHorizontal: stage === 'google' ? 0 : 18,
          paddingTop: stage === 'google' ? 0 : insets.top + 16,
          paddingBottom: stage === 'google' ? 0 : Math.max(insets.bottom, 18),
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
        {stage === 'google' ? (
          <View style={[styles.googleHeroRoot, { backgroundColor: theme.bgCard }]}>
            <View
              style={{
                backgroundColor: theme.mode === 'dark' ? '#2A2321' : '#5C3A21',
                paddingTop: insets.top,
              }}
            >
              <PaymentHeroAnimation theme={theme} />
            </View>

            <View
              style={[
                styles.googleSheetBody,
                {
                  backgroundColor: theme.bgCard,
                  paddingBottom: Math.max(insets.bottom, 22),
                },
              ]}
            >
              <View style={styles.welcomeHeader}>
                <Text style={[styles.welcomeHeading, { color: theme.textPrimary }]}>
                  Welcome to{' '}
                  <Text style={[styles.welcomeBrand, { color: theme.mainComp }]}>
                    Tracker
                  </Text>
                </Text>
                <Text style={[styles.welcomeSub, { color: theme.textSecondary }]}>
                  Auto-track expenses, stay on budget &amp; sync to Google Drive.
                </Text>
              </View>

              <View style={styles.googleActions}>
                <Pressable
                  disabled={driveBusy}
                  onPress={handleGoogleDriveAuth}
                  style={[
                    styles.googlePillBtn,
                    {
                      backgroundColor: theme.mainComp,
                      borderColor: theme.mainComp,
                    },
                  ]}
                >
                  {driveBusy ? (
                    <ActivityIndicator size="small" color={theme.mainCompText} />
                  ) : (
                    <>
                      <View style={styles.googleBadgeCircle}>
                        <Svg width={18} height={18} viewBox="0 0 24 24">
                          <Path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                          />
                          <Path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                          />
                          <Path
                            fill="#FBBC05"
                            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                          />
                          <Path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                          />
                        </Svg>
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[styles.googlePillText, { color: theme.mainCompText }]}
                      >
                        {driveUser ? `Continue as ${driveUser.email}` : 'Continue with Google'}
                      </Text>
                      <View style={[styles.pillArrowWrap, { backgroundColor: theme.heroChip }]}>
                        <Ionicons name="arrow-forward" size={14} color={theme.mainCompText} />
                      </View>
                    </>
                  )}
                </Pressable>

                <View style={styles.orRow}>
                  <View style={[styles.orLine, { backgroundColor: theme.border }]} />
                  <Text style={[styles.orText, { color: theme.textSecondary }]}>OR</Text>
                  <View style={[styles.orLine, { backgroundColor: theme.border }]} />
                </View>

                <Pressable
                  onPress={() => setStage('profile')}
                  style={[
                    styles.offlinePillBtn,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.offlinePillText, { color: theme.textPrimary }]}>
                    Use offline without Google
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.privacyFooter, { color: theme.textSecondary }]}>
                100% private • Syncs to your own Google Drive
              </Text>
            </View>
          </View>
        ) : stage === 'profile' ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.authScroll}
          >
            <View style={styles.heroWrap}>
              <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
                NEW ACCOUNT
              </Text>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                Set your name &amp; monthly budget.
              </Text>
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {driveUser
                  ? `Signed in as ${driveUser.email}`
                  : 'Stored locally on your device.'}
              </Text>
            </View>

            <View
              style={[
                styles.authCard,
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

              <Pressable
                onPress={async () => {
                  if (onSaveProfile) {
                    await onSaveProfile({
                      userName: userName.trim() || 'Aryan',
                      monthlyBudget: parseInt(budgetText, 10) || 30000,
                      gestureType: selected,
                    });
                  }
                  setStage('gesture');
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.mainCompText }]}>
                  Continue →
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : (
          /* STAGE 2: Quick Gesture & Required Permissions */
          <>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scroll}
            >
              <View style={styles.heroWrap}>
                <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
                  ALMOST READY, {userName.trim() || 'FRIEND'}
                </Text>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  Choose your quick gesture.
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  Pick how you want to pop open Quick Add from anywhere, then allow the required permissions.
                </Text>
              </View>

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
                onPress={async () => {
                  if (onSaveProfile) {
                    await onSaveProfile({
                      userName: userName.trim() || 'Aryan',
                      monthlyBudget: parseInt(budgetText, 10) || 30000,
                      gestureType: selected,
                    });
                  }
                  const firstUnresolved = PERMISSION_STEPS.findIndex(
                    (p) => !permStatus[p.key]
                  );
                  if (firstUnresolved === -1) {
                    finishSetup();
                  } else {
                    setDeniedMsg('');
                    setPermStep(firstUnresolved + 1);
                  }
                }}
                style={[styles.continueBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.continueText, { color: theme.mainCompText }]}>
                  Enable Permissions &amp; Start →
                </Text>
              </Pressable>
            </View>
          </>
        )}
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
              PERMISSION {permStep} OF {PERMISSION_STEPS.length}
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
      <ThemedDialogModal
        theme={theme}
        dialog={dialog}
        onClose={() => setDialog((d) => ({ ...d, visible: false }))}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18 },
  googleCenterWrap: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: 16,
  },
  skipGoogleBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  skipGoogleText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
  },
  authScroll: {
    paddingTop: 12,
    paddingBottom: 28,
    gap: 16,
  },
  brandHero: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  logoBox: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  logoSymbol: {
    fontSize: 26,
    fontFamily: FONTS.extraBold,
  },
  brandHeading: {
    fontSize: 28,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.6,
  },
  brandSub: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  segmentedWrap: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 13,
    fontFamily: FONTS.extraBold,
  },
  authCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  cloudBadge: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  cardTitle: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    textAlign: 'center',
  },
  cardSub: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 19,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 15,
    marginTop: 2,
  },
  primaryBtnText: {
    fontSize: 14,
    fontFamily: FONTS.extraBold,
  },
  googleHeroRoot: {
    flex: 1,
    justifyContent: 'space-between',
  },
  googleSheetBody: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
    justifyContent: 'space-between',
  },
  welcomeHeader: {
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  welcomeHeading: {
    fontSize: 27,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  welcomeBrand: {
    fontFamily: FONTS.displayBold,
    fontSize: 29,
  },
  welcomeSub: {
    fontSize: 13.5,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  googleActions: {
    gap: 12,
  },
  googlePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 8,
    gap: 10,
  },
  googleBadgeCircle: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googlePillText: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FONTS.extraBold,
    textAlign: 'center',
  },
  pillArrowWrap: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
  },
  orLine: {
    flex: 1,
    height: 1,
  },
  orText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    letterSpacing: 1,
  },
  offlinePillBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlinePillText: {
    fontSize: 13.5,
    fontFamily: FONTS.bold,
  },
  welcomeSubDrive: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 10,
    marginTop: 2,
  },
  privacyFooter: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    opacity: 0.8,
  },
  googleSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
  },
  googleSecondaryText: {
    fontSize: 14,
    fontFamily: FONTS.extraBold,
  },
  scroll: { paddingBottom: 24, gap: 14 },
  heroWrap: { gap: 4, marginBottom: 4 },
  eyebrow: { fontSize: 11, fontFamily: FONTS.bold, letterSpacing: 1.1 },
  title: { fontSize: 24, fontFamily: FONTS.extraBold, letterSpacing: -0.5, lineHeight: 30 },
  subtitle: { fontSize: 13, fontFamily: FONTS.medium, lineHeight: 19 },
  field: { gap: 6 },
  label: { fontSize: 11, fontFamily: FONTS.bold, letterSpacing: 0.8 },
  bigInput: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 13,
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  presetBtn: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: 'center',
  },
  presetText: { fontSize: 12, fontFamily: FONTS.bold },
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
});
