import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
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
  addCategory,
  addTransaction,
  clearAllTransactions,
  deleteTransaction,
  getCategories,
  getSettings,
  getTransactions,
  initDatabase,
  updateSettings,
} from './src/db/database';
import { DARK_THEME, LIGHT_THEME } from './src/theme/colors';
import { AppSettings, Category, GestureType, ScreenTab, Transaction } from './src/types';
import { getGreeting } from './src/utils/format';
import { useDoubleShake } from './src/hooks/useDoubleShake';
import { GestureGateScreen } from './src/screens/GestureGateScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { QuickAddModal } from './src/components/QuickAddModal';
import { NewCategoryModal } from './src/components/NewCategoryModal';
import { ShortcutPopupModal } from './src/components/ShortcutPopupModal';

function TackerAppContent() {
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<ScreenTab>('home');
  const [isScrolled, setIsScrolled] = useState(false);

  const [settings, setSettings] = useState<AppSettings>({
    themeMode: 'light',
    userName: 'Aryan',
    monthlyBudget: 30000,
    currency: '₹',
    gestureEnabled: false,
    gestureType: 'overlay',
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const [addVisible, setAddVisible] = useState(false);
  const [newCatVisible, setNewCatVisible] = useState(false);
  const [shortcutVisible, setShortcutVisible] = useState(false);

  const tabFade = useRef(new Animated.Value(1)).current;
  const tabSlide = useRef(new Animated.Value(0)).current;
  const fabScale = useRef(new Animated.Value(1)).current;

  const theme = settings.themeMode === 'dark' ? DARK_THEME : LIGHT_THEME;

  useDoubleShake({
    enabled:
      ready &&
      settings.gestureEnabled &&
      !shortcutVisible &&
      !addVisible &&
      !newCatVisible,
    onDoubleShake: () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setShortcutVisible(true);
    },
  });

  const refreshData = useCallback(async () => {
    const [cats, txns, cfg] = await Promise.all([
      getCategories(),
      getTransactions(),
      getSettings(),
    ]);
    setCategories(cats);
    setTransactions(txns);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    (async () => {
      await initDatabase();
      await refreshData();
      setReady(true);

      const initialUrl = await Linking.getInitialURL();
      if (initialUrl && initialUrl.includes('quick-log')) {
        setShortcutVisible(true);
      }
    })();

    const sub = Linking.addEventListener('url', (event) => {
      if (event.url.includes('quick-log')) {
        setShortcutVisible(true);
      }
    });
    return () => sub.remove();
  }, [refreshData]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    if (y > 8 && !isScrolled) setIsScrolled(true);
    else if (y <= 8 && isScrolled) setIsScrolled(false);
  };

  const toggleTheme = async () => {
    const nextMode = settings.themeMode === 'light' ? 'dark' : 'light';
    setSettings((prev) => ({ ...prev, themeMode: nextMode }));
    await updateSettings({ themeMode: nextMode });
  };

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    await updateSettings(partial);
  };

  const switchTab = (tab: ScreenTab) => {
    if (tab === activeTab) return;
    setIsScrolled(false);
    setActiveTab(tab);
    tabFade.setValue(0.35);
    tabSlide.setValue(8);
    Animated.parallel([
      Animated.timing(tabFade, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(tabSlide, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const confirmDeleteTransaction = (id: number) => {
    Alert.alert(
      'Delete Transaction?',
      'Remove this entry from your offline history?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteTransaction(id);
            await refreshData();
          },
        },
      ]
    );
  };

  const headerMeta: Record<ScreenTab, { sub: string; title: string }> = {
    home: {
      sub: new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
      title: `${getGreeting()}, ${settings.userName}`,
    },
    calendar: { sub: 'Daily Log', title: 'Expense Calendar' },
    analytics: { sub: 'Visual Insights', title: 'Category' },
    settings: { sub: 'Offline Preferences', title: 'Tacker Settings' },
  };

  if (!ready) {
    return (
      <View style={[styles.loader, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="large" color={theme.mainComp} />
      </View>
    );
  }

  if (!settings.gestureEnabled) {
    return (
      <View style={[styles.root, { backgroundColor: theme.bgCanvas }]}>
        <StatusBar style={settings.themeMode === 'dark' ? 'light' : 'dark'} />
        <GestureGateScreen
          theme={theme}
          onComplete={async (gestureType: GestureType) => {
            await handleUpdateSettings({
              gestureEnabled: true,
              gestureType,
            });
          }}
        />
      </View>
    );
  }

  const initials = settings.userName
    .split(' ')
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2) || 'TK';

  return (
    <View style={[styles.root, { backgroundColor: theme.bgCanvas }]}>
      <StatusBar style={settings.themeMode === 'dark' ? 'light' : 'dark'} />

      {/* Consistent Top Header with Blur Effect on Scroll */}
      <View
        style={[
          styles.headerOuter,
          {
            paddingTop: insets.top + 8,
            borderBottomColor: isScrolled ? theme.border : 'transparent',
            borderBottomWidth: isScrolled ? 1 : 0,
          },
        ]}
      >
        {isScrolled && (
          <BlurView
            intensity={75}
            tint={settings.themeMode === 'dark' ? 'dark' : 'light'}
            experimentalBlurMethod="dimezisBlurView"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  settings.themeMode === 'dark'
                    ? 'rgba(5, 5, 5, 0.72)'
                    : 'rgba(232, 234, 237, 0.72)',
              },
            ]}
          />
        )}
        <View style={styles.headerInner}>
          <View style={styles.headerLeft}>
            <View style={[styles.avatar, { backgroundColor: theme.mainComp }]}>
              <Text style={[styles.avatarText, { color: theme.mainCompText }]}>
                {initials}
              </Text>
            </View>
            <View>
              <Text style={[styles.headerSub, { color: theme.textSecondary }]}>
                {headerMeta[activeTab].sub}
              </Text>
              <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
                {headerMeta[activeTab].title}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            {/* Single Theme Toggle Button */}
            <Pressable
              onPress={toggleTheme}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons
                name={settings.themeMode === 'dark' ? 'sunny' : 'moon'}
                size={16}
                color={theme.mainComp}
              />
            </Pressable>

            <Pressable
              onPress={() => setShortcutVisible(true)}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="flash" size={16} color={theme.mainComp} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Main Scrollable Content */}
      <ScrollView
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 100 + insets.bottom },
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
            currency={settings.currency}
            monthlyBudget={settings.monthlyBudget}
            categories={categories}
            transactions={transactions}
            onOpenAnalytics={() => switchTab('analytics')}
            onDeleteTransaction={confirmDeleteTransaction}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarScreen
            theme={theme}
            currency={settings.currency}
            categories={categories}
            transactions={transactions}
            onDeleteTransaction={confirmDeleteTransaction}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsScreen
            theme={theme}
            currency={settings.currency}
            categories={categories}
            transactions={transactions}
            onOpenNewCategory={() => setNewCatVisible(true)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            theme={theme}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onOpenShortcutPopup={() => setShortcutVisible(true)}
            onClearTransactions={async () => {
              await clearAllTransactions();
              await refreshData();
            }}
          />
        )}
        </Animated.View>
      </ScrollView>

      {/* Consistent 5-Tab Bottom Navigation Bar */}
      <View
        style={[
          styles.bottomNav,
          {
            backgroundColor: theme.navBg,
            borderTopColor: theme.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <Pressable
          onPress={() => switchTab('home')}
          style={styles.navItem}
        >
          <Ionicons
            name={activeTab === 'home' ? 'home' : 'home-outline'}
            size={18}
            color={activeTab === 'home' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'home' ? theme.mainComp : theme.textSecondary,
                fontWeight: activeTab === 'home' ? '800' : '600',
              },
            ]}
          >
            Home
          </Text>
        </Pressable>

        <Pressable
          onPress={() => switchTab('calendar')}
          style={styles.navItem}
        >
          <Ionicons
            name={activeTab === 'calendar' ? 'calendar' : 'calendar-outline'}
            size={18}
            color={activeTab === 'calendar' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'calendar' ? theme.mainComp : theme.textSecondary,
                fontWeight: activeTab === 'calendar' ? '800' : '600',
              },
            ]}
          >
            Calendar
          </Text>
        </Pressable>

        {/* Center Floating + Button */}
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
            onPress={() => setAddVisible(true)}
            style={[styles.fab, { backgroundColor: theme.mainComp }]}
          >
            <Ionicons name="add" size={24} color={theme.mainCompText} />
          </Pressable>
        </Animated.View>

        <Pressable
          onPress={() => switchTab('analytics')}
          style={styles.navItem}
        >
          <Ionicons
            name={activeTab === 'analytics' ? 'bar-chart' : 'bar-chart-outline'}
            size={18}
            color={activeTab === 'analytics' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'analytics' ? theme.mainComp : theme.textSecondary,
                fontWeight: activeTab === 'analytics' ? '800' : '600',
              },
            ]}
          >
            Charts
          </Text>
        </Pressable>

        <Pressable
          onPress={() => switchTab('settings')}
          style={styles.navItem}
        >
          <Ionicons
            name={activeTab === 'settings' ? 'settings' : 'settings-outline'}
            size={18}
            color={activeTab === 'settings' ? theme.mainComp : theme.textSecondary}
          />
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'settings' ? theme.mainComp : theme.textSecondary,
                fontWeight: activeTab === 'settings' ? '800' : '600',
              },
            ]}
          >
            Settings
          </Text>
        </Pressable>
      </View>

      {/* Modals */}
      <QuickAddModal
        visible={addVisible}
        categories={categories}
        theme={theme}
        currency={settings.currency}
        onClose={() => setAddVisible(false)}
        onOpenNewCategory={() => setNewCatVisible(true)}
        onSave={async (data) => {
          await addTransaction(data);
          await refreshData();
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

      <ShortcutPopupModal
        visible={shortcutVisible}
        categories={categories}
        theme={theme}
        currency={settings.currency}
        onClose={() => setShortcutVisible(false)}
        onInstantSave={async (data) => {
          await addTransaction({
            amount: data.amount,
            type: 'expense',
            categoryId: data.categoryId,
            paymentMode: data.paymentMode,
            note: `${data.categoryName} (${data.paymentMode})`,
          });
          await refreshData();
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
  headerOuter: {
    zIndex: 10,
    paddingBottom: 10,
    paddingHorizontal: 16,
    overflow: 'hidden',
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '800' },
  headerSub: { fontSize: 11, fontWeight: '500' },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  bottomNav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    width: 56,
  },
  navLabel: { fontSize: 10 },
  fab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    marginTop: -22,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
});
