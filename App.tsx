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
  addBusinessParty,
  addBusinessPartyEntry,
  addBusinessStaff,
  addCategory,
  addKhataEntry,
  addKhataPerson,
  addPendingTransaction,
  addRecurringBill,
  addSavingsGoal,
  addTransaction,
  approvePendingTransaction,
  archiveAccount,
  clearAllTransactions,
  contributeToSavingsGoal,
  createAccount,
  createSplitGroup,
  createWorkspace,
  deleteTransaction,
  dismissPendingTransaction,
  getAccounts,
  getAllAccounts,
  getAllBusinessPartyEntriesForWorkspace,
  getAuditLog,
  getBusinessParties,
  getBusinessPartyEntries,
  getBusinessStaff,
  getCategories,
  getDailyClosings,
  getKhataEntries,
  getKhataPeople,
  getMerchantRules,
  getPendingTransactions,
  getRecurringBills,
  getSalaryPlan,
  getSavingsGoals,
  getSettings,
  getSplitGroups,
  getTransactions,
  getWorkspaces,
  initDatabase,
  importBusinessPartiesAtomic,
  recordSplitExpense,
  saveDailyClosing,
  saveMerchantRule,
  saveSalaryPlan,
  toggleRecurringBillPaid,
  transferBetweenAccounts,
  updateSettings,
  updateTransaction,
} from './src/db/database';
import { resolveAutoCategoryMatch } from './src/utils/categoryMatcher';
import { DARK_THEME, LIGHT_THEME } from './src/theme/colors';
import { FONTS } from './src/theme/fonts';
import {
  Account,
  AppSettings,
  AuditLogEntry,
  BusinessParty,
  BusinessPartyEntry,
  BusinessStaffMember,
  Category,
  DailyClosing,
  EntryType,
  KhataPerson,
  PendingTransaction,
  RecurringBill,
  SavingsGoal,
  ScreenTab,
  SplitGroup,
  Transaction,
  Workspace,
} from './src/types';
import type { SalaryPlanConfig } from './src/domain/salaryPlan';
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
import { CalendarScreen } from './src/screens/CalendarScreen';
import { PendingScreen } from './src/screens/PendingScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { AutomationSettingsScreen } from './src/screens/AutomationSettingsScreen';
import { AccountsScreen } from './src/screens/AccountsScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { KhataScreen } from './src/screens/KhataScreen';
import { BusinessDashboardScreen } from './src/screens/BusinessDashboardScreen';
import { CashbookScreen } from './src/screens/CashbookScreen';
import { BusinessToolsScreen } from './src/screens/BusinessToolsScreen';
import { WorkspaceSwitcherModal } from './src/components/WorkspaceSwitcherModal';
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
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [khataOpen, setKhataOpen] = useState(false);
  const [cashbookOpen, setCashbookOpen] = useState(false);
  const [bizToolsOpen, setBizToolsOpen] = useState(false);
  const [salaryPlan, setSalaryPlan] = useState<SalaryPlanConfig | null>(null);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);
  const [khataPeople, setKhataPeople] = useState<KhataPerson[]>([]);
  const [splitGroups, setSplitGroups] = useState<SplitGroup[]>([]);
  const [businessParties, setBusinessParties] = useState<BusinessParty[]>([]);
  const [businessPartyEntries, setBusinessPartyEntries] = useState<BusinessPartyEntry[]>([]);
  const [dailyClosings, setDailyClosings] = useState<DailyClosing[]>([]);
  const [businessStaff, setBusinessStaff] = useState<BusinessStaffMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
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
          if (item.categoryId && item.categoryId > 0) {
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
                paymentMode: item.paymentMode || 'UPI',
                note: item.note || 'Unknown Merchant',
                merchantHint: item.merchantHint ?? '',
                date: item.date,
                createdAt: eventCreatedAt,
              });
            }
          }
        }
      }
      autoBackupIfSignedIn();
    }
    const cfgPre = await getSettings();
    const activeWsId = cfgPre.activeWorkspaceId ?? 1;
    const [cats, txns, allTxns, pendings, cfg, wsList, accList, allAccList, planCfg, goalsList, billsList, peopleList, groupsList, bizPartiesList, bizEntriesList, closingsList, staffList, logsList] =
      await Promise.all([
        getCategories(),
        getTransactions(activeWsId),
        getTransactions(),
        getPendingTransactions(),
        getSettings(),
        getWorkspaces(),
        getAccounts(activeWsId),
        getAllAccounts(),
        getSalaryPlan(activeWsId),
        getSavingsGoals(activeWsId),
        getRecurringBills(activeWsId),
        getKhataPeople(activeWsId),
        getSplitGroups(activeWsId),
        getBusinessParties(activeWsId),
        getAllBusinessPartyEntriesForWorkspace(activeWsId),
        getDailyClosings(activeWsId),
        getBusinessStaff(activeWsId),
        getAuditLog(activeWsId),
      ]);
    setCategories(cats);
    setTransactions(txns);
    setAllTransactions(allTxns);
    setAllExpenseTxns(allTxns.filter((t) => t.type === 'expense' && t.entryKind !== 'refund'));
    setPendingTransactions(pendings);
    setSettings(cfg);
    setWorkspaces(wsList);
    setAccounts(accList);
    setAllAccounts(allAccList);
    setSalaryPlan(planCfg);
    setSavingsGoals(goalsList);
    setRecurringBills(billsList);
    setKhataPeople(peopleList);
    setSplitGroups(groupsList);
    setBusinessParties(bizPartiesList);
    setBusinessPartyEntries(bizEntriesList);
    setDailyClosings(closingsList);
    setBusinessStaff(staffList);
    setAuditLogs(logsList);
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
    if (tab !== 'home') {
      setAccountsOpen(false);
      setPlanOpen(false);
      setKhataOpen(false);
      setCashbookOpen(false);
      setBizToolsOpen(false);
    }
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

  if (!settings.profileDone) {
    return (
      <View style={[styles.root, { backgroundColor: theme.bgCanvas }]}>
        <StatusBar style={settings.themeMode === 'dark' ? 'light' : 'dark'} />
        <GestureGateScreen
          theme={theme}
          initialName={settings.userName}
          initialBudget={settings.monthlyBudget}
          profileDone={settings.profileDone}
          onSaveProfile={async (data) => {
            await handleUpdateSettings({
              userName: data.userName,
              monthlyBudget: data.monthlyBudget,
              gestureType: data.gestureType,
              workspaceMode: data.workspaceMode,
            });
          }}
          onRestoredFromDrive={async () => {
            await Promise.all([refreshData(), checkAllPermissions()]);
          }}
          onComplete={async (data) => {
            await checkAllPermissions();
            let nextWorkspaceId = settings.activeWorkspaceId ?? 1;
            if (data.workspaceMode === 'business' || data.workspaceMode === 'both') {
              const existingWs = await getWorkspaces();
              const existingBiz = existingWs.find((w) => w.type === 'business');
              if (existingBiz) {
                if (data.workspaceMode === 'business') nextWorkspaceId = existingBiz.id;
              } else {
                const createdBiz = await createWorkspace('My Business', 'business');
                if (data.workspaceMode === 'business') nextWorkspaceId = createdBiz.id;
              }
            }
            await handleUpdateSettings({
              userName: data.userName,
              monthlyBudget: data.monthlyBudget,
              gestureEnabled: true,
              gestureType: data.gestureType,
              profileDone: true,
              workspaceMode: data.workspaceMode,
              activeWorkspaceId: nextWorkspaceId,
            });
            await refreshData();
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
            accountsOpen ? (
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
                  onBack={() => setAccountsOpen(false)}
                />
              </View>
            ) : planOpen ? (
              <View style={styles.paddedScreen}>
                <PlanScreen
                  theme={theme}
                  currency={settings.currency}
                  workspaceId={settings.activeWorkspaceId ?? 1}
                  salaryPlan={salaryPlan}
                  goals={savingsGoals}
                  bills={recurringBills}
                  transactions={transactions}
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
                  onBack={() => setPlanOpen(false)}
                />
              </View>
            ) : khataOpen ? (
              <View style={styles.paddedScreen}>
                <KhataScreen
                  theme={theme}
                  currency={settings.currency}
                  workspaceId={settings.activeWorkspaceId ?? 1}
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
                  onBack={() => setKhataOpen(false)}
                />
              </View>
            ) : cashbookOpen ? (
              <View style={styles.paddedScreen}>
                <CashbookScreen
                  theme={theme}
                  currency={settings.currency}
                  workspaceId={settings.activeWorkspaceId ?? 1}
                  businessName={
                    workspaces.find((w) => w.id === (settings.activeWorkspaceId ?? 1))
                      ?.name ?? 'Business'
                  }
                  openingCashPaise={
                    accounts.find((a) => a.kind === 'cash')?.openingBalancePaise ?? 0
                  }
                  transactions={transactions}
                  parties={businessParties}
                  partyEntries={businessPartyEntries}
                  closings={dailyClosings}
                  onSaveClosing={async (input) => {
                    await saveDailyClosing(input);
                    await refreshData();
                  }}
                  onBack={() => setCashbookOpen(false)}
                />
              </View>
            ) : bizToolsOpen ? (
              <View style={styles.paddedScreen}>
                <BusinessToolsScreen
                  theme={theme}
                  currency={settings.currency}
                  workspaceId={settings.activeWorkspaceId ?? 1}
                  businessName={
                    workspaces.find((w) => w.id === (settings.activeWorkspaceId ?? 1))
                      ?.name ?? 'Business'
                  }
                  staff={businessStaff}
                  auditLogs={auditLogs}
                  existingParties={businessParties}
                  onAddStaff={async (input) => {
                    await addBusinessStaff(input);
                    await refreshData();
                  }}
                  onImportParties={async (rows) => {
                    const count = await importBusinessPartiesAtomic(
                      settings.activeWorkspaceId ?? 1,
                      rows
                    );
                    await refreshData();
                    return count;
                  }}
                  onBack={() => setBizToolsOpen(false)}
                />
              </View>
            ) : workspaces.find((w) => w.id === (settings.activeWorkspaceId ?? 1))?.type ===
              'business' ? (
              <View style={styles.paddedScreen}>
                <BusinessDashboardScreen
                  theme={theme}
                  currency={settings.currency}
                  workspaceId={settings.activeWorkspaceId ?? 1}
                  businessName={
                    workspaces.find((w) => w.id === (settings.activeWorkspaceId ?? 1))
                      ?.name ?? 'Business'
                  }
                  parties={businessParties}
                  transactions={transactions}
                  onLoadPartyEntries={getBusinessPartyEntries}
                  onAddParty={async (input) => {
                    const p = await addBusinessParty(input);
                    await refreshData();
                    return p;
                  }}
                  onAddPartyEntry={async (input) => {
                    await addBusinessPartyEntry(input);
                    await refreshData();
                    autoBackupIfSignedIn();
                  }}
                  onAddSale={() => {
                    setAddInitialType('income');
                    setAddVisible(true);
                  }}
                  onAddExpense={() => {
                    setAddInitialType('expense');
                    setAddVisible(true);
                  }}
                  onOpenAccounts={() => setAccountsOpen(true)}
                  onOpenCashbook={() => setCashbookOpen(true)}
                  onOpenTools={() => setBizToolsOpen(true)}
                />
              </View>
            ) : (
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
                onOpenAnalytics={() => switchTab('analytics')}
                onEditTransaction={setEditingTxn}
                onDeleteTransaction={confirmDeleteTransaction}
                onAddExpense={() => {
                  setAddInitialType('expense');
                  setAddVisible(true);
                }}
                onAddIncome={() => {
                  setAddInitialType('income');
                  setAddVisible(true);
                }}
                onOpenAccounts={() => setAccountsOpen(true)}
                onOpenPlan={() => setPlanOpen(true)}
                onOpenKhata={() => setKhataOpen(true)}
                onOpenPending={() => switchTab('pending')}
                onDoubleTapHero={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setShortcutVisible(true);
                }}
              />
            )
          )}

          {activeTab === 'calendar' && (
            <View style={styles.paddedScreen}>
              <CalendarScreen
                theme={theme}
                currency={settings.currency}
                monthlyBudget={settings.monthlyBudget}
                categories={categories}
                transactions={transactions}
                onEditTransaction={setEditingTxn}
                onDeleteTransaction={confirmDeleteTransaction}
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
                  await addPendingTransaction({
                    amount: item.amount,
                    paymentMode: item.paymentMode,
                    note: item.note,
                    merchantHint: item.merchantHint,
                    date: item.date,
                    createdAt: item.createdAt,
                  });
                  await refreshData();
                }}
              />
            </View>
          )}

          {activeTab === 'analytics' && (
            <View style={styles.paddedScreen}>
              <AnalyticsScreen
                theme={theme}
                currency={settings.currency}
                categories={categories}
                transactions={transactions}
                onOpenNewCategory={() => setNewCatVisible(true)}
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
          <Pressable
            onPress={() => setSwitcherVisible(true)}
            style={styles.brandGroup}
          >
            <View style={[styles.brandBadge, { backgroundColor: theme.mainComp }]}>
              <Text style={[styles.brandBadgeText, { color: theme.mainCompText }]}>
                {settings.currency}
              </Text>
            </View>
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={[styles.brandName, { color: theme.textPrimary }]}>
                  {workspaces.find((w) => w.id === (settings.activeWorkspaceId ?? 1))
                    ?.name ?? 'Personal'}
                </Text>
                <Ionicons name="chevron-down" size={14} color={theme.textSecondary} />
              </View>
              {activeTab !== 'home' && (
                <Text style={[styles.brandSub, { color: theme.textSecondary }]}>
                  {activeTab === 'calendar'
                    ? 'Calendar'
                    : activeTab === 'pending'
                    ? 'Pending'
                    : activeTab === 'analytics'
                    ? 'Category'
                    : 'Settings'}
                </Text>
              )}
            </View>
          </Pressable>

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
          onPress={() => switchTab('calendar')}
          style={[
            styles.navItem,
            activeTab === 'calendar' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <Ionicons
            name={activeTab === 'calendar' ? 'calendar' : 'calendar-outline'}
            size={17}
            color={activeTab === 'calendar' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'calendar' ? theme.mainComp : theme.textSecondary,
                fontFamily: activeTab === 'calendar' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            {t(settings.language, 'nav_calendar')}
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
          onPress={() => switchTab('pending')}
          style={[
            styles.navItem,
            activeTab === 'pending' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <View>
            <Ionicons
              name={activeTab === 'pending' ? 'time' : 'time-outline'}
              size={17}
              color={activeTab === 'pending' ? theme.mainComp : theme.textSecondary}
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
                color: activeTab === 'pending' ? theme.mainComp : theme.textSecondary,
                fontFamily:
                  activeTab === 'pending' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            {t(settings.language, 'nav_pending')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => switchTab('analytics')}
          style={[
            styles.navItem,
            activeTab === 'analytics' && { backgroundColor: `${theme.mainComp}18` },
          ]}
        >
          <Ionicons
            name={activeTab === 'analytics' ? 'bar-chart' : 'bar-chart-outline'}
            size={17}
            color={activeTab === 'analytics' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'analytics' ? theme.mainComp : theme.textSecondary,
                fontFamily:
                  activeTab === 'analytics' ? FONTS.extraBold : FONTS.semiBold,
              },
            ]}
          >
            Category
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
      <WorkspaceSwitcherModal
        visible={switcherVisible}
        theme={theme}
        workspaces={workspaces}
        activeWorkspaceId={settings.activeWorkspaceId ?? 1}
        onSelectWorkspace={async (ws) => {
          await handleUpdateSettings({ activeWorkspaceId: ws.id });
          setAccountsOpen(false);
          await refreshData();
        }}
        onCreateBusiness={async (name) => {
          const created = await createWorkspace(name, 'business');
          await handleUpdateSettings({
            activeWorkspaceId: created.id,
            workspaceMode: 'both',
          });
          setAccountsOpen(false);
          await refreshData();
        }}
        onClose={() => setSwitcherVisible(false)}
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
