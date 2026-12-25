import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Account, Category, PeriodType, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, formatTime, getGreeting, toDateKey } from '../utils/format';
import { formatPaise, fromPaise } from '../domain/money';
import { computeFinancialSummary, getSpendingContributionPaise } from '../domain/financialSummary';
import { BarDatum, TrendBarChart } from '../components/TrendBarChart';
import { HeroCircleBackdrop } from '../components/HeroCircleBackdrop';

interface HomeScreenProps {
  theme: ThemePalette;
  userName: string;
  currency: string;
  monthlyBudget: number;
  categories: Category[];
  transactions: Transaction[];
  accounts?: Account[];
  pendingCount?: number;
  scrollY: Animated.Value;
  onOpenAnalytics: () => void;
  onEditTransaction: (txn: Transaction) => void;
  onDeleteTransaction: (id: number) => void;
  onAddExpense?: () => void;
  onAddIncome?: () => void;
  onOpenAccounts?: () => void;
  onOpenPlan?: () => void;
  onOpenKhata?: () => void;
  onOpenInvest?: () => void;
  investedCostPaise?: number;
  blockedMandatePaise?: number;
  onOpenPending?: () => void;
  onDoubleTapHero?: () => void;
}

export function HomeScreen({
  theme,
  userName,
  currency,
  monthlyBudget,
  categories,
  transactions,
  accounts = [],
  pendingCount = 0,
  scrollY,
  onOpenAnalytics,
  onEditTransaction,
  onDeleteTransaction,
  onAddExpense,
  onAddIncome,
  onOpenAccounts,
  onOpenPlan,
  onOpenKhata,
  onOpenInvest,
  investedCostPaise = 0,
  blockedMandatePaise = 0,
  onOpenPending,
  onDoubleTapHero,
}: HomeScreenProps) {
  const [period, setPeriod] = useState<PeriodType>('monthly');
  const [hideBalance, setHideBalance] = useState(false);
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return toDateKey(d);
  });
  const [customEnd, setCustomEnd] = useState(() => toDateKey(new Date()));

  const lastHeroTapRef = useRef(0);
  const heroScale = useRef(new Animated.Value(1)).current;
  const sheetSlide = useRef(new Animated.Value(20)).current;
  const sheetFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(sheetSlide, {
        toValue: 0,
        friction: 8,
        tension: 60,
        useNativeDriver: true,
      }),
      Animated.timing(sheetFade, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start();
  }, [sheetSlide, sheetFade]);

  const handleHeroPress = () => {
    Animated.sequence([
      Animated.timing(heroScale, { toValue: 0.98, duration: 80, useNativeDriver: true }),
      Animated.spring(heroScale, { toValue: 1, friction: 5, useNativeDriver: true }),
    ]).start();

    if (!onDoubleTapHero) return;
    const now = Date.now();
    if (now - lastHeroTapRef.current < 380) {
      lastHeroTapRef.current = 0;
      onDoubleTapHero();
    } else {
      lastHeroTapRef.current = now;
    }
  };

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const todayKey = toDateKey(new Date());

  const { filteredTxns, periodLabel, periodBudget, barData } = useMemo(() => {
    const now = new Date();
    const todayStr = toDateKey(now);

    if (period === 'daily') {
      const dayTxns = transactions.filter((t) => t.date === todayStr);
      const barPaise = [0, 0, 0, 0];
      dayTxns.forEach((t) => {
        const contrib = getSpendingContributionPaise(t);
        if (contrib === 0) return;
        const hr = new Date(t.createdAt).getHours();
        if (Number.isNaN(hr) || hr < 12) barPaise[0] += contrib;
        else if (hr < 17) barPaise[1] += contrib;
        else if (hr < 21) barPaise[2] += contrib;
        else barPaise[3] += contrib;
      });
      const bars: BarDatum[] = [
        { label: 'Morn', value: Math.max(0, fromPaise(barPaise[0])) },
        { label: 'Noon', value: Math.max(0, fromPaise(barPaise[1])) },
        { label: 'Eve', value: Math.max(0, fromPaise(barPaise[2])) },
        { label: 'Night', value: Math.max(0, fromPaise(barPaise[3])) },
      ];
      return {
        filteredTxns: dayTxns,
        periodLabel: "Today's Spending",
        periodBudget: Math.round(monthlyBudget / 30),
        barData: bars,
      };
    }

    if (period === 'weekly') {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - 6);
      const startKey = toDateKey(weekStart);
      const weekTxns = transactions.filter((t) => t.date >= startKey && t.date <= todayStr);
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const bars: BarDatum[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = toDateKey(d);
        const dayTxns = weekTxns.filter((t) => t.date === key);
        bars.push({
          label: dayNames[d.getDay()],
          value: Math.max(0, computeFinancialSummary(dayTxns).netExpense),
        });
      }
      return {
        filteredTxns: weekTxns,
        periodLabel: "This Week's Spending",
        periodBudget: Math.round(monthlyBudget / 4),
        barData: bars,
      };
    }

    if (period === 'custom') {
      const rangeStart = customStart <= customEnd ? customStart : customEnd;
      const rangeEnd = customStart <= customEnd ? customEnd : customStart;
      const customTxns = transactions.filter(
        (t) => t.date >= rangeStart && t.date <= rangeEnd
      );
      const grouped = new Map<string, number>();
      customTxns.forEach((t) => {
        const contrib = getSpendingContributionPaise(t);
        if (contrib === 0) return;
        const short = t.date.slice(5);
        grouped.set(short, (grouped.get(short) ?? 0) + contrib);
      });
      const bars: BarDatum[] = Array.from(grouped.entries())
        .slice(0, 6)
        .reverse()
        .map(([label, paise]) => ({ label, value: Math.max(0, fromPaise(paise)) }));
      if (bars.length === 0) {
        bars.push({ label: 'Range', value: 0 });
      }
      return {
        filteredTxns: customTxns,
        periodLabel: `Custom (${rangeStart.slice(5)} → ${rangeEnd.slice(5)})`,
        periodBudget: monthlyBudget,
        barData: bars,
      };
    }

    const monthPrefix = todayStr.slice(0, 7);
    const monthTxns = transactions.filter((t) => t.date.startsWith(monthPrefix));
    const weekSumsPaise = [0, 0, 0, 0];
    monthTxns.forEach((t) => {
      const contrib = getSpendingContributionPaise(t);
      if (contrib === 0) return;
      const dayNum = parseInt(t.date.slice(8, 10), 10) || 1;
      const wIdx = Math.min(3, Math.floor((dayNum - 1) / 7));
      weekSumsPaise[wIdx] += contrib;
    });
    return {
      filteredTxns: monthTxns,
      periodLabel: now.toLocaleString('en-US', { month: 'long' }) + ' Spent',
      periodBudget: monthlyBudget,
      barData: [
        { label: 'W1', value: Math.max(0, fromPaise(weekSumsPaise[0])) },
        { label: 'W2', value: Math.max(0, fromPaise(weekSumsPaise[1])) },
        { label: 'W3', value: Math.max(0, fromPaise(weekSumsPaise[2])) },
        { label: 'W4', value: Math.max(0, fromPaise(weekSumsPaise[3])) },
      ],
    };
  }, [period, transactions, monthlyBudget, customStart, customEnd]);

  const { totalExpense, totalIncome } = useMemo(() => {
    const s = computeFinancialSummary(filteredTxns);
    return { totalExpense: s.netExpense, totalIncome: s.income };
  }, [filteredTxns]);

  const budgetPct = Math.min(
    100,
    Math.round((totalExpense / Math.max(periodBudget, 1)) * 100)
  );
  const remainingBudget = Math.max(0, periodBudget - totalExpense);
  const savedAmount =
    totalIncome > 0
      ? Math.max(0, totalIncome - totalExpense)
      : Math.max(0, periodBudget - totalExpense);

  const topCategories = useMemo(() => {
    const totalsPaise = new Map<number, number>();
    filteredTxns.forEach((t) => {
      const contrib = getSpendingContributionPaise(t);
      if (contrib === 0) return;
      totalsPaise.set(t.categoryId, (totalsPaise.get(t.categoryId) ?? 0) + contrib);
    });
    return categories
      .map((c) => ({ ...c, spent: Math.max(0, fromPaise(totalsPaise.get(c.id) ?? 0)) }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 3);
  }, [categories, filteredTxns]);

  const todayTxns = useMemo(
    () => transactions.filter((t) => t.date === todayKey),
    [transactions, todayKey]
  );

  const todayTotal = useMemo(
    () => computeFinancialSummary(todayTxns).netExpense,
    [todayTxns]
  );

  // Scroll parallax for Big Editorial Greeting
  const greetingOpacity = scrollY.interpolate({
    inputRange: [0, 80],
    outputRange: [1, 0.12],
    extrapolate: 'clamp',
  });
  const greetingTranslate = scrollY.interpolate({
    inputRange: [0, 80],
    outputRange: [0, -14],
    extrapolate: 'clamp',
  });
  const greetingScale = scrollY.interpolate({
    inputRange: [0, 80],
    outputRange: [1, 0.94],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.root}>
      {/* Big Bold Editorial Greeting on Canvas */}
      <Animated.View
        style={[
          styles.greetingWrap,
          {
            opacity: greetingOpacity,
            transform: [
              { translateY: greetingTranslate },
              { scale: greetingScale },
            ],
          },
        ]}
      >
        <View style={styles.helloNameRow}>
          <Text style={[styles.helloLabel, { color: theme.textSecondary }]}>
            Hello,
          </Text>
          <Text
            style={[styles.bigName, { color: theme.mainComp }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {userName}.
          </Text>
        </View>
        <Text style={[styles.remainingLine, { color: theme.textSecondary }]}>
          {getGreeting()} • You have{' '}
          <Text style={{ color: theme.income, fontFamily: FONTS.extraBold }}>
            {formatCurrency(remainingBudget, currency)}
          </Text>{' '}
          left in your budget
        </Text>
      </Animated.View>

      {/* Rounded-Up Native Sheet Container */}
      <Animated.View
        style={[
          styles.sheet,
          {
            backgroundColor: theme.bgCard,
            borderColor: theme.border,
            opacity: sheetFade,
            transform: [{ translateY: sheetSlide }],
          },
        ]}
      >
        {/* Period Switcher */}
        <View style={[styles.periodCard, { backgroundColor: theme.bgSubtle }]}>
          {(['daily', 'weekly', 'monthly', 'custom'] as PeriodType[]).map((p) => {
            const active = period === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPeriod(p)}
                style={[
                  styles.periodBtn,
                  active && { backgroundColor: theme.mainComp },
                ]}
              >
                <Text
                  style={[
                    styles.periodText,
                    { color: active ? theme.mainCompText : theme.textSecondary },
                  ]}
                >
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Custom Date Range */}
        {period === 'custom' && (
          <View
            style={[
              styles.customBar,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.customLabel, { color: theme.mainComp }]}>Range:</Text>
            <TextInput
              value={customStart}
              onChangeText={setCustomStart}
              placeholder="YYYY-MM-DD"
              style={[
                styles.dateInput,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />
            <Text style={{ color: theme.textSecondary }}>→</Text>
            <TextInput
              value={customEnd}
              onChangeText={setCustomEnd}
              placeholder="YYYY-MM-DD"
              style={[
                styles.dateInput,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />
          </View>
        )}

        {/* Main Component: Big Typography Hero Card */}
        <Animated.View style={{ transform: [{ scale: heroScale }] }}>
          <Pressable
            onPress={handleHeroPress}
            style={[
              styles.heroCard,
              {
                backgroundColor: theme.heroBg,
                borderWidth: 1,
                borderColor: theme.heroOutline,
              },
            ]}
          >
            <HeroCircleBackdrop theme={theme} />
            <View style={[styles.heroTop, { zIndex: 1 }]}>
              <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
                {periodLabel.toUpperCase()}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  onPress={() => setHideBalance((v) => !v)}
                  hitSlop={8}
                  style={[styles.heroBadge, { backgroundColor: theme.heroChip }]}
                >
                  <Ionicons
                    name={hideBalance ? 'eye-off-outline' : 'eye-outline'}
                    size={13}
                    color={theme.heroText}
                  />
                </Pressable>
                <View style={[styles.heroBadge, { backgroundColor: theme.heroChip }]}>
                  <Text style={[styles.heroBadgeText, { color: theme.heroText }]}>
                    {budgetPct}% used
                  </Text>
                </View>
              </View>
            </View>

            <Text style={[styles.heroAmount, { color: theme.heroText }]}>
              {hideBalance ? `${currency} •••••` : formatCurrency(totalExpense, currency)}
            </Text>

            <View style={[styles.progressTrack, { backgroundColor: theme.heroChip }]}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${budgetPct}%`, backgroundColor: theme.heroProgress },
                ]}
              />
            </View>

            <View style={[styles.heroFooter, { borderTopColor: theme.heroDivider }]}>
              <Pressable
                onPress={onAddIncome}
                style={[styles.heroStat, { backgroundColor: theme.heroChip }]}
              >
                <View style={[styles.statIcon, { backgroundColor: '#10B981' }]}>
                  <Ionicons name="arrow-down" size={12} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={[styles.statLabel, { color: theme.heroSub }]}>
                    Income {onAddIncome ? '+' : ''}
                  </Text>
                  <Text style={[styles.statVal, { color: theme.heroText }]}>
                    {hideBalance ? `${currency} ••••` : formatCurrency(totalIncome, currency)}
                  </Text>
                </View>
              </Pressable>

              <View style={[styles.heroStat, { backgroundColor: theme.heroChip }]}>
                <View style={[styles.statIcon, { backgroundColor: '#F59E0B' }]}>
                  <Ionicons name="wallet" size={12} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={[styles.statLabel, { color: theme.heroSub }]}>
                    {totalIncome > 0 ? 'Saved' : 'Budget Left'}
                  </Text>
                  <Text style={[styles.statVal, { color: theme.heroText }]}>
                    {hideBalance ? `${currency} ••••` : formatCurrency(savedAmount, currency)}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        </Animated.View>

        {/* Quick Actions Row */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={onAddExpense}
            style={[
              styles.quickActionBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Ionicons name="arrow-up-circle-outline" size={16} color={theme.expense} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Expense
            </Text>
          </Pressable>
          <Pressable
            onPress={onAddIncome}
            style={[
              styles.quickActionBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Ionicons name="arrow-down-circle-outline" size={16} color={theme.income} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Income
            </Text>
          </Pressable>
          <Pressable
            onPress={onOpenInvest ?? onOpenPlan}
            style={[
              styles.quickActionBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Ionicons name="trending-up-outline" size={16} color={theme.mainComp} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Invest
            </Text>
          </Pressable>
          <Pressable
            onPress={onOpenKhata}
            style={[
              styles.quickActionBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Ionicons name="people-outline" size={16} color={theme.mainComp} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Split bill
            </Text>
          </Pressable>
        </View>

        {/* Pending Approvals Shortcut */}
        {pendingCount > 0 && (
          <Pressable
            onPress={onOpenPending}
            style={[
              styles.pendingBanner,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="time-outline" size={18} color="#D97706" />
              <Text style={[styles.pendingBannerText, { color: theme.textPrimary }]}>
                Pending Approvals
              </Text>
            </View>
            <View style={[styles.pendingCountPill, { backgroundColor: '#D9770622' }]}>
              <Text style={[styles.pendingCountText, { color: '#D97706' }]}>
                {pendingCount}
              </Text>
            </View>
          </Pressable>
        )}

        {/* Available Cash / Accounts Summary */}
        {accounts.length > 0 && (() => {
          const liquidAccounts = accounts.filter((a) => !a.isArchived && a.kind !== 'credit_card');
          const cardAccounts = accounts.filter((a) => !a.isArchived && a.kind === 'credit_card');
          const liquidCashPaise = liquidAccounts.reduce((s, a) => s + a.currentBalancePaise, 0);
          const availableCashPaise = Math.max(0, liquidCashPaise - blockedMandatePaise);
          const cardDuePaise = cardAccounts.reduce(
            (s, a) => s + Math.max(0, -a.currentBalancePaise),
            0
          );
          return (
            <Pressable
              onPress={onOpenAccounts}
              style={[
                styles.pendingBanner,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <Ionicons name="wallet-outline" size={18} color={theme.mainComp} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pendingBannerText, { color: theme.textPrimary }]}>
                    Available cash •{' '}
                    {hideBalance ? `${currency} ••••` : formatPaise(availableCashPaise, currency)}
                  </Text>
                  {cardDuePaise > 0 && !hideBalance && (
                    <Text style={{ fontSize: 11, fontFamily: FONTS.medium, color: theme.expense }}>
                      Card due: {formatPaise(cardDuePaise, currency)} • After card:{' '}
                      {formatPaise(Math.max(0, availableCashPaise - cardDuePaise), currency)}
                    </Text>
                  )}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
            </Pressable>
          );
        })()}

        {/* Invested at Cost Summary (hidden until relevant) */}
        {(investedCostPaise > 0 || blockedMandatePaise > 0) && (
          <Pressable
            onPress={onOpenInvest}
            style={[
              styles.pendingBanner,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="trending-up-outline" size={18} color={theme.mainComp} />
              <Text style={[styles.pendingBannerText, { color: theme.textPrimary }]}>
                Invested at cost •{' '}
                {hideBalance ? `${currency} ••••` : formatPaise(investedCostPaise, currency)}
                {blockedMandatePaise > 0 && !hideBalance
                  ? ` (${formatPaise(blockedMandatePaise, currency)} IPO blocked)`
                  : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
          </Pressable>
        )}

        {/* Multicolor Spending Trend */}
        <View
          style={[
            styles.innerCard,
            { backgroundColor: theme.bgSubtle, borderColor: theme.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <View style={styles.cardTitleWrap}>
              <View style={[styles.smallIconBox, { backgroundColor: '#0EA5E922' }]}>
                <Ionicons name="trending-up" size={14} color="#0EA5E9" />
              </View>
              <View>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  Spending Trend
                </Text>
                <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                  Expense per period
                </Text>
              </View>
            </View>
            <View style={[styles.avgPill, { backgroundColor: theme.bgCard }]}>
              <Text style={[styles.avgText, { color: '#0EA5E9' }]}>
                {filteredTxns.filter((t) => t.type === 'expense').length} txns
              </Text>
            </View>
          </View>
          <TrendBarChart data={barData} theme={theme} currency={currency} />
        </View>

        {/* Top Categories with Colored Emoji Badges */}
        <View
          style={[
            styles.innerCard,
            { backgroundColor: theme.bgSubtle, borderColor: theme.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Top Categories
            </Text>
            <Pressable onPress={onOpenAnalytics}>
              <Text style={[styles.seeAll, { color: theme.mainComp }]}>
                All {categories.length} →
              </Text>
            </Pressable>
          </View>

          <View style={styles.catList}>
            {topCategories.map((c) => {
              const pct =
                totalExpense > 0
                  ? Math.min(100, Math.round((c.spent / totalExpense) * 100))
                  : 0;
              return (
                <View key={c.id} style={styles.catRow}>
                  <View
                    style={[
                      styles.emojiBox,
                      { backgroundColor: `${c.color}22` },
                    ]}
                  >
                    <Text style={styles.emoji}>{c.emoji}</Text>
                  </View>
                  <View style={styles.catInfo}>
                    <View style={styles.catTopLine}>
                      <Text style={[styles.catName, { color: theme.textPrimary }]}>
                        {c.name}
                      </Text>
                      <Text style={[styles.catAmt, { color: theme.textPrimary }]}>
                        {formatCurrency(c.spent, currency)}{' '}
                        <Text
                          style={{
                            color: theme.textSecondary,
                            fontFamily: FONTS.medium,
                          }}
                        >
                          ({pct}%)
                        </Text>
                      </Text>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: theme.bgCard }]}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${pct}%`, backgroundColor: c.color },
                        ]}
                      />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Today's Transactions */}
        <View
          style={[
            styles.innerCard,
            { backgroundColor: theme.bgSubtle, borderColor: theme.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Today</Text>
            <View style={[styles.todayPill, { backgroundColor: theme.bgCard }]}>
              <Text style={[styles.todayTotal, { color: theme.expense }]}>
                -{formatCurrency(todayTotal, currency)}
              </Text>
            </View>
          </View>

          {todayTxns.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No transactions logged today. Tap + or shake to add!
            </Text>
          ) : (
            <View>
              {todayTxns.map((t, idx) => {
                const cat = catMap.get(t.categoryId);
                const isExp = t.type === 'expense';
                const badgeTint = cat ? `${cat.color}22` : theme.bgCard;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => onEditTransaction(t)}
                    onLongPress={() => onDeleteTransaction(t.id)}
                    style={[
                      styles.txnRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                    ]}
                  >
                    <View style={styles.txnLeft}>
                      <View style={[styles.emojiBox, { backgroundColor: badgeTint }]}>
                        <Text style={styles.emoji}>{cat?.emoji ?? '💸'}</Text>
                      </View>
                      <View>
                        <Text style={[styles.txnTitle, { color: theme.textPrimary }]}>
                          {t.note || cat?.name || 'Transaction'}
                        </Text>
                        <Text style={[styles.txnMeta, { color: theme.textSecondary }]}>
                          {cat?.name ?? 'Other'} • {t.paymentMode} • {t.date}
                          {formatTime(t.createdAt) ? ` • ${formatTime(t.createdAt)}` : ''}
                          {t.splitExpenseId ? ' • Split' : ''}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.txnAmount,
                        { color: isExp ? theme.expense : theme.income },
                      ]}
                    >
                      {isExp ? '-' : '+'}
                      {formatCurrency(t.amount, currency)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* More Actions */}
        <View
          style={[
            styles.innerCard,
            { backgroundColor: theme.bgSubtle, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            More actions
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={onOpenAccounts}
              style={[
                styles.quickActionBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="swap-horizontal-outline" size={15} color={theme.mainComp} />
              <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
                Transfer
              </Text>
            </Pressable>
            <Pressable
              onPress={onOpenPending}
              style={[
                styles.quickActionBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="return-down-back-outline" size={15} color={theme.income} />
              <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
                Review
              </Text>
            </Pressable>
            <Pressable
              onPress={onOpenKhata}
              style={[
                styles.quickActionBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="cash-outline" size={15} color={theme.mainComp} />
              <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
                Loans
              </Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 4 },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
  },
  quickActionText: { fontSize: 12, fontFamily: FONTS.bold },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  pendingBannerText: { fontSize: 13, fontFamily: FONTS.bold },
  pendingCountPill: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pendingCountText: { fontSize: 12, fontFamily: FONTS.extraBold },
  greetingWrap: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 26,
  },
  helloNameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  helloLabel: {
    fontSize: 16,
    fontFamily: FONTS.semiBold,
  },
  bigName: {
    fontSize: 40,
    fontFamily: FONTS.displayBold,
    letterSpacing: -0.8,
    lineHeight: 46,
    flexShrink: 1,
  },
  remainingLine: {
    fontSize: 13,
    fontFamily: FONTS.semiBold,
    marginTop: 8,
  },
  sheet: {
    borderRadius: 30,
    borderWidth: 1,
    marginHorizontal: 10,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 14,
  },
  periodCard: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    gap: 4,
  },
  periodBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  periodText: { fontSize: 12, fontFamily: FONTS.bold },
  customBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  customLabel: { fontSize: 12, fontFamily: FONTS.extraBold },
  dateInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontFamily: FONTS.semiBold,
  },
  heroCard: {
    borderRadius: 28,
    overflow: 'hidden',
    padding: 18,
    gap: 12,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: { fontSize: 11, fontFamily: FONTS.bold, letterSpacing: 0.8 },
  heroBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 99,
  },
  heroBadgeText: { fontSize: 11, fontFamily: FONTS.bold },
  heroAmount: { fontSize: 38, fontFamily: FONTS.extraBold, letterSpacing: -1, lineHeight: 44 },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  heroFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  heroStat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
  },
  statIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statLabel: { fontSize: 10, fontFamily: FONTS.semiBold },
  statVal: { fontSize: 13, fontFamily: FONTS.extraBold },
  innerCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 14, fontFamily: FONTS.extraBold },
  cardSub: { fontSize: 11, fontFamily: FONTS.medium },
  avgPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  avgText: { fontSize: 11, fontFamily: FONTS.bold },
  seeAll: { fontSize: 12, fontFamily: FONTS.extraBold },
  catList: { gap: 12 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emojiBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 17 },
  catInfo: { flex: 1, gap: 5 },
  catTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catName: { fontSize: 13, fontFamily: FONTS.bold },
  catAmt: { fontSize: 12, fontFamily: FONTS.bold },
  barTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  todayPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  todayTotal: { fontSize: 12, fontFamily: FONTS.extraBold },
  emptyText: { fontSize: 12, fontFamily: FONTS.medium, textAlign: 'center', paddingVertical: 12 },
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  txnLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  txnTitle: { fontSize: 13, fontFamily: FONTS.bold },
  txnMeta: { fontSize: 11, fontFamily: FONTS.medium },
  txnAmount: { fontSize: 13, fontFamily: FONTS.extraBold },
  pendingItem: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  pendingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pendingAmt: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
  },
  pendingMeta: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    marginTop: 2,
  },
  dismissBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingCatRow: {
    flexDirection: 'row',
    gap: 6,
  },
  pendingCatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  pendingCatText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
});
