import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  DeviceEventEmitter,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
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
  createAccount,
  createSplitGroup,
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
  recordSplitExpense,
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
} from './src/db/database';
import { resolveAutoCategoryMatch } from './src/utils/categoryMatcher';
import { generatePublicCode } from './src/domain/identity';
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
import { matchDebitToPlannedBill, type SalaryPlanConfig } from './src/domain/salaryPlan';
import { useDoubleShake } from './src/hooks/useDoubleShake';
import {
  canDrawOverlays,
  clearAutoTrackCache,
  consumePendingQuickTransactions,
  getShakeSensitivity,
  hasSmsPermissions,
  isNotificationListenerEnabled,
  scanRecentPaymentSms,
  ShakeSensitivity,
  startNativeGestureService,
  stopNativeGestureService,
  syncOverlayConfig,
  syncPendingCount,
} from './src/native/tackerGesture';
import { autoBackupIfSignedIn, signOutGoogleDrive } from './src/services/googleDriveBackup';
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
  const [isScrolled, setIsScrolled] = useState(false);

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

  const switchTab = (tab: ScreenTab) => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    scrollY.setValue(0);
    setIsScrolled(false);
    if (tab !== 'settings') setAutomationOpen(false);
    if (tab === activeTab) return;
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
  };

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
            paddingTop: headerHeight + 4,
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
                onCancel={() => switchTab('home')}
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
                }}
                onAddGoal={async (input) => {
                  await addSavingsGoal(input);
                  await refreshData();
                }}
                onContributeGoal={async (goalId, amt) => {
                  await contributeToSavingsGoal(goalId, amt);
                  await refreshData();
                }}
                onAddBill={async (input) => {
                  await addRecurringBill(input);
                  await refreshData();
                }}
                onToggleBillPaid={async (billId, cycleKey, markPaid) => {
                  await toggleRecurringBillPaid(billId, cycleKey, markPaid);
                  await refreshData();
                }}
                onBack={() => switchTab('home')}
              />
            </View>
          )}

          {activeTab === 'split' && (
            <View style={styles.paddedScreen}>
              <KhataScreen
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
                onUpdateIdentity={async (idInput) => {
                  await handleUpdateSettings({
                    userHandle: idInput.userHandle,
                    publicCode: idInput.publicCode,
                  });
                }}
                onBack={() => switchTab('home')}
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
                onBack={() => switchTab('home')}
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
                onBack={() => switchTab('home')}
              />
            </View>
          )}

          {activeTab === 'activity' && (
            <View style={styles.paddedScreen}>
              <ActivityScreen
                theme={theme}
                currency={settings.currency}
                monthlyBudget={settings.monthlyBudget}
                categories={categories}
                transactions={transactions}
                pendingCount={pendingTransactions.length}
                onEditTransaction={setEditingTxn}
                onDeleteTransaction={confirmDeleteTransaction}
                onOpenNewCategory={() => setNewCatVisible(true)}
                onOpenPending={() => switchTab('pending')}
              />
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
                    await autoBackupIfSignedIn();
                    await signOutGoogleDrive();
                    await handleUpdateSettings({
                      gestureEnabled: false,
                      profileDone: false,
                    });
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
                    : activeTab === 'activity'
                    ? 'Activity'
                    : activeTab === 'pending'
                    ? 'Review'
                    : activeTab === 'accounts'
                    ? 'Accounts'
                    : activeTab === 'investments'
                    ? 'Investments'
                    : 'Settings'}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => switchTab('settings')}
              style={[
                styles.iconBtn,
                {
                  backgroundColor:
                    activeTab === 'settings' ? theme.mainComp : theme.bgCard,
                  borderColor:
                    activeTab === 'settings' ? theme.mainComp : theme.border,
                },
              ]}
            >
              <Ionicons
                name={activeTab === 'settings' ? 'settings' : 'settings-outline'}
                size={15}
                color={
                  activeTab === 'settings' ? theme.mainCompText : theme.mainComp
                }
              />
            </Pressable>

            <Pressable
              onPress={toggleTheme}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons
                name={settings.themeMode === 'dark' ? 'sunny' : 'moon'}
                size={15}
                color={theme.mainComp}
              />
            </Pressable>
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
            onPress={() => {
              setAddInitialType('expense');
              setAddVisible(true);
            }}
            style={[styles.fab, { backgroundColor: theme.mainComp }]}
          >
            <Ionicons name="add" size={22} color={theme.mainCompText} />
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
});
