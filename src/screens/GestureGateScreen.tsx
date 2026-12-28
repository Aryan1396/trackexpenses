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
import { PhoneNumberInput } from '../components/PhoneNumberInput';
import { ThemedDialogModal, ThemedDialogState } from '../components/ThemedDialogModal';
import { GestureType, WorkspaceUsageMode } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { sanitizeAmountInput } from '../utils/format';
import {
  canDrawOverlays,
  hasSmsPermissions,
  isNotificationListenerEnabled,
  openNotificationListenerSettings,
  requestPhoneNumberHint,
  requestSmsPermissions,
  scanRecentBankAccountSms,
  scanRecentPaymentSms,
  consumePendingQuickTransactions,
} from '../native/tackerGesture';
import {
  getSignedInGoogleUser,
  GoogleDriveUser,
  hasExistingDriveBackup,
  restoreFromGoogleDrive,
  signInGoogleDrive,
} from '../services/googleDriveBackup';
import {
  addRecurringBill,
  getAccounts,
  getSettings,
  reconcileAccountBalance,
  resetAllLocalUserData,
  saveSalaryPlan,
  updateSettings,
  upsertDiscoveredAccount,
} from '../db/database';
import { discoverAccountsFromMessages } from '../domain/bankBalanceParser';
import { fromPaise } from '../domain/money';
import { getCountryPhoneOption, normalizePhoneE164, splitE164Phone } from '../domain/phone';
import {
  BUDGET_TEMPLATES,
  BudgetTemplateId,
  clampPaydayDay,
  PLANNED_SAVING_PREFIX,
  validateSalaryPercentages,
} from '../domain/salaryPlan';
import { registerTrackerPhoneProfile } from '../services/synchronisation/supabaseAdapter';
import { formatPublicCode, generatePublicCode, normalizeHandle } from '../domain/identity';

interface GestureGateScreenProps {
  theme: ThemePalette;
  initialName: string;
  initialBudget: number;
  initialHandle?: string;
  initialPublicCode?: string;
  initialGestureType?: GestureType;
  profileDone?: boolean;
  needsIdentityOnly?: boolean;
  requirePermissionsNow?: boolean;
  onSaveProfile?: (data: {
    userName: string;
    monthlyBudget: number;
    userHandle: string;
    publicCode: string;
    gestureType: GestureType;
    workspaceMode: WorkspaceUsageMode;
  }) => Promise<void>;
  onRestoredFromDrive?: () => Promise<void>;
  onComplete: (data: {
    userName: string;
    monthlyBudget: number;
    userHandle: string;
    publicCode: string;
    gestureType: GestureType;
    workspaceMode: WorkspaceUsageMode;
  }) => Promise<void>;
}

const PERMISSION_STEPS: Array<{
  key: PermissionKey;
  title: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    key: 'notification',
    title: 'Payment Notifications',
    desc: 'Turn on "Tracker Auto-Pay Reader" to catch UPI (GPay / PhonePe / Paytm) alerts offline.',
    icon: 'notifications-outline',
  },
  {
    key: 'sms',
    title: 'SMS Auto-Pay Reader',
    desc: 'Reads official bank debit & card SMS offline so your payments are logged automatically.',
    icon: 'chatbubble-ellipses-outline',
  },
  {
    key: 'overlay',
    title: 'Display Over Other Apps',
    desc: 'Allows Double Shake to open the Quick Log popup over your Home Screen or any app.',
    icon: 'layers-outline',
  },
];

type PermissionKey = 'overlay' | 'sms' | 'notification';

export function GestureGateScreen({
  theme,
  initialName,
  initialBudget,
  initialHandle = '',
  initialPublicCode = '',
  profileDone = false,
  needsIdentityOnly = false,
  requirePermissionsNow = false,
  onSaveProfile,
  onRestoredFromDrive,
  onComplete,
}: GestureGateScreenProps) {
  const insets = useSafeAreaInsets();
  const [userName, setUserName] = useState(initialName || '');
  const [countryCode, setCountryCode] = useState('+91');
  const [userPhone, setUserPhone] = useState('');
  const [simVerifiedPhone, setSimVerifiedPhone] = useState('');
  const [simHintBusy, setSimHintBusy] = useState(false);
  const [userHandle, setUserHandle] = useState(initialHandle || '');
  const [publicCode, setPublicCode] = useState(
    () => initialPublicCode || generatePublicCode()
  );
  const [budgetText, setBudgetText] = useState(initialBudget ? String(initialBudget) : '');
  const [isReturningUser, setIsReturningUser] = useState(needsIdentityOnly);
  const [doubleShakeOn, setDoubleShakeOn] = useState(true);
  const [driveUser, setDriveUser] = useState<GoogleDriveUser | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [dialog, setDialog] = useState<ThemedDialogState>({
    visible: false,
    title: '',
    message: '',
  });

  // stage: 'profile' (compulsory Mobile Number login & SIM verification) -> 'google' (optional Google Drive backup/restore) -> 'gesture' -> 'accounts' -> 'salary' -> 'fixed_items'
  const [stage, setStage] = useState<
    'profile' | 'google' | 'gesture' | 'accounts' | 'salary' | 'fixed_items'
  >(profileDone && !needsIdentityOnly ? 'gesture' : 'profile');
  const [salaryInput, setSalaryInput] = useState('');
  const [salaryPayday, setSalaryPayday] = useState('1');
  const [salaryTemplateId, setSalaryTemplateId] = useState<BudgetTemplateId>('50_30_20');
  const [needsPctText, setNeedsPctText] = useState('50');
  const [wantsPctText, setWantsPctText] = useState('30');
  const [savingsPctText, setSavingsPctText] = useState('20');
  const [savingSalaryPlan, setSavingSalaryPlan] = useState(false);
  const [fixedDraftKind, setFixedDraftKind] = useState<'expense' | 'saving'>('expense');
  const [fixedDraftTitle, setFixedDraftTitle] = useState('');
  const [fixedDraftAmount, setFixedDraftAmount] = useState('');
  const [fixedDraftDay, setFixedDraftDay] = useState('5');
  const [fixedItems, setFixedItems] = useState<
    Array<{ id: string; kind: 'expense' | 'saving'; title: string; amount: number; dueDay: number }>
  >([]);
  const [savingFixedItems, setSavingFixedItems] = useState(false);
  const [discoveredAccounts, setDiscoveredAccounts] = useState<
    Array<{
      key: string;
      bankName: string;
      maskedLast4: string;
      balanceText: string;
      confirmed: boolean;
    }>
  >([]);
  const [cashBalanceText, setCashBalanceText] = useState('');
  const [scanningAccounts, setScanningAccounts] = useState(false);
  const [savingAccounts, setSavingAccounts] = useState(false);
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
    if (initialHandle) setUserHandle(initialHandle);
  }, [initialHandle]);
  useEffect(() => {
    if (initialPublicCode) setPublicCode(initialPublicCode);
  }, [initialPublicCode]);
  useEffect(() => {
    if (initialBudget > 0) setBudgetText(String(initialBudget));
  }, [initialBudget]);

  const getProfileData = useCallback(() => {
    const parsedBudget = Math.round((parseFloat(budgetText) || 0) * 100) / 100;
    const norm = normalizeHandle(userHandle);
    return {
      userName: userName.trim(),
      monthlyBudget: Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : 0,
      userHandle: norm.ok ? norm.handle : userHandle.trim().replace(/^@+/, '').toLowerCase(),
      publicCode: publicCode || generatePublicCode(),
      gestureType: (doubleShakeOn ? 'shake' : 'double_tap') as GestureType,
      workspaceMode: 'personal' as WorkspaceUsageMode,
    };
  }, [userName, userHandle, publicCode, budgetText, doubleShakeOn]);

  const finishSetup = useCallback(
    async (enableShake = doubleShakeOn) => {
      if (completedRef.current) return;
      completedRef.current = true;
      const data = getProfileData();
      await onComplete({
        ...data,
        gestureType: enableShake ? 'shake' : 'double_tap',
      });
    },
    [onComplete, getProfileData, doubleShakeOn]
  );

  const scanAccountsFromSms = useCallback(async (askPermissionIfNeeded = false) => {
    setScanningAccounts(true);
    try {
      let smsAllowed = await hasSmsPermissions();
      if (!smsAllowed && askPermissionIfNeeded) {
        smsAllowed = await requestSmsPermissions();
      }
      const items: Array<{ note?: string; merchantHint?: string; date?: string }> = [];
      if (smsAllowed) {
        const smsHistory = await scanRecentBankAccountSms().catch(() => []);
        for (let i = smsHistory.length - 1; i >= 0; i--) {
          const item = smsHistory[i];
          if (item?.note || item?.merchantHint) {
            items.push(item);
          }
        }
        if (items.length === 0) {
          await scanRecentPaymentSms().catch(() => 0);
          const pending = await consumePendingQuickTransactions().catch(() => []);
          for (const p of pending) {
            if (p.note || p.merchantHint) {
              items.push({ note: p.note, merchantHint: p.merchantHint, date: p.date });
            }
          }
        }
      }
      const found = discoverAccountsFromMessages(items);
      setDiscoveredAccounts(
        found.map((acc, idx) => ({
          key: `${acc.bankName}-${acc.maskedLast4}-${idx}`,
          bankName: acc.bankName,
          maskedLast4: acc.maskedLast4,
          balanceText: acc.balancePaise != null ? String(fromPaise(acc.balancePaise)) : '',
          confirmed: true,
        }))
      );
    } catch {
      setDiscoveredAccounts([]);
    } finally {
      setScanningAccounts(false);
    }
  }, []);

  const enterAccountsStage = useCallback(async () => {
    if (requirePermissionsNow) {
      await finishSetup();
      return;
    }
    setStage('accounts');
    await scanAccountsFromSms(false);
  }, [requirePermissionsNow, finishSetup, scanAccountsFromSms]);

  const saveConfirmedAccountsAndNext = useCallback(async () => {
    if (savingAccounts) return;
    setSavingAccounts(true);
    try {
      for (const acc of discoveredAccounts) {
        if (!acc.confirmed) continue;
        const bankName = acc.bankName.trim();
        const last4 = acc.maskedLast4.replace(/\D/g, '').slice(-4);
        if (!bankName || last4.length < 4) continue;
        const parsedBal = parseFloat(acc.balanceText.replace(/,/g, '').trim());
        const balancePaise =
          Number.isFinite(parsedBal) && parsedBal >= 0 ? Math.round(parsedBal * 100) : null;
        await upsertDiscoveredAccount({
          workspaceId: 1,
          bankName,
          maskedLast4: last4,
          balancePaise,
        });
      }
      const parsedCash = parseFloat(cashBalanceText.replace(/,/g, '').trim());
      if (Number.isFinite(parsedCash) && parsedCash >= 0) {
        const allAccounts = await getAccounts(1);
        const cashAcc = allAccounts.find((a) => a.kind === 'cash');
        if (cashAcc) {
          await reconcileAccountBalance({
            workspaceId: 1,
            accountId: cashAcc.id,
            actualBalanceRupees: parsedCash,
            source: 'manual',
          });
        }
      }
    } catch {
      // Non-blocking: user can also adjust accounts later in Accounts & Balances.
    } finally {
      setSavingAccounts(false);
    }
    setStage('salary');
  }, [savingAccounts, discoveredAccounts, cashBalanceText]);

  const saveSalaryAndNext = useCallback(async () => {
    if (savingSalaryPlan) return;
    const takeHome = parseFloat(salaryInput.replace(/,/g, '').trim());
    if (!Number.isFinite(takeHome) || takeHome <= 0) {
      setDialog({
        visible: true,
        title: 'Monthly Salary Required',
        message: 'Please enter your monthly salary or income to plan your budget.',
        tone: 'danger',
        confirmLabel: 'OK',
      });
      return;
    }
    const needsPct = parseFloat(needsPctText) || 0;
    const wantsPct = parseFloat(wantsPctText) || 0;
    const savingsPct = parseFloat(savingsPctText) || 0;
    try {
      validateSalaryPercentages(needsPct, wantsPct, savingsPct);
    } catch (err: any) {
      setDialog({
        visible: true,
        title: 'Invalid Ratio',
        message: err?.message || 'Needs, Wants, and Savings percentages must add up to 100%.',
        tone: 'danger',
        confirmLabel: 'OK',
      });
      return;
    }

    setSavingSalaryPlan(true);
    try {
      const payday = clampPaydayDay(parseInt(salaryPayday, 10) || 1);
      await saveSalaryPlan({
        workspaceId: 1,
        takeHomeRupees: takeHome,
        paydayDay: payday,
        templateId: salaryTemplateId,
        needsPct,
        wantsPct,
        savingsPct,
      });
      const computedBudget =
        Math.round(((takeHome * (needsPct + wantsPct)) / 100) * 100) / 100;
      setBudgetText(String(computedBudget));
      await updateSettings({ monthlyBudget: computedBudget });
      setStage('fixed_items');
    } catch (err: any) {
      setDialog({
        visible: true,
        title: 'Could Not Save Plan',
        message: err?.message || 'Please check your salary inputs and try again.',
        tone: 'danger',
        confirmLabel: 'OK',
      });
    } finally {
      setSavingSalaryPlan(false);
    }
  }, [
    savingSalaryPlan,
    salaryInput,
    salaryPayday,
    salaryTemplateId,
    needsPctText,
    wantsPctText,
    savingsPctText,
  ]);

  const saveFixedItemsAndFinish = useCallback(async () => {
    if (savingFixedItems) return;
    setSavingFixedItems(true);
    try {
      for (const item of fixedItems) {
        await addRecurringBill({
          workspaceId: 1,
          title:
            item.kind === 'saving'
              ? `${PLANNED_SAVING_PREFIX}${item.title.trim()}`
              : item.title.trim(),
          amountRupees: item.amount,
          dueDay: clampPaydayDay(item.dueDay),
        });
      }
    } catch {
      // Non-blocking: user can also manage bills in Plan later.
    } finally {
      setSavingFixedItems(false);
    }
    await finishSetup();
  }, [savingFixedItems, fixedItems, finishSetup]);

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
        const nextIdx = PERMISSION_STEPS.findIndex((p, idx) => idx >= permStep && !next[p.key]);
        if (nextIdx === -1) {
          setPermStep(0);
          enterAccountsStage();
        } else {
          setPermStep(nextIdx + 1);
        }
      }
    }
  }, [permStep, enterAccountsStage]);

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
        const restoredCfg = await getSettings();
        if (onRestoredFromDrive) await onRestoredFromDrive();
        if (restoredCfg.userName) setUserName(restoredCfg.userName);
        if (restoredCfg.monthlyBudget > 0) setBudgetText(String(restoredCfg.monthlyBudget));
        if (restoredCfg.userHandle) setUserHandle(restoredCfg.userHandle);
        if (restoredCfg.publicCode) setPublicCode(restoredCfg.publicCode);

        if (restoredCfg.userPhone || (restoredCfg.userHandle && restoredCfg.publicCode)) {
          await finishSetup();
          setDialog({
            visible: true,
            title: 'Welcome Back!',
            message: `Restored ${restored.txnCount} transaction(s) from ${user.email}.`,
            tone: 'success',
            confirmLabel: 'Continue',
          });
        } else {
          setStage('gesture');
        }
      } else {
        const first = user.name?.split(' ')[0]?.trim();
        if (first && !userName.trim()) setUserName(first);
        setIsReturningUser(false);
        setStage('gesture');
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
          'SMS access was not granted. You can skip this and still log expenses manually or enable it later in Settings → Automation.'
        );
      }
      return;
    }

    if (current.key === 'notification') {
      await openNotificationListenerSettings();
    }
  };

  const handleSkipCurrent = () => {
    setDeniedMsg('');
    const nextIdx = PERMISSION_STEPS.findIndex((p, idx) => idx >= permStep && !permStatus[p.key]);
    if (nextIdx === -1) {
      setPermStep(0);
      enterAccountsStage();
    } else {
      setPermStep(nextIdx + 1);
    }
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
                backgroundColor: theme.bgCanvas,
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
                  Backup to{' '}
                  <Text style={[styles.welcomeBrand, { color: theme.mainComp }]}>
                    Google Drive
                  </Text>
                </Text>
                <Text style={[styles.welcomeSub, { color: theme.textSecondary }]}>
                  Want to back up your expenses or restore old data from your own Google Drive?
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
                        {driveUser ? `Synced as ${driveUser.email}` : 'Backup / Restore with Google'}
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
                  onPress={() => setStage('gesture')}
                  style={[
                    styles.offlinePillBtn,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.offlinePillText, { color: theme.textPrimary }]}>
                    Skip for now (Keep local only)
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.privacyFooter, { color: theme.textSecondary }]}>
                Private local tracking • Syncs only what you choose to share
              </Text>
            </View>
          </View>
        ) : stage === 'profile' ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.authScroll}
          >
            <View style={{ marginHorizontal: -18, marginTop: -12, marginBottom: 4 }}>
              <PaymentHeroAnimation theme={theme} />
            </View>
            <View style={styles.heroWrap}>
              {isReturningUser ? (
                <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
                  UPDATE PROFILE
                </Text>
              ) : null}
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 21, lineHeight: 27 }]}>
                {isReturningUser
                  ? 'Confirm your name & phone number.'
                  : 'Sign in with your mobile number.'}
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

              <PhoneNumberInput
                theme={theme}
                label="MOBILE NUMBER *"
                countryCode={countryCode}
                onChangeCountryCode={setCountryCode}
                phone={userPhone}
                onChangePhone={setUserPhone}
              />

              {Platform.OS === 'android' && (() => {
                const currentNorm = normalizePhoneE164(userPhone, countryCode);
                const isSimVerified = Boolean(simVerifiedPhone && currentNorm === simVerifiedPhone);
                return (
                  <Pressable
                    disabled={simHintBusy}
                    onPress={async () => {
                      setSimHintBusy(true);
                      try {
                        const picked = await requestPhoneNumberHint();
                        if (picked) {
                          const parsed = splitE164Phone(picked);
                          setCountryCode(parsed.countryCode);
                          setUserPhone(parsed.localDigits);
                          const e164 = normalizePhoneE164(parsed.localDigits, parsed.countryCode);
                          if (e164) setSimVerifiedPhone(e164);
                        } else {
                          setDialog({
                            visible: true,
                            title: 'SIM Number Picker',
                            message:
                              'No SIM number was selected. You can tap the button again or enter your mobile number manually.',
                            tone: 'default',
                            confirmLabel: 'OK',
                          });
                        }
                      } finally {
                        setSimHintBusy(false);
                      }
                    }}
                    style={[
                      styles.offlinePillBtn,
                      {
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        backgroundColor: isSimVerified ? `${theme.income}18` : theme.bgSubtle,
                        borderColor: isSimVerified ? theme.income : theme.mainComp,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isSimVerified ? 'checkmark-circle' : 'shield-checkmark-outline'}
                      size={17}
                      color={isSimVerified ? theme.income : theme.mainComp}
                    />
                    <Text
                      style={[
                        styles.offlinePillText,
                        { color: isSimVerified ? theme.income : theme.mainComp },
                      ]}
                    >
                      {simHintBusy
                        ? 'Checking SIM...'
                        : isSimVerified
                        ? 'SIM Verified (Google Play Services)'
                        : 'Verify with SIM (No SMS needed)'}
                    </Text>
                  </Pressable>
                );
              })()}

              <Pressable
                onPress={async () => {
                  const trimmedName = userName.trim();
                  if (!trimmedName) {
                    setDialog({
                      visible: true,
                      title: 'Name Required',
                      message: 'Please enter your name before continuing.',
                      tone: 'danger',
                      confirmLabel: 'OK',
                    });
                    return;
                  }
                  let finalCountryCode = countryCode;
                  let finalLocalPhone = userPhone;
                  let verifiedFlag = Boolean(
                    simVerifiedPhone &&
                      normalizePhoneE164(userPhone, countryCode) === simVerifiedPhone
                  );

                  if (Platform.OS === 'android' && !verifiedFlag) {
                    setSimHintBusy(true);
                    try {
                      const picked = await requestPhoneNumberHint();
                      if (picked) {
                        const parsed = splitE164Phone(picked);
                        finalCountryCode = parsed.countryCode;
                        finalLocalPhone = parsed.localDigits;
                        setCountryCode(parsed.countryCode);
                        setUserPhone(parsed.localDigits);
                        const e164 = normalizePhoneE164(parsed.localDigits, parsed.countryCode);
                        if (e164) {
                          setSimVerifiedPhone(e164);
                          verifiedFlag = true;
                        }
                      }
                    } finally {
                      setSimHintBusy(false);
                    }
                  }

                  const cleanPhone = normalizePhoneE164(finalLocalPhone, finalCountryCode);
                  if (!cleanPhone) {
                    const rule = getCountryPhoneOption(finalCountryCode);
                    const digitDesc =
                      rule.minDigits === rule.maxDigits
                        ? `${rule.minDigits}-digit`
                        : `${rule.minDigits}–${rule.maxDigits}-digit`;
                    setDialog({
                      visible: true,
                      title: 'Invalid Mobile Number',
                      message: `Please enter a valid ${digitDesc} mobile number for ${rule.name} (${rule.code}).`,
                      tone: 'danger',
                      confirmLabel: 'OK',
                    });
                    return;
                  }
                  if (Platform.OS === 'android' && !verifiedFlag) {
                    setDialog({
                      visible: true,
                      title: 'Verification Required',
                      message: 'Please select your SIM mobile number in the Google verification sheet to continue.',
                      tone: 'danger',
                      confirmLabel: 'OK',
                    });
                    return;
                  }
                  const fallbackHandle =
                    trimmedName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) ||
                    `u${cleanPhone.slice(-6)}`;
                  if (onSaveProfile) {
                    await updateSettings({ userPhone: cleanPhone, phoneVerified: verifiedFlag });
                    registerTrackerPhoneProfile({
                      phone10: cleanPhone,
                      displayName: trimmedName,
                      userHandle: fallbackHandle,
                      publicCode,
                    }).catch(() => {});
                    await onSaveProfile({
                      ...getProfileData(),
                      userHandle: fallbackHandle,
                      publicCode,
                    });
                  }
                  if (needsIdentityOnly && profileDone) {
                    await finishSetup();
                  } else {
                    setStage('gesture');
                  }
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.mainCompText }]}>
                  Continue →
                </Text>
              </Pressable>

              <Pressable
                disabled={driveBusy}
                onPress={handleGoogleDriveAuth}
                style={{ alignItems: 'center', paddingVertical: 6 }}
              >
                <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: theme.mainComp }}>
                  {driveBusy
                    ? 'Connecting to Google Drive...'
                    : driveUser
                    ? `✓ Google Drive linked (${driveUser.email})`
                    : 'Already have a Google Drive backup? Connect & Restore'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : stage === 'gesture' ? (
          /* STAGE 2: Optional Double Shake & Optional Automation */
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
                  Quick Log &amp; Required Permissions
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  All permissions are required to start Tracker and auto-detect payments reliably.
                </Text>
              </View>

              <View style={styles.options}>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setDoubleShakeOn((v) => !v);
                  }}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: theme.bgCard,
                      borderColor: doubleShakeOn ? theme.mainComp : theme.border,
                      borderWidth: doubleShakeOn ? 2 : 1,
                    },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
                    <Ionicons name="phone-portrait-outline" size={18} color={theme.mainComp} />
                  </View>
                  <View style={styles.optionText}>
                    <View style={styles.optionTop}>
                      <Text style={[styles.optionTitle, { color: theme.textPrimary }]}>
                        Double Shake Quick Log
                      </Text>
                      <View style={[styles.badge, { backgroundColor: theme.bgSubtle }]}>
                        <Text style={[styles.badgeText, { color: theme.mainComp }]}>
                          {doubleShakeOn ? 'On' : 'Off'}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.optionDesc, { color: theme.textSecondary }]}>
                      Shake twice firmly to pop open Quick Log. Can be paused anytime in Settings.
                    </Text>
                  </View>
                </Pressable>
              </View>
            </ScrollView>

            <View style={[styles.footer, { gap: 10 }]}>
              <Pressable
                onPress={async () => {
                  if (onSaveProfile) {
                    await onSaveProfile(getProfileData());
                  }
                  const firstUnresolved = PERMISSION_STEPS.findIndex(
                    (p) => !permStatus[p.key]
                  );
                  if (firstUnresolved === -1) {
                    enterAccountsStage();
                  } else {
                    setDeniedMsg('');
                    setPermStep(firstUnresolved + 1);
                  }
                }}
                style={[styles.continueBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.continueText, { color: theme.mainCompText }]}>
                  Allow Required Permissions →
                </Text>
              </Pressable>
            </View>
          </>
        ) : stage === 'accounts' ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24, gap: 14 }}
          >
            <View style={styles.brandHero}>
              <View style={[styles.logoBox, { backgroundColor: theme.bgSubtle }]}>
                <Ionicons name="wallet-outline" size={26} color={theme.mainComp} />
              </View>
              <Text style={[styles.brandHeading, { color: theme.textPrimary, fontSize: 22 }]}>
                Verify Accounts &amp; Cash
              </Text>
              <Text style={[styles.brandSub, { color: theme.textSecondary }]}>
                Confirm your bank account numbers, recent balances, and available cash for exact tracking.
              </Text>
            </View>

            <View
              style={[
                styles.authCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border, borderWidth: 1, padding: 16, gap: 12 },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 13, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                  Bank Accounts
                </Text>
                <Pressable
                  onPress={() =>
                    setDiscoveredAccounts((prev) => [
                      ...prev,
                      {
                        key: `manual-${Date.now()}-${prev.length}`,
                        bankName: '',
                        maskedLast4: '',
                        balanceText: '',
                        confirmed: true,
                      },
                    ])
                  }
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 10,
                    backgroundColor: theme.bgSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, fontFamily: FONTS.extraBold, color: theme.mainComp }}>
                    + Add Bank
                  </Text>
                </Pressable>
              </View>

              {scanningAccounts ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }}>
                  <ActivityIndicator size="small" color={theme.mainComp} />
                  <Text style={{ fontSize: 12, fontFamily: FONTS.medium, color: theme.textSecondary }}>
                    Checking recent bank SMS for accounts &amp; balances...
                  </Text>
                </View>
              ) : discoveredAccounts.length === 0 ? (
                <Text style={{ fontSize: 12, fontFamily: FONTS.medium, color: theme.textSecondary, lineHeight: 17 }}>
                  No bank accounts detected in your recent SMS. Tap &ldquo;+ Add Bank&rdquo; above to add your bank account manually.
                </Text>
              ) : (
                discoveredAccounts.map((acc) => (
                  <View
                    key={acc.key}
                    style={{
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: acc.confirmed ? theme.mainComp : theme.border,
                      backgroundColor: theme.bgSubtle,
                      padding: 12,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 11, fontFamily: FONTS.bold, color: theme.textSecondary }}>
                        Is this account number &amp; balance correct?
                      </Text>
                      <Pressable
                        onPress={() =>
                          setDiscoveredAccounts((prev) =>
                            prev.map((item) =>
                              item.key === acc.key ? { ...item, confirmed: !item.confirmed } : item
                            )
                          )
                        }
                        hitSlop={8}
                      >
                        <Ionicons
                          name={acc.confirmed ? 'checkmark-circle' : 'ellipse-outline'}
                          size={22}
                          color={acc.confirmed ? theme.mainComp : theme.textSecondary}
                        />
                      </Pressable>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TextInput
                        value={acc.bankName}
                        onChangeText={(val) =>
                          setDiscoveredAccounts((prev) =>
                            prev.map((item) => (item.key === acc.key ? { ...item, bankName: val } : item))
                          )
                        }
                        placeholder="Bank (e.g. HDFC)"
                        placeholderTextColor={theme.textSecondary}
                        style={{
                          flex: 1,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: theme.border,
                          backgroundColor: theme.bgCard,
                          color: theme.textPrimary,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          fontSize: 13,
                          fontFamily: FONTS.bold,
                        }}
                      />
                      <TextInput
                        value={acc.maskedLast4}
                        onChangeText={(val) =>
                          setDiscoveredAccounts((prev) =>
                            prev.map((item) =>
                              item.key === acc.key
                                ? { ...item, maskedLast4: val.replace(/\D/g, '').slice(0, 4) }
                                : item
                            )
                          )
                        }
                        placeholder="Last 4 digits"
                        placeholderTextColor={theme.textSecondary}
                        keyboardType="number-pad"
                        maxLength={4}
                        style={{
                          width: 105,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: theme.border,
                          backgroundColor: theme.bgCard,
                          color: theme.textPrimary,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          fontSize: 13,
                          fontFamily: FONTS.bold,
                        }}
                      />
                    </View>

                    <TextInput
                      value={acc.balanceText}
                      onChangeText={(val) =>
                        setDiscoveredAccounts((prev) =>
                          prev.map((item) =>
                            item.key === acc.key ? { ...item, balanceText: sanitizeAmountInput(val) } : item
                          )
                        )
                      }
                      placeholder="Current balance (₹)"
                      placeholderTextColor={theme.textSecondary}
                      keyboardType="decimal-pad"
                      style={{
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: theme.border,
                        backgroundColor: theme.bgCard,
                        color: theme.textPrimary,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        fontSize: 13,
                        fontFamily: FONTS.bold,
                      }}
                    />
                  </View>
                ))
              )}
            </View>

            <View
              style={[
                styles.authCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border, borderWidth: 1, padding: 16, gap: 8 },
              ]}
            >
              <Text style={{ fontSize: 13, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                Available Cash in Hand (₹)
              </Text>
              <TextInput
                value={cashBalanceText}
                onChangeText={(val) => setCashBalanceText(sanitizeAmountInput(val))}
                placeholder="e.g. 1500"
                placeholderTextColor={theme.textSecondary}
                keyboardType="decimal-pad"
                style={[
                  styles.bigInput,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.bgSubtle,
                    color: theme.textPrimary,
                  },
                ]}
              />
            </View>

            <View
              style={[
                styles.warningBox,
                { backgroundColor: theme.bgSubtle, borderColor: theme.income, marginTop: 0 },
              ]}
            >
              <Ionicons name="shield-checkmark" size={20} color={theme.income} />
              <Text style={[styles.warningText, { color: theme.textPrimary }]}>
                Safe &amp; Secure: This is only for exact tracking and stays strictly on your mobile device. We never have access to your numbers, bank accounts, or SMS messages.
              </Text>
            </View>

            <View style={styles.footer}>
              <Pressable
                onPress={saveConfirmedAccountsAndNext}
                disabled={savingAccounts}
                style={[styles.continueBtn, { backgroundColor: theme.mainComp, opacity: savingAccounts ? 0.6 : 1 }]}
              >
                <Text style={[styles.continueText, { color: theme.mainCompText }]}>
                  {savingAccounts ? 'Saving...' : 'Confirm & Continue →'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : stage === 'salary' ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24, gap: 14 }}
          >
            <View style={styles.brandHero}>
              <View style={[styles.logoBox, { backgroundColor: theme.bgSubtle }]}>
                <Ionicons name="pie-chart-outline" size={26} color={theme.mainComp} />
              </View>
              <Text style={[styles.brandHeading, { color: theme.textPrimary, fontSize: 22 }]}>
                Plan Your Salary
              </Text>
              <Text style={[styles.brandSub, { color: theme.textSecondary }]}>
                Set your monthly salary and split ratio so Tracker calculates your safe-to-spend limit automatically.
              </Text>
            </View>

            <View
              style={[
                styles.authCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border, borderWidth: 1, padding: 16, gap: 12 },
              ]}
            >
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text numberOfLines={1} style={[styles.label, { color: theme.textSecondary }]}>
                    INCOME (₹)
                  </Text>
                  <TextInput
                    value={salaryInput}
                    onChangeText={(v) => setSalaryInput(sanitizeAmountInput(v))}
                    keyboardType="decimal-pad"
                    placeholder="e.g. 40000"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.bigInput,
                      { height: 44, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                </View>
                <View style={[styles.field, { width: 100 }]}>
                  <Text numberOfLines={1} style={[styles.label, { color: theme.textSecondary }]}>
                    PAYDAY (1-31)
                  </Text>
                  <TextInput
                    value={salaryPayday}
                    onChangeText={(v) => setSalaryPayday(v.replace(/\D+/g, '').slice(0, 2))}
                    keyboardType="number-pad"
                    placeholder="1"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.bigInput,
                      { height: 44, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary, textAlign: 'center' },
                    ]}
                  />
                </View>
              </View>

              <Text style={[styles.label, { color: theme.textSecondary, marginTop: 2 }]}>
                CHOOSE SALARY RATIO
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['50_30_20', '60_20_20', 'custom'] as BudgetTemplateId[]).map((tplId) => {
                  const active = salaryTemplateId === tplId;
                  const tpl = BUDGET_TEMPLATES[tplId];
                  return (
                    <Pressable
                      key={tplId}
                      onPress={() => {
                        setSalaryTemplateId(tplId);
                        if (tplId !== 'custom') {
                          setNeedsPctText(String(tpl.needsPct));
                          setWantsPctText(String(tpl.wantsPct));
                          setSavingsPctText(String(tpl.savingsPct));
                        }
                      }}
                      style={[
                        styles.presetBtn,
                        {
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.presetText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {tplId === '50_30_20' ? '50/30/20' : tplId === '60_20_20' ? '60/20/20' : 'Custom'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {salaryTemplateId === 'custom' && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[
                    { label: 'Needs %', val: needsPctText, set: setNeedsPctText },
                    { label: 'Wants %', val: wantsPctText, set: setWantsPctText },
                    { label: 'Savings %', val: savingsPctText, set: setSavingsPctText },
                  ].map((pct) => (
                    <View key={pct.label} style={{ flex: 1, gap: 4 }}>
                      <Text style={[styles.label, { color: theme.textSecondary }]}>{pct.label}</Text>
                      <TextInput
                        value={pct.val}
                        onChangeText={(v) => pct.set(v.replace(/\D+/g, '').slice(0, 3))}
                        keyboardType="number-pad"
                        style={[
                          styles.bigInput,
                          {
                            backgroundColor: theme.bgSubtle,
                            borderColor: theme.border,
                            color: theme.textPrimary,
                            textAlign: 'center',
                          },
                        ]}
                      />
                    </View>
                  ))}
                </View>
              )}

              {(() => {
                const sVal = parseFloat(salaryInput.replace(/,/g, '')) || 0;
                const nPct = parseFloat(needsPctText) || 0;
                const wPct = parseFloat(wantsPctText) || 0;
                const svPct = parseFloat(savingsPctText) || 0;
                return (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    {[
                      { label: `Needs (${nPct}%)`, amt: Math.round((sVal * nPct) / 100) },
                      { label: `Wants (${wPct}%)`, amt: Math.round((sVal * wPct) / 100) },
                      { label: `Savings (${svPct}%)`, amt: Math.round((sVal * svPct) / 100) },
                    ].map((box) => (
                      <View
                        key={box.label}
                        style={{
                          flex: 1,
                          borderRadius: 12,
                          backgroundColor: theme.bgSubtle,
                          padding: 10,
                          alignItems: 'center',
                          gap: 2,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontFamily: FONTS.bold, color: theme.textSecondary }}>
                          {box.label}
                        </Text>
                        <Text style={{ fontSize: 13, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                          ₹{box.amt.toLocaleString('en-IN')}
                        </Text>
                      </View>
                    ))}
                  </View>
                );
              })()}
            </View>

            <View style={styles.footer}>
              <Pressable
                onPress={saveSalaryAndNext}
                disabled={savingSalaryPlan}
                style={[styles.continueBtn, { backgroundColor: theme.mainComp, opacity: savingSalaryPlan ? 0.6 : 1 }]}
              >
                <Text style={[styles.continueText, { color: theme.mainCompText }]}>
                  {savingSalaryPlan ? 'Saving Plan...' : 'Save Salary Plan & Continue →'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24, gap: 14 }}
          >
            <View style={styles.brandHero}>
              <View style={[styles.logoBox, { backgroundColor: theme.bgSubtle }]}>
                <Ionicons name="calendar-outline" size={26} color={theme.mainComp} />
              </View>
              <Text style={[styles.brandHeading, { color: theme.textPrimary, fontSize: 22 }]}>
                Fixed Expenses &amp; Savings
              </Text>
              <Text style={[styles.brandSub, { color: theme.textSecondary }]}>
                Add recurring monthly bills like Rent or Food and monthly savings like SIPs.
              </Text>
            </View>

            <View
              style={[
                styles.authCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border, borderWidth: 1, padding: 16, gap: 12 },
              ]}
            >
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['expense', 'saving'] as const).map((k) => {
                  const active = fixedDraftKind === k;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => setFixedDraftKind(k)}
                      style={[
                        styles.presetBtn,
                        {
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.presetText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {k === 'expense' ? 'Fixed Expense' : 'Monthly Saving / SIP'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {(fixedDraftKind === 'expense'
                  ? ['Rent', 'Food / Mess', 'Electricity', 'WiFi / Mobile', 'EMI']
                  : ['Mutual Fund SIP', 'Emergency Fund', 'PPF / RD']
                ).map((preset) => (
                  <Pressable
                    key={preset}
                    onPress={() => setFixedDraftTitle(preset)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                      backgroundColor: theme.bgSubtle,
                      borderWidth: 1,
                      borderColor: theme.border,
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontFamily: FONTS.bold, color: theme.textPrimary }}>
                      + {preset}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <TextInput
                value={fixedDraftTitle}
                onChangeText={setFixedDraftTitle}
                placeholder={fixedDraftKind === 'expense' ? 'e.g. House Rent' : 'e.g. SIP'}
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.bigInput,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={fixedDraftAmount}
                  onChangeText={(v) => setFixedDraftAmount(sanitizeAmountInput(v))}
                  keyboardType="decimal-pad"
                  placeholder="Amount (₹)"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.bigInput,
                    { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                />
                <TextInput
                  value={fixedDraftDay}
                  onChangeText={(v) => setFixedDraftDay(v.replace(/\D+/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="Day (1-31)"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.bigInput,
                    { width: 105, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary, textAlign: 'center' },
                  ]}
                />
              </View>

              <Pressable
                onPress={() => {
                  const title = fixedDraftTitle.trim();
                  const amt = parseFloat(fixedDraftAmount.replace(/,/g, '')) || 0;
                  const due = clampPaydayDay(parseInt(fixedDraftDay, 10) || 5);
                  if (!title || amt <= 0) {
                    setDialog({
                      visible: true,
                      title: 'Enter Title & Amount',
                      message: 'Please enter a valid item name and amount greater than 0.',
                      tone: 'danger',
                      confirmLabel: 'OK',
                    });
                    return;
                  }
                  setFixedItems((prev) => [
                    ...prev,
                    { id: `${Date.now()}-${prev.length}`, kind: fixedDraftKind, title, amount: amt, dueDay: due },
                  ]);
                  setFixedDraftTitle('');
                  setFixedDraftAmount('');
                }}
                style={[styles.presetBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.presetText, { color: theme.mainComp }]}>+ Add to Monthly Plan</Text>
              </Pressable>

              {fixedItems.length > 0 && (
                <View style={{ gap: 8, marginTop: 4 }}>
                  {fixedItems.map((item) => (
                    <View
                      key={item.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: theme.bgSubtle,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View>
                        <Text style={{ fontSize: 13, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                          {item.title}
                        </Text>
                        <Text style={{ fontSize: 11, fontFamily: FONTS.medium, color: theme.textSecondary }}>
                          {item.kind === 'saving' ? 'Saving / SIP' : 'Fixed Expense'} • Day {item.dueDay}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Text style={{ fontSize: 13, fontFamily: FONTS.extraBold, color: theme.mainComp }}>
                          ₹{item.amount.toLocaleString('en-IN')}
                        </Text>
                        <Pressable
                          onPress={() => setFixedItems((prev) => prev.filter((x) => x.id !== item.id))}
                          hitSlop={8}
                        >
                          <Ionicons name="trash-outline" size={16} color={theme.expense} />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.footer}>
              <Pressable
                onPress={saveFixedItemsAndFinish}
                disabled={savingFixedItems}
                style={[styles.continueBtn, { backgroundColor: theme.mainComp, opacity: savingFixedItems ? 0.6 : 1 }]}
              >
                <Text style={[styles.continueText, { color: theme.mainCompText }]}>
                  {savingFixedItems ? 'Finishing Setup...' : 'Finish Setup →'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => finishSetup()}
                style={[
                  styles.offlinePillBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border, marginTop: 8 },
                ]}
              >
                <Text style={[styles.offlinePillText, { color: theme.textPrimary }]}>
                  Skip &amp; Go to Home
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        )}
      </Animated.View>

      {/* Optional Permission Prompt */}
      <Modal
        visible={currentPerm !== null}
        transparent
        animationType="fade"
        onRequestClose={handleSkipCurrent}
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
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9.5,
    fontSize: 14,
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
