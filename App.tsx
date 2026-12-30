import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  ToastAndroid,
  UIManager,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { PlayfairDisplay_800ExtraBold } from '@expo-google-fonts/playfair-display';
import {
  addCategory,
  addKhataEntry,
  addKhataPerson,
  addPendingTransaction,
  addRecurringBill,
  addSavingsGoal,
  addTransaction,
  applyIpoMandate,
  approvePendingTransaction,
  archiveAccount,
  buyInvestmentLot,
  clearAllTransactions,
  contributeToSavingsGoal,
  convertTransactionToSplit,
  createAccount,
  createSplitGroup,
  deleteKhataPerson,
  deleteSplitGroup,
  deleteTransaction,
  dismissPendingTransaction,
  getAccounts,
  getAllAccounts,
  getCategories,
  getInvestmentPortfolio,
  getKhataEntries,
  getKhataPeople,
  getMerchantRules,
  getOpenObligationsForPerson,
  getPendingTransactions,
  getRecurringBills,
  getSalaryPlan,
  getSavingsGoals,
  getSettings,
  getSplitGroups,
  getTransactions,
  getWorkspaces,
  initDatabase,
  reconcileAccountBalance,
  recordSplitExpense,
  resetAllLocalUserData,
  restoreDismissedPendingTransaction,
  saveMerchantRule,
  saveSalaryPlan,
  sellInvestmentUnits,
  toggleRecurringBillPaid,
  transferBetweenAccounts,
  transferBrokerCash,
  updateIpoAllotment,
  updateSettings,
  updateTransaction,
  upsertDiscoveredAccount,
} from './src/db/database';
import {
  discoverAccountsFromMessages,
  extractAvailableBalancePaise,
  extractBankAccountHint,
  isBlockedMoneyHold,
} from './src/domain/bankBalanceParser';
import { resolveAutoCategoryMatch } from './src/utils/categoryMatcher';
import { generatePublicCode } from './src/domain/identity';
import { formatPhoneDisplay } from './src/domain/phone';
import { DARK_THEME, LIGHT_THEME } from './src/theme/colors';
import { FONTS } from './src/theme/fonts';
import {
  Account,
  AppSettings,
  Category,
  EntryType,
  InvestmentDisposal,
  InvestmentLot,
  InvestmentMandate,
  KhataPerson,
  PendingTransaction,
  RecurringBill,
  SavingsGoal,
  ScreenTab,
  SplitGroup,
  Transaction,
  Workspace,
} from './src/types';
import {
  classifyTransactionPlanBucket,
  getSalaryCycleRange,
  matchDebitToPlannedBill,
  type PlanBucketType,
  type SalaryPlanConfig,
} from './src/domain/salaryPlan';
import { getSpendingContributionPaise } from './src/domain/financialSummary';
import { useDoubleShake } from './src/hooks/useDoubleShake';
import {
  canDrawOverlays,
  clearAutoTrackCache,
  consumePendingQuickTransactions,
  getShakeSensitivity,
  hasSmsPermissions,
  isNotificationListenerEnabled,
  scanRecentBankAccountSms,
  scanRecentPaymentSms,
  ShakeSensitivity,
  startNativeGestureService,
  stopNativeGestureService,
  syncOverlayConfig,
  syncPendingCount,
} from './src/native/tackerGesture';
import { autoBackupIfSignedIn, backupToGoogleDrive, signOutGoogleDrive } from './src/services/googleDriveBackup';
import { GestureGateScreen } from './src/screens/GestureGateScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { PendingScreen } from './src/screens/PendingScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { AutomationSettingsScreen } from './src/screens/AutomationSettingsScreen';
import { AccountsScreen } from './src/screens/AccountsScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { KhataScreen } from './src/screens/KhataScreen';
import { InvestmentsScreen } from './src/screens/InvestmentsScreen';
import { AddTransactionScreen } from './src/screens/AddTransactionScreen';
import { CategoryTransactionsScreen } from './src/screens/CategoryTransactionsScreen';
import { QuickAddModal } from './src/components/QuickAddModal';
import { NewCategoryModal } from './src/components/NewCategoryModal';
import { ShortcutPopupModal } from './src/components/ShortcutPopupModal';
import { EditRemarkModal } from './src/components/EditRemarkModal';
import { ThemedDialogModal, ThemedDialogState } from './src/components/ThemedDialogModal';
import { PinLockModal } from './src/components/PinLockModal';
import { t } from './src/localisation/translations';

function TackerAppContent() {
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    PlayfairDisplay_800ExtraBold,
  });

  const [ready, setReady] = useState(false);
  const dbReadyRef = useRef(false);
  const [activeTab, setActiveTab] = useState<ScreenTab>('home');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedPlanBucket, setSelectedPlanBucket] = useState<PlanBucketType | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  const [settings, setSettings] = useState<AppSettings>({
    themeMode: 'light',
    userName: '',
    monthlyBudget: 0,
    currency: '₹',
    gestureEnabled: false,
    gestureType: 'all',
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [allExpenseTxns, setAllExpenseTxns] = useState<Transaction[]>([]);
  const [pendingTransactions, setPendingTransactions] = useState<PendingTransaction[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [allAccounts, setAllAccounts] = useState<Account[]>([]);
  const [salaryPlan, setSalaryPlan] = useState<SalaryPlanConfig | null>(null);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);
  const [khataPeople, setKhataPeople] = useState<KhataPerson[]>([]);
  const [splitGroups, setSplitGroups] = useState<SplitGroup[]>([]);
  const [invMandates, setInvMandates] = useState<InvestmentMandate[]>([]);
  const [invLots, setInvLots] = useState<InvestmentLot[]>([]);
  const [invDisposals, setInvDisposals] = useState<InvestmentDisposal[]>([]);
  const [brokerCashPaise, setBrokerCashPaise] = useState(0);
  const [brokerCashByBroker, setBrokerCashByBroker] = useState<Record<string, number>>({});
  const [appLocked, setAppLocked] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [permsGranted, setPermsGranted] = useState(Platform.OS !== 'android');
  const [shakeSensitivity, setShakeSensitivityState] = useState<ShakeSensitivity>('medium');
  const [automationOpen, setAutomationOpen] = useState(false);

  const checkAllPermissions = useCallback(async () => {
    if (Platform.OS !== 'android') {
      setOverlayGranted(false);
      setPermsGranted(true);
      return true;
    }
    const [o, s, n] = await Promise.all([
      canDrawOverlays(),
      hasSmsPermissions(),
      isNotificationListenerEnabled(),
    ]);
    setOverlayGranted(o);
    const ok = o && s && n;
    setPermsGranted(ok);
    return ok;
  }, []);

  const [addVisible, setAddVisible] = useState(false);
  const [addInitialType, setAddInitialType] = useState<EntryType>('expense');
  const [newCatVisible, setNewCatVisible] = useState(false);
  const [shortcutVisible, setShortcutVisible] = useState(false);
  const [editingTxn, setEditingTxn] = useState<Transaction | null>(null);
  const [dialog, setDialog] = useState<ThemedDialogState>({
    visible: false,
    title: '',
    message: '',
  });

  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef<any>(null);
  const tabFade = useRef(new Animated.Value(1)).current;
  const tabSlide = useRef(new Animated.Value(0)).current;
  const fabScale = useRef(new Animated.Value(1)).current;

  const theme = settings.themeMode === 'dark' ? DARK_THEME : LIGHT_THEME;

  const shakeEnabled =
    ready &&
    settings.gestureEnabled &&
    !shortcutVisible &&
    !addVisible &&
    !newCatVisible;

  useDoubleShake({
    enabled: shakeEnabled,
    sensitivity: shakeSensitivity,
    onDoubleShake: () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setShortcutVisible(true);
    },
  });

  const refreshData = useCallback(async () => {
    try {
      await scanRecentPaymentSms();
      const pending = await consumePendingQuickTransactions();
      if (pending.length > 0) {
        const [catsForMatch, learnedRules] = await Promise.all([
          getCategories(),
          getMerchantRules(),
        ]);
        for (const item of pending) {
          if (item.amount > 0) {
            const rawText = `${item.note ?? ''} ${item.merchantHint ?? ''}`;
            if (isBlockedMoneyHold(rawText)) {
              // Blocked mandate/IPO hold is not a debit yet; skip until actual debit SMS arrives
              continue;
            }
            const eventCreatedAt =
              typeof item.eventTimeMs === 'number' && item.eventTimeMs > 0
                ? new Date(item.eventTimeMs).toISOString()
                : undefined;
            if (item.type === 'income') {
              await addPendingTransaction({
                amount: item.amount,
                direction: 'credit',
                source: 'sms',
                paymentMode: item.paymentMode || 'UPI',
                note: item.note || 'Incoming Credit',
                merchantHint: item.merchantHint ?? '',
                date: item.date,
                createdAt: eventCreatedAt,
              });
            } else if (item.categoryId && item.categoryId > 0) {
              await addTransaction({
                amount: item.amount,
                type: item.type || 'expense',
                categoryId: item.categoryId,
                paymentMode: item.paymentMode || 'UPI',
                note: item.note || 'Quick Log',
                date: item.date,
                createdAt: eventCreatedAt,
              });
            } else {
              const match = resolveAutoCategoryMatch(
                item.merchantHint ?? '',
                item.note ?? '',
                catsForMatch,
                learnedRules
              );
              if (match.matched && match.categoryId) {
                await addTransaction({
                  amount: item.amount,
                  type: 'expense',
                  categoryId: match.categoryId,
                  paymentMode: item.paymentMode || 'UPI',
                  note: item.note || 'Auto-logged',
                  date: item.date,
                  createdAt: eventCreatedAt,
                });
              } else {
                await addPendingTransaction({
                  amount: item.amount,
                  direction: 'debit',
                  source: 'sms',
                  paymentMode: item.paymentMode || 'UPI',
                  note: item.note || 'Unknown Merchant',
                  merchantHint: item.merchantHint ?? '',
                  date: item.date,
                  createdAt: eventCreatedAt,
                });
              }
              // Auto-reconcile confirmed bank balance if Avl Bal is present in SMS
              try {
                const wsCfg = await getSettings();
                const wsId = wsCfg.activeWorkspaceId ?? 1;
                const combined = `${item.note ?? ''} ${item.merchantHint ?? ''}`;
                const balPaise = extractAvailableBalancePaise(combined);
                const bankHint = extractBankAccountHint(combined);
                if (balPaise !== null && bankHint) {
                  await upsertDiscoveredAccount({
                    workspaceId: wsId,
                    bankName: bankHint.bankName,
                    maskedLast4: bankHint.maskedLast4,
                    balancePaise: balPaise,
                  });
                }
              } catch {
                // Balance reconciliation must never block capture
              }
              // Auto-track matching planned monthly expense or SIP/saving
              try {
                const wsCfg = await getSettings();
                const wsId = wsCfg.activeWorkspaceId ?? 1;
                const currentBills = await getRecurringBills(wsId);
                const d = item.date ? new Date(item.date) : new Date();
                const cycleKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                const matchedBill = matchDebitToPlannedBill({
                  amountPaise: Math.round((Number(item.amount) || 0) * 100),
                  merchantHint: item.merchantHint ?? '',
                  note: item.note ?? '',
                  bills: currentBills,
                  cycleKey,
                });
                if (matchedBill) {
                  await toggleRecurringBillPaid(matchedBill.id, cycleKey, true);
                }
              } catch {
                // Planned item auto-match must never fail transaction capture
              }
            }
          }
        }
        autoBackupIfSignedIn();
      }
    } catch {
      // Automation capture errors must never block loading local database & dashboard
    }
    const cfgPre = await getSettings();
    const wsListAll = await getWorkspaces();
    const personalWs = wsListAll.find((w) => w.type === 'personal') ?? wsListAll[0];
    const activeWsId = personalWs?.id ?? 1;
    const [cats, txns, allTxns, pendings, cfg, accList, allAccList, planCfg, goalsList, billsList, peopleList, groupsList, portfolio] =
      await Promise.all([
        getCategories(),
        getTransactions(activeWsId),
        getTransactions(),
        getPendingTransactions(),
        getSettings(),
        getAccounts(activeWsId),
        getAllAccounts(),
        getSalaryPlan(activeWsId),
        getSavingsGoals(activeWsId),
        getRecurringBills(activeWsId),
        getKhataPeople(activeWsId),
        getSplitGroups(activeWsId),
        getInvestmentPortfolio(activeWsId),
      ]);
    setCategories(cats);
    setTransactions(txns);
    setAllTransactions(allTxns);
    setAllExpenseTxns(allTxns.filter((t) => t.type === 'expense' && t.entryKind !== 'refund'));
    setPendingTransactions(pendings);
    let persistedCode = cfg.publicCode ?? '';
    if (!persistedCode) {
      persistedCode = generatePublicCode();
      await updateSettings({ publicCode: persistedCode });
    }
    setSettings({
      ...cfg,
      publicCode: persistedCode,
      activeWorkspaceId: activeWsId,
      workspaceMode: 'personal',
    });
    setWorkspaces(wsListAll.filter((w) => w.type === 'personal'));
    setAccounts(accList);
    setAllAccounts(allAccList);
    setSalaryPlan(planCfg);
    setSavingsGoals(goalsList);
    setRecurringBills(billsList);
    setKhataPeople(peopleList);
    setSplitGroups(groupsList);
    setInvMandates(portfolio.mandates);
    setInvLots(portfolio.lots);
    setBrokerCashPaise(portfolio.brokerCashPaise);
    setBrokerCashByBroker(portfolio.brokerCashByBroker);
    setInvDisposals(portfolio.disposals);
    syncOverlayConfig(cfg.themeMode === 'dark', cats);
    syncPendingCount(pendings.length);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await initDatabase();
        dbReadyRef.current = true;
        const [sens, cfgInit] = await Promise.all([
          getShakeSensitivity(),
          getSettings(),
          refreshData(),
          checkAllPermissions(),
        ]);
        setShakeSensitivityState(sens);
        if (cfgInit.appPinHash) {
          setAppLocked(true);
        }

        const initialUrl = await Linking.getInitialURL();
        if (initialUrl && initialUrl.includes('quick-log')) {
          setShortcutVisible(true);
        } else if (initialUrl && initialUrl.includes('pending')) {
          setActiveTab('pending');
        }
      } catch {
        // Ensure app never stays stuck on loading spinner
      } finally {
        setReady(true);
      }
    })();

    const sub = Linking.addEventListener('url', (event) => {
      if (event.url.includes('quick-log')) {
        setShortcutVisible(true);
      } else if (event.url.includes('pending')) {
        setActiveTab('pending');
      }
    });
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && dbReadyRef.current) {
        scrollViewRef.current?.scrollTo({ y: 0, animated: false });
        scrollY.setValue(0);
        setIsScrolled(false);
        refreshData();
        checkAllPermissions();
      }
    });
    const paySub = DeviceEventEmitter.addListener('TackerPaymentQueued', () => {
      if (dbReadyRef.current) {
        refreshData();
        checkAllPermissions();
      }
    });
    return () => {
      sub.remove();
      appSub.remove();
      paySub.remove();
    };
  }, [refreshData, checkAllPermissions]);

  useEffect(() => {
    if (!ready) return;
    if (settings.gestureEnabled && overlayGranted) {
      startNativeGestureService('shake');
    } else {
      stopNativeGestureService();
    }
  }, [ready, settings.gestureEnabled, overlayGranted]);

  const toggleTheme = async () => {
    const nextMode = settings.themeMode === 'light' ? 'dark' : 'light';
    setSettings((prev) => ({ ...prev, themeMode: nextMode }));
    await updateSettings({ themeMode: nextMode });
    syncOverlayConfig(nextMode === 'dark', categories);
  };

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    await updateSettings(partial);
  };

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const drawerAnim = useRef(new Animated.Value(0)).current;
  const [pendingSalaryPrefill, setPendingSalaryPrefill] = useState<number | null>(null);
  const [splitTargetTxn, setSplitTargetTxn] = useState<Transaction | null>(null);

  const openSidebar = useCallback(() => {
    setSidebarOpen(true);
    drawerAnim.setValue(0);
    Animated.spring(drawerAnim, {
      toValue: 1,
      friction: 9,
      tension: 65,
      useNativeDriver: true,
    }).start();
  }, [drawerAnim]);

  const closeSidebar = useCallback(() => {
    Animated.timing(drawerAnim, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => setSidebarOpen(false));
  }, [drawerAnim]);
  const tabHistoryRef = useRef<ScreenTab[]>(['home']);
  const lastBackPressRef = useRef<number>(0);

  const switchTab = useCallback((tab: ScreenTab, pushHistory = true) => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    scrollY.setValue(0);
    setIsScrolled(false);
    if (tab !== 'settings') setAutomationOpen(false);
    if (tab === activeTab) return;
    if (pushHistory) {
      if (tab === 'home') {
        tabHistoryRef.current = ['home'];
      } else {
        const cur = tabHistoryRef.current;
        if (cur[cur.length - 1] !== tab) {
          tabHistoryRef.current = [...cur, tab];
        }
      }
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setActiveTab(tab);
    tabFade.setValue(0.35);
    tabSlide.setValue(10);
    Animated.parallel([
      Animated.timing(tabFade, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(tabSlide, {
        toValue: 0,
        friction: 8,
        tension: 75,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeTab, scrollY, tabFade, tabSlide]);

  const openCategoryTransactions = useCallback(
    (categoryId: number) => {
      setSelectedCategoryId(categoryId);
      switchTab('category_transactions');
    },
    [switchTab]
  );

  const openPlanBucketTransactions = useCallback(
    (bucket: PlanBucketType) => {
      setSelectedPlanBucket(bucket);
      switchTab('plan_bucket_transactions');
    },
    [switchTab]
  );

  const goBack = useCallback(() => {
    if (tabHistoryRef.current.length > 1) {
      const nextHist = tabHistoryRef.current.slice(0, -1);
      tabHistoryRef.current = nextHist;
      const prevTab = nextHist[nextHist.length - 1] ?? 'home';
      switchTab(prevTab, false);
      return true;
    }
    if (activeTab !== 'home') {
      tabHistoryRef.current = ['home'];
      switchTab('home', false);
      return true;
    }
    return false;
  }, [activeTab, switchTab]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sidebarOpen) {
        setSidebarOpen(false);
        return true;
      }
      if (editingTxn) {
        setEditingTxn(null);
        return true;
      }
      if (newCatVisible) {
        setNewCatVisible(false);
        return true;
      }
      if (addVisible) {
        setAddVisible(false);
        return true;
      }
      if (shortcutVisible) {
        setShortcutVisible(false);
        return true;
      }
      if (goBack()) {
        return true;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return false; // 2nd back press within 2s exits the app
      }
      lastBackPressRef.current = now;
      ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [
    sidebarOpen,
    editingTxn,
    newCatVisible,
    addVisible,
    shortcutVisible,
    goBack,
  ]);

  const confirmDeleteTransaction = (id: number) => {
    const targetTxn = transactions.find((t) => t.id === id);
    const isSplit = Boolean(targetTxn?.splitExpenseId);
    setDialog({
      visible: true,
      title: isSplit ? 'Delete Split Expense?' : 'Delete Transaction?',
      message: isSplit
        ? 'Deleting this split expense will remove the split record and subtract each friend’s split share from their Khata balance. If repayments exceed other debts, their balance may flip negative.'
        : 'Remove this entry from your offline history?',
      icon: 'trash-outline',
      tone: 'danger',
      cancelLabel: 'Cancel',
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await deleteTransaction(id);
        await refreshData();
        autoBackupIfSignedIn();
      },
    });
  };

  if (!ready || !fontsLoaded) {
    return (
      <View style={[styles.loader, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="large" color={theme.mainComp} />
      </View>
    );
  }

  if (appLocked && settings.appPinHash) {
    return (
      <View style={[styles.root, { backgroundColor: theme.bgCanvas }]}>
        <StatusBar style={settings.themeMode === 'dark' ? 'light' : 'dark'} />
        <PinLockModal
          visible={true}
          theme={theme}
          storedPinHash={settings.appPinHash}
          onUnlock={() => setAppLocked(false)}
        />
      </View>
    );
  }

  if (!settings.profileDone) {
    return (
      <View style={[styles.root, { backgroundColor: theme.bgCanvas }]}>
        <StatusBar style={settings.themeMode === 'dark' ? 'light' : 'dark'} />
        <GestureGateScreen
          theme={theme}
          initialName={settings.userName}
          initialBudget={settings.monthlyBudget}
          initialHandle={settings.userHandle ?? ''}
          initialPublicCode={settings.publicCode ?? ''}
          profileDone={settings.profileDone}
          needsIdentityOnly={false}
          onSaveProfile={async (data) => {
            await handleUpdateSettings({
              userName: data.userName,
              monthlyBudget: data.monthlyBudget,
              userHandle: data.userHandle,
              publicCode: data.publicCode,
              gestureType: data.gestureType,
              workspaceMode: data.workspaceMode,
            });
          }}
          onRestoredFromDrive={async () => {
            await Promise.all([refreshData(), checkAllPermissions()]);
          }}
          onComplete={async (data) => {
            await checkAllPermissions();
            const existingWs = await getWorkspaces();
            const personalWs = existingWs.find((w) => w.type === 'personal') ?? existingWs[0];
            const nextWorkspaceId = personalWs?.id ?? 1;
            await handleUpdateSettings({
              userName: data.userName,
              monthlyBudget: data.monthlyBudget,
              userHandle: data.userHandle,
              publicCode: data.publicCode,
              gestureEnabled: true,
              gestureType: data.gestureType,
              profileDone: true,
              workspaceMode: 'personal',
              activeWorkspaceId: nextWorkspaceId,
            });
            await refreshData();
            autoBackupIfSignedIn();
          }}
        />
      </View>
    );
  }

  const headerHeight = insets.top + 56;

  return (
    <View style={[styles.root, { backgroundColor: theme.bgCanvas }]}>
      <StatusBar style={settings.themeMode === 'dark' ? 'light' : 'dark'} />

      {/* Scrollable Content (scrolls UNDERNEATH the floating blur navbar!) */}
      <Animated.ScrollView
        ref={scrollViewRef}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: false,
            listener: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
              const y = e.nativeEvent.contentOffset.y;
              if (y > 8 && !isScrolled) setIsScrolled(true);
              else if (y <= 8 && isScrolled) setIsScrolled(false);
            },
          }
        )}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: headerHeight + 14,
            paddingBottom: 104 + insets.bottom,
          },
        ]}
      >
        <Animated.View
          style={{
            opacity: tabFade,
            transform: [{ translateY: tabSlide }],
          }}
        >
          {activeTab === 'home' && (
            <HomeScreen
              theme={theme}
              userName={settings.userName}
              currency={settings.currency}
              monthlyBudget={settings.monthlyBudget}
              categories={categories}
              transactions={transactions}
              accounts={accounts}
              pendingCount={pendingTransactions.length}
              scrollY={scrollY}
              onOpenAnalytics={() => switchTab('activity')}
              onOpenCategory={openCategoryTransactions}
              onEditTransaction={setEditingTxn}
              onDeleteTransaction={confirmDeleteTransaction}
              onAddExpense={() => switchTab('add_expense')}
              onAddIncome={() => switchTab('add_income')}
              onOpenAccounts={() => switchTab('accounts')}
              onOpenPlan={() => switchTab('plan')}
              onOpenKhata={() => switchTab('split')}
              onOpenInvest={() => switchTab('investments')}
              investedCostPaise={invLots.reduce((s, l) => s + (l.remainingUnits > 0 ? l.remainingCostPaise : 0), 0)}
              blockedMandatePaise={invMandates.reduce((s, m) => s + (m.status === 'blocked' ? m.blockedPaise : 0), 0)}
              onOpenPending={() => switchTab('pending')}
              onDoubleTapHero={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setShortcutVisible(true);
              }}
            />
          )}

          {(activeTab === 'add_expense' || activeTab === 'add_income') && (
            <View style={styles.paddedScreen}>
              <AddTransactionScreen
                initialType={activeTab === 'add_income' ? 'income' : 'expense'}
                categories={categories}
                accounts={accounts}
                theme={theme}
                currency={settings.currency}
                onCancel={() => goBack()}
                onOpenNewCategory={() => setNewCatVisible(true)}
                onSave={async (data) => {
                  await addTransaction({
                    ...data,
                    workspaceId: settings.activeWorkspaceId ?? 1,
                  });
                  await refreshData();
                  autoBackupIfSignedIn();
                  switchTab('home');
                }}
              />
            </View>
          )}

          {activeTab === 'plan' && (
            <View style={styles.paddedScreen}>
              <PlanScreen
                theme={theme}
                currency={settings.currency}
                workspaceId={settings.activeWorkspaceId ?? 1}
                salaryPlan={salaryPlan}
                goals={savingsGoals}
                bills={recurringBills}
                transactions={transactions}
                categories={categories}
                monthlyBudget={settings.monthlyBudget}
                onSaveMonthlyBudget={async (budget) => {
                  await handleUpdateSettings({ monthlyBudget: budget });
                }}
                initialSalaryRupees={pendingSalaryPrefill}
                onConsumeInitialSalary={() => setPendingSalaryPrefill(null)}
                availableCashPaise={(() => {
                  const liquid = accounts
                    .filter((a) => !a.isArchived && a.kind !== 'credit_card')
                    .reduce((s, a) => s + a.currentBalancePaise, 0);
                  const blocked = invMandates.reduce(
                    (s, m) => s + (m.status === 'blocked' ? m.blockedPaise : 0),
                    0
                  );
                  return liquid > 0 ? Math.max(0, liquid - blocked) : undefined;
                })()}
                onSaveSalaryPlan={async (input) => {
                  await saveSalaryPlan(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onAddGoal={async (input) => {
                  await addSavingsGoal(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onContributeGoal={async (goalId, amt) => {
                  await contributeToSavingsGoal(goalId, amt);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onAddBill={async (input) => {
                  await addRecurringBill(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onToggleBillPaid={async (billId, cycleKey, markPaid) => {
                  await toggleRecurringBillPaid(billId, cycleKey, markPaid);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onOpenBucketTransactions={openPlanBucketTransactions}
                onBack={() => goBack()}
              />
            </View>
          )}

          {(activeTab === 'split' || activeTab === 'khata') && (
            <View style={styles.paddedScreen}>
              <KhataScreen
                mode={activeTab === 'khata' ? 'khata' : 'split'}
                initialSplitTxn={splitTargetTxn}
                onConsumeInitialSplitTxn={() => setSplitTargetTxn(null)}
                theme={theme}
                currency={settings.currency}
                workspaceId={settings.activeWorkspaceId ?? 1}
                userName={settings.userName || 'You'}
                userHandle={settings.userHandle ?? ''}
                publicCode={settings.publicCode ?? ''}
                people={khataPeople}
                groups={splitGroups}
                categories={categories}
                accounts={accounts}
                recentExpenses={transactions.filter(
                  (t) =>
                    t.type === 'expense' &&
                    !t.splitExpenseId &&
                    (t.entryKind ?? 'expense') === 'expense'
                )}
                onLoadEntries={getKhataEntries}
                onAddPerson={async (input) => {
                  const p = await addKhataPerson(input);
                  await refreshData();
                  return p;
                }}
                onAddEntry={async (input) => {
                  await addKhataEntry(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onCreateGroup={async (input) => {
                  const g = await createSplitGroup(input);
                  await refreshData();
                  return g;
                }}
                onRecordSplit={async (input) => {
                  await recordSplitExpense(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onConvertTransactionToSplit={async (input) => {
                  await convertTransactionToSplit(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onDeletePerson={async (personId) => {
                  await deleteKhataPerson(personId, settings.activeWorkspaceId ?? 1);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onDeleteGroup={async (groupId) => {
                  await deleteSplitGroup(groupId, settings.activeWorkspaceId ?? 1);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onUpdateIdentity={async (idInput) => {
                  await handleUpdateSettings({
                    userHandle: idInput.userHandle,
                    publicCode: idInput.publicCode,
                  });
                }}
                onBack={() => goBack()}
              />
            </View>
          )}

          {activeTab === 'accounts' && (
            <View style={styles.paddedScreen}>
              <AccountsScreen
                theme={theme}
                currency={settings.currency}
                workspaceId={settings.activeWorkspaceId ?? 1}
                accounts={accounts}
                onCreateAccount={async (input) => {
                  await createAccount(input);
                  await refreshData();
                }}
                onTransfer={async (input) => {
                  await transferBetweenAccounts(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onArchiveAccount={async (accId) => {
                  await archiveAccount(accId);
                  await refreshData();
                }}
                onReconcileBalance={async (input) => {
                  await reconcileAccountBalance({ ...input, source: 'manual' });
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onScanSmsAccounts={async () => {
                  const smsHistory = await scanRecentBankAccountSms().catch(() => []);
                  const items = [...smsHistory].reverse();
                  if (items.length === 0) {
                    await scanRecentPaymentSms().catch(() => 0);
                    const pending = await consumePendingQuickTransactions().catch(() => []);
                    items.push(
                      ...pending.map((p) => ({
                        note: p.note,
                        merchantHint: p.merchantHint ?? '',
                        date: p.date,
                      }))
                    );
                  }
                  const discovered = discoverAccountsFromMessages(items);
                  const wsId = settings.activeWorkspaceId ?? 1;
                  for (const d of discovered) {
                    await upsertDiscoveredAccount({
                      workspaceId: wsId,
                      bankName: d.bankName,
                      maskedLast4: d.maskedLast4,
                      balancePaise: d.balancePaise,
                    });
                  }
                  if (discovered.length > 0) await refreshData();
                  return discovered.length;
                }}
                onBack={() => goBack()}
              />
            </View>
          )}

          {activeTab === 'investments' && (
            <View style={styles.paddedScreen}>
              <InvestmentsScreen
                theme={theme}
                currency={settings.currency}
                workspaceId={settings.activeWorkspaceId ?? 1}
                accounts={accounts}
                mandates={invMandates}
                lots={invLots}
                disposals={invDisposals}
                brokerCashPaise={brokerCashPaise}
                brokerCashByBroker={brokerCashByBroker}
                onApplyIpo={async (input) => {
                  await applyIpoMandate(input);
                  await refreshData();
                }}
                onUpdateAllotment={async (input) => {
                  await updateIpoAllotment(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onBuyLot={async (input) => {
                  await buyInvestmentLot(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onSellUnits={async (input) => {
                  await sellInvestmentUnits(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onTransferBrokerCash={async (input) => {
                  await transferBrokerCash(input);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onBack={() => goBack()}
              />
            </View>
          )}

          {(activeTab === 'activity' || activeTab === 'transactions' || activeTab === 'calendar') && (
            <View style={styles.paddedScreen}>
              <ActivityScreen
                theme={theme}
                currency={settings.currency}
                monthlyBudget={settings.monthlyBudget}
                categories={categories}
                transactions={transactions}
                pendingCount={pendingTransactions.length}
                initialSubTab={
                  activeTab === 'transactions'
                    ? 'list'
                    : activeTab === 'calendar'
                    ? 'calendar'
                    : 'insights'
                }
                hideSubTabs={true}
                onEditTransaction={setEditingTxn}
                onDeleteTransaction={confirmDeleteTransaction}
                onOpenNewCategory={() => setNewCatVisible(true)}
                onOpenPending={() => switchTab('pending')}
                onSelectCategory={openCategoryTransactions}
              />
            </View>
          )}

          {activeTab === 'category_transactions' && (
            <View style={styles.paddedScreen}>
              <CategoryTransactionsScreen
                theme={theme}
                currency={settings.currency}
                category={categories.find((c) => c.id === selectedCategoryId) ?? null}
                categories={categories}
                transactions={transactions}
                onEditTransaction={setEditingTxn}
                onBack={() => goBack()}
              />
            </View>
          )}

          {activeTab === 'plan_bucket_transactions' && (
            <View style={styles.paddedScreen}>
              {(() => {
                const cycleRange = getSalaryCycleRange(salaryPlan?.paydayDay ?? 1, new Date());
                const catById = new Map(categories.map((c) => [c.id, c]));
                const cycleTxns = transactions.filter(
                  (t) => t.date >= cycleRange.cycleStart && t.date <= cycleRange.cycleEnd
                );
                const bucketTxns = cycleTxns.filter((t) => {
                  const catName = catById.get(t.categoryId)?.name ?? '';
                  const kind = t.entryKind ?? 'expense';
                  const bucket = classifyTransactionPlanBucket(catName, kind);
                  if (bucket !== (selectedPlanBucket ?? 'wants')) return false;
                  if (bucket === 'savings') {
                    return String(kind).startsWith('investment') || getSpendingContributionPaise(t) > 0;
                  }
                  return getSpendingContributionPaise(t) > 0;
                });
                const meta =
                  selectedPlanBucket === 'needs'
                    ? { title: 'Essentials / Needs', emoji: '🏠', color: '#5C3A21' }
                    : selectedPlanBucket === 'savings'
                    ? { title: 'Savings & Investments', emoji: '💰', color: '#059669' }
                    : { title: 'Personal / Wants', emoji: '🛍️', color: '#D97706' };
                return (
                  <CategoryTransactionsScreen
                    theme={theme}
                    currency={settings.currency}
                    category={null}
                    categories={categories}
                    customBucket={{ ...meta, transactions: bucketTxns }}
                    transactions={transactions}
                    onEditTransaction={setEditingTxn}
                    onBack={() => goBack()}
                  />
                );
              })()}
            </View>
          )}

          {activeTab === 'pending' && (
            <View style={styles.paddedScreen}>
              <PendingScreen
                theme={theme}
                currency={settings.currency}
                categories={categories}
                workspaces={workspaces}
                accounts={accounts}
                allAccounts={allAccounts}
                recentExpenses={allExpenseTxns}
                allTransactions={allTransactions}
                activeWorkspaceId={settings.activeWorkspaceId ?? 1}
                pendingTransactions={pendingTransactions}
                khataPeople={khataPeople}
                onLoadOpenObligations={getOpenObligationsForPerson}
                onApprovePending={async (pendingId, categoryId, remark, options) => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  await approvePendingTransaction(pendingId, categoryId, remark, options);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onPlanSalary={(salaryRupees) => {
                  setPendingSalaryPrefill(salaryRupees);
                  switchTab('plan');
                }}
                onDismissPending={async (pendingId) => {
                  await dismissPendingTransaction(pendingId);
                  await refreshData();
                  autoBackupIfSignedIn();
                }}
                onRestorePending={async (item) => {
                  await restoreDismissedPendingTransaction(item.id);
                  await refreshData();
                }}
              />
            </View>
          )}

          {activeTab === 'settings' && (
            <View style={styles.paddedScreen}>
              {automationOpen ? (
                <AutomationSettingsScreen
                  theme={theme}
                  settings={settings}
                  shakeSensitivity={shakeSensitivity}
                  onChangeShakeSensitivity={async (lvl) => {
                    setShakeSensitivityState(lvl);
                  }}
                  onUpdateSettings={handleUpdateSettings}
                  onTestDoubleShake={() => setShortcutVisible(true)}
                  onBack={() => setAutomationOpen(false)}
                />
              ) : (
                <SettingsScreen
                  theme={theme}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onOpenAutomation={() => setAutomationOpen(true)}
                  onRefreshData={refreshData}
                  onClearTransactions={async () => {
                    await clearAllTransactions(settings.activeWorkspaceId ?? 1);
                    await clearAutoTrackCache();
                    await refreshData();
                    autoBackupIfSignedIn();
                  }}
                  onLogout={async () => {
                    try {
                      await backupToGoogleDrive();
                    } catch {
                      // Guest user or offline: continue logout cleanly
                    }
                    await signOutGoogleDrive();
                    await clearAutoTrackCache();
                    await resetAllLocalUserData();
                    await refreshData();
                  }}
                />
              )}
            </View>
          )}
        </Animated.View>
      </Animated.ScrollView>

      {/* Branded Floating Translucent Blur Top Navbar */}
      <View
        style={[
          styles.headerOverlay,
          {
            height: headerHeight,
            paddingTop: insets.top + 6,
            borderBottomColor: isScrolled ? theme.border : 'transparent',
            borderBottomWidth: isScrolled ? 1 : 0,
          },
        ]}
      >
        {isScrolled && (
          <BlurView
            intensity={38}
            tint={settings.themeMode === 'dark' ? 'dark' : 'light'}
            experimentalBlurMethod="dimezisBlurView"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  settings.themeMode === 'dark'
                    ? 'rgba(5, 5, 5, 0.42)'
                    : 'rgba(239, 236, 230, 0.45)',
              },
            ]}
          />
        )}
        <View style={styles.headerInner}>
          <View style={styles.brandGroup}>
            <Pressable
              onPress={openSidebar}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="menu-outline" size={18} color={theme.mainComp} />
            </Pressable>
            <View style={[styles.brandBadge, { backgroundColor: theme.mainComp }]}>
              <Text style={[styles.brandBadgeText, { color: theme.mainCompText }]}>
                {settings.currency}
              </Text>
            </View>
            <View>
              <Text style={[styles.brandName, { color: theme.textPrimary }]}>
                Tracker
              </Text>
              {activeTab !== 'home' && (
                <Text style={[styles.brandSub, { color: theme.textSecondary }]}>
                  {activeTab === 'plan'
                    ? 'Plan'
                    : activeTab === 'split'
                    ? 'Split'
                    : activeTab === 'khata'
                    ? 'Khata'
                    : activeTab === 'activity'
                    ? 'Insights'
                    : activeTab === 'transactions'
                    ? 'Transactions'
                    : activeTab === 'calendar'
                    ? 'Calendar'
                    : activeTab === 'pending'
                    ? 'Review'
                    : activeTab === 'accounts'
                    ? 'Accounts'
                    : 'Settings'}
                </Text>
              )}
            </View>
          </View>
        </View>
      </View>

      {/* Floating Rounded Pill Bottom Dock */}
      <View
        style={[
          styles.bottomDock,
          {
            backgroundColor: theme.bgCanvas,
            borderColor: theme.border,
            bottom: Math.max(insets.bottom, 10),
          },
        ]}
      >

        <Pressable
          onPress={() => switchTab('home')}
          style={[
            styles.navItem,
            activeTab === 'home' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <Ionicons
            name={activeTab === 'home' ? 'home' : 'home-outline'}
            size={17}
            color={activeTab === 'home' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'home' ? theme.mainComp : theme.textSecondary,
                fontFamily: activeTab === 'home' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            {t(settings.language, 'nav_home')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => switchTab('plan')}
          style={[
            styles.navItem,
            activeTab === 'plan' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <Ionicons
            name={activeTab === 'plan' ? 'pie-chart' : 'pie-chart-outline'}
            size={17}
            color={activeTab === 'plan' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'plan' ? theme.mainComp : theme.textSecondary,
                fontFamily: activeTab === 'plan' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            Plan
          </Text>
        </Pressable>

        <Animated.View style={{ transform: [{ scale: fabScale }] }}>
          <Pressable
            onPressIn={() => {
              Animated.spring(fabScale, {
                toValue: 0.9,
                useNativeDriver: true,
              }).start();
            }}
            onPressOut={() => {
              Animated.spring(fabScale, {
                toValue: 1,
                friction: 5,
                useNativeDriver: true,
              }).start();
            }}
            onPress={() => switchTab('pending')}
            style={[styles.fab, { backgroundColor: theme.mainComp }]}
          >
            <View>
              <Ionicons name="checkmark-done-outline" size={22} color={theme.mainCompText} />
              {pendingTransactions.length > 0 && (
                <View style={[styles.badgeDot, { backgroundColor: theme.expense, top: -6, right: -8 }]}>
                  <Text style={styles.badgeDotText}>
                    {pendingTransactions.length > 9 ? '9+' : pendingTransactions.length}
                  </Text>
                </View>
              )}
            </View>
          </Pressable>
        </Animated.View>

        <Pressable
          onPress={() => switchTab('split')}
          style={[
            styles.navItem,
            activeTab === 'split' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <Ionicons
            name={activeTab === 'split' ? 'people' : 'people-outline'}
            size={17}
            color={activeTab === 'split' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'split' ? theme.mainComp : theme.textSecondary,
                fontFamily: activeTab === 'split' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            Split
          </Text>
        </Pressable>

        <Pressable
          onPress={() => switchTab('activity')}
          style={[
            styles.navItem,
            activeTab === 'activity' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <View>
            <Ionicons
              name={activeTab === 'activity' ? 'receipt' : 'receipt-outline'}
              size={17}
              color={activeTab === 'activity' ? theme.mainComp : theme.textSecondary}
            />
            {pendingTransactions.length > 0 && (
              <View style={[styles.badgeDot, { backgroundColor: theme.expense }]}>
                <Text style={styles.badgeDotText}>
                  {pendingTransactions.length > 9 ? '9+' : pendingTransactions.length}
                </Text>
              </View>
            )}
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'activity' ? theme.mainComp : theme.textSecondary,
                fontFamily: activeTab === 'activity' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            Activity
          </Text>
        </Pressable>
      </View>

      {/* Modals */}
      <EditRemarkModal
        transaction={editingTxn}
        categories={categories}
        accounts={accounts}
        theme={theme}
        currency={settings.currency}
        onClose={() => setEditingTxn(null)}
        onSave={async (id, data) => {
          await updateTransaction(id, data);
          if (
            editingTxn &&
            data.type === 'expense' &&
            data.categoryId !== editingTxn.categoryId &&
            data.note.trim()
          ) {
            await saveMerchantRule(data.note, data.categoryId);
          }
          await refreshData();
          autoBackupIfSignedIn();
        }}
        onDelete={confirmDeleteTransaction}
        onSplitTransaction={(txn) => {
          setSplitTargetTxn(txn);
          switchTab('split');
        }}
      />
      <QuickAddModal
        visible={addVisible}
        initialType={addInitialType}
        categories={categories}
        accounts={accounts}
        theme={theme}
        currency={settings.currency}
        onClose={() => setAddVisible(false)}
        onOpenNewCategory={() => setNewCatVisible(true)}
        onSave={async (data) => {
          await addTransaction({
            ...data,
            workspaceId: settings.activeWorkspaceId ?? 1,
          });
          await refreshData();
          autoBackupIfSignedIn();
        }}
      />

      <NewCategoryModal
        visible={newCatVisible}
        theme={theme}
        currency={settings.currency}
        existingNames={categories.map((c) => c.name)}
        onClose={() => setNewCatVisible(false)}
        onCreate={async (data) => {
          await addCategory(data.name, data.emoji, data.color, data.monthlyBudget);
          await refreshData();
        }}
      />

      <PinLockModal
        visible={Boolean(appLocked && settings.appPinHash)}
        theme={theme}
        storedPinHash={settings.appPinHash || ''}
        onUnlock={() => setAppLocked(false)}
      />

      <ThemedDialogModal
        theme={theme}
        dialog={dialog}
        onClose={() => setDialog((d) => ({ ...d, visible: false }))}
      />

      {/* Sidebar Drawer (Left-side animated slide-in, only screens not in bottom bar) */}
      <Modal
        visible={sidebarOpen}
        transparent
        animationType="none"
        onRequestClose={closeSidebar}
      >
        <Animated.View
          style={[
            styles.drawerOverlay,
            {
              backgroundColor: 'rgba(0,0,0,0.42)',
              opacity: drawerAnim,
            },
          ]}
        >
          <Animated.View
            style={[
              styles.drawerPanel,
              {
                backgroundColor: theme.bgCard,
                borderRightColor: theme.border,
                paddingTop: insets.top + 16,
                paddingBottom: Math.max(insets.bottom, 16),
                transform: [
                  {
                    translateX: drawerAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-280, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.drawerHeader, { borderBottomColor: theme.border }]}>
              <View style={[styles.brandBadge, { backgroundColor: theme.mainComp }]}>
                <Text style={[styles.brandBadgeText, { color: theme.mainCompText }]}>
                  {settings.currency}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.brandName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {settings.userName || 'Tracker'}
                </Text>
                <Text style={[styles.brandSub, { color: theme.textSecondary }]} numberOfLines={1}>
                  {settings.userPhone ? formatPhoneDisplay(settings.userPhone) : 'Personal Finance'}
                </Text>
              </View>
              <Pressable onPress={closeSidebar}>
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8, gap: 4 }}>
              {(
                [
                  { id: 'home', label: 'Home', icon: 'home-outline' },
                  { id: 'khata', label: 'Khata', icon: 'book-outline' },
                  { id: 'transactions', label: 'Transactions', icon: 'list-outline' },
                  { id: 'calendar', label: 'Calendar', icon: 'calendar-outline' },
                  {
                    id: 'pending',
                    label:
                      pendingTransactions.length > 0
                        ? `Pending (${pendingTransactions.length})`
                        : 'Pending Approvals',
                    icon: 'time-outline',
                  },
                  { id: 'accounts', label: 'Accounts & Balances', icon: 'card-outline' },
                ] as Array<{ id: ScreenTab; label: string; icon: keyof typeof Ionicons.glyphMap }>
              ).map((item) => {
                const active = activeTab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      closeSidebar();
                      switchTab(item.id);
                    }}
                    style={[
                      styles.drawerItem,
                      active && { backgroundColor: `${theme.mainComp}16` },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={active ? theme.mainComp : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.drawerItemText,
                        { color: active ? theme.mainComp : theme.textPrimary },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={[styles.drawerFooter, { borderTopColor: theme.border }]}>
              <Pressable
                onPress={toggleTheme}
                style={styles.drawerItem}
              >
                <Ionicons
                  name={settings.themeMode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                  size={18}
                  color={theme.mainComp}
                />
                <Text style={[styles.drawerItemText, { color: theme.textPrimary }]}>
                  {settings.themeMode === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  closeSidebar();
                  switchTab('settings');
                }}
                style={[
                  styles.drawerItem,
                  activeTab === 'settings' && { backgroundColor: `${theme.mainComp}16` },
                ]}
              >
                <Ionicons
                  name="settings-outline"
                  size={18}
                  color={activeTab === 'settings' ? theme.mainComp : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.drawerItemText,
                    { color: activeTab === 'settings' ? theme.mainComp : theme.textPrimary },
                  ]}
                >
                  Settings
                </Text>
              </Pressable>
            </View>
          </Animated.View>
          <Pressable style={{ flex: 1 }} onPress={closeSidebar} />
        </Animated.View>
      </Modal>

      <ShortcutPopupModal
        visible={shortcutVisible}
        categories={categories}
        theme={theme}
        currency={settings.currency}
        onClose={() => setShortcutVisible(false)}
        onInstantSave={async (data) => {
          await addTransaction({
            amount: data.amount,
            type: data.type,
            categoryId: data.categoryId,
            paymentMode: data.paymentMode,
            note: `${data.categoryName} (${data.paymentMode})`,
          });
          await refreshData();
          autoBackupIfSignedIn();
        }}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <TackerAppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 18,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandBadgeText: {
    fontSize: 15,
    fontFamily: FONTS.extraBold,
  },
  brandName: {
    fontSize: 15,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.2,
    lineHeight: 18,
  },
  brandSub: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    lineHeight: 13,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPill: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  quickPillText: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
  },
  scrollContent: {},
  paddedScreen: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  bottomDock: {
    position: 'absolute',
    left: 14,
    right: 14,
    borderRadius: 26,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 7,
    paddingHorizontal: 6,
    overflow: 'hidden',
    elevation: 8,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
  },
  navLabel: { fontSize: 10 },
  badgeDot: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDotText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: FONTS.extraBold,
  },
  fab: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingBubble: {
    position: 'absolute',
    right: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  floatingBubbleText: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  drawerPanel: {
    width: 276,
    height: '100%',
    borderRightWidth: 1,
    paddingHorizontal: 14,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 14,
    marginBottom: 4,
    borderBottomWidth: 1,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
  },
  drawerItemText: {
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  drawerFooter: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 2,
  },
});
