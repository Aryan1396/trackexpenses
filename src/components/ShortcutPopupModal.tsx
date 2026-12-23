import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Category, EntryType, PaymentMode } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, sanitizeAmountInput } from '../utils/format';

interface ShortcutPopupModalProps {
  visible: boolean;
  categories: Category[];
  theme: ThemePalette;
  currency: string;
  onClose: () => void;
  onInstantSave: (data: {
    amount: number;
    type: EntryType;
    paymentMode: PaymentMode;
    categoryId: number;
    categoryName: string;
    categoryEmoji: string;
  }) => Promise<void>;
}

export function ShortcutPopupModal({
  visible,
  categories,
  theme,
  currency,
  onClose,
  onInstantSave,
}: ShortcutPopupModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [amountText, setAmountText] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [savedSummary, setSavedSummary] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scaleAnim = useRef(new Animated.Value(0.94)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setStep(1);
      setEntryType('expense');
      setAmountText('');
      setSavedSummary('');
      setError('');
      scaleAnim.setValue(0.94);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 7,
          tension: 90,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
      timerRef.current = setTimeout(() => inputRef.current?.focus(), 140);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible, scaleAnim, opacityAnim]);

  const parsedAmount = parseFloat(amountText) || 0;

  const handleSelectMode = (mode: PaymentMode) => {
    if (parsedAmount <= 0) {
      setError('Enter an amount greater than 0 first.');
      return;
    }
    setError('');
    Haptics.selectionAsync().catch(() => {});
    setPaymentMode(mode);
    setStep(2);
  };

  const handleTapCategory = async (cat: Category) => {
    if (parsedAmount <= 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    await onInstantSave({
      amount: parsedAmount,
      type: entryType,
      paymentMode,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryEmoji: cat.emoji,
    });
    setSavedSummary(
      `Saved ${formatCurrency(parsedAmount, currency)} • ${paymentMode} • ${cat.emoji} ${cat.name}`
    );
    setStep(3);
    timerRef.current = setTimeout(() => {
      onClose();
    }, 900);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdropWrap}>
        <BlurView
          intensity={28}
          tint={theme.mode === 'dark' ? 'dark' : 'light'}
          experimentalBlurMethod="dimezisBlurView"
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.dimOverlay} />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardWrap}
        >
          <Animated.View
            style={[
              styles.card,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
                opacity: opacityAnim,
                transform: [{ scale: scaleAnim }],
              },
            ]}
          >
            {/* Header */}
            <View style={styles.header}>
              <View>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  {step === 1
                    ? 'Enter the amount'
                    : step === 2
                    ? 'Select Category'
                    : 'Saved'}
                </Text>
                {step === 2 && (
                  <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                    {formatCurrency(parsedAmount, currency)} • {paymentMode}
                  </Text>
                )}
              </View>
              <Pressable
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: theme.bgSubtle }]}
              >
                <Text style={[styles.closeText, { color: theme.textSecondary }]}>✕</Text>
              </Pressable>
            </View>

            {step === 1 && (
              <View style={styles.stepBody}>
                <View
                  style={[
                    styles.typeRow,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  {(['expense', 'income'] as EntryType[]).map((t) => {
                    const active = entryType === t;
                    return (
                      <Pressable
                        key={t}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setEntryType(t);
                        }}
                        style={[
                          styles.typeChip,
                          active && { backgroundColor: theme.mainComp },
                        ]}
                      >
                        <Text
                          style={[
                            styles.typeChipText,
                            { color: active ? theme.mainCompText : theme.textSecondary },
                          ]}
                        >
                          {t === 'expense' ? 'Expense' : 'Income'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View
                  style={[
                    styles.amountBox,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.currencyPrefix, { color: theme.textSecondary }]}>
                    {currency}
                  </Text>
                  <TextInput
                    ref={inputRef}
                    value={amountText}
                    onChangeText={(t) => {
                      setError('');
                      setAmountText(sanitizeAmountInput(t));
                    }}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.amountInput, { color: theme.textPrimary }]}
                  />
                </View>

                {error ? (
                  <Text style={[styles.hint, { color: theme.expense }]}>{error}</Text>
                ) : (
                  <Text style={[styles.hint, { color: theme.textSecondary }]}>
                    Payment Mode
                  </Text>
                )}

                {/* All 3 Payment Mode buttons unhighlighted & uniform */}
                <View style={styles.modeGrid}>
                  {(['UPI', 'Cash', 'Card'] as PaymentMode[]).map((mode) => {
                    const icon = mode === 'UPI' ? '📱' : mode === 'Cash' ? '💵' : '💳';
                    return (
                      <Pressable
                        key={mode}
                        onPress={() => handleSelectMode(mode)}
                        style={[
                          styles.modeBtn,
                          {
                            backgroundColor: theme.bgSubtle,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text style={[styles.modeText, { color: theme.textPrimary }]}>
                          {icon} {mode}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {step === 2 && (
              <View style={styles.stepBody}>
                <View style={styles.step2Top}>
                  <Pressable
                    onPress={() => setStep(1)}
                    style={[
                      styles.backPill,
                      { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.backBtn, { color: theme.textPrimary }]}>
                      ‹ Change Amount
                    </Text>
                  </Pressable>
                  <Text style={[styles.tapSaveHint, { color: theme.textSecondary }]}>
                    Tap to save instantly
                  </Text>
                </View>

                <ScrollView
                  style={styles.catScroll}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.catGrid}
                >
                  {categories.map((cat) => (
                    <Pressable
                      key={cat.id}
                      onPress={() => handleTapCategory(cat)}
                      style={[
                        styles.catRowCard,
                        {
                          backgroundColor: theme.bgSubtle,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.catEmojiBadge,
                          { backgroundColor: theme.bgCard, borderColor: theme.border },
                        ]}
                      >
                        <Text style={styles.catEmoji}>{cat.emoji}</Text>
                      </View>
                      <View style={styles.catTextWrap}>
                        <Text
                          numberOfLines={1}
                          style={[styles.catName, { color: theme.textPrimary }]}
                        >
                          {cat.name}
                        </Text>
                        <View style={styles.catDotRow}>
                          <View
                            style={[styles.catDot, { backgroundColor: cat.color }]}
                          />
                          <Text
                            style={[styles.catSub, { color: theme.textSecondary }]}
                          >
                            Tap to log
                          </Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {step === 3 && (
              <View style={styles.savedWrap}>
                <Text style={styles.savedCheck}>✅</Text>
                <Text style={[styles.savedMsg, { color: theme.textPrimary }]}>
                  {savedSummary}
                </Text>
              </View>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  dimOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.20)',
  },
  keyboardWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 26,
    padding: 18,
    borderWidth: 1,
    gap: 14,
    elevation: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
  },
  subtitle: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepBody: {
    gap: 12,
  },
  typeRow: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  typeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  typeChipText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 4,
  },
  currencyPrefix: {
    fontSize: 26,
    fontWeight: '800',
  },
  amountInput: {
    fontSize: 34,
    fontFamily: FONTS.extraBold,
    minWidth: 80,
    textAlign: 'center',
  },
  hint: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    textAlign: 'center',
  },
  modeGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  step2Top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  backBtn: {
    fontSize: 11,
    fontWeight: '700',
  },
  tapSaveHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  catScroll: {
    maxHeight: 270,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  catRowCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  catEmojiBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: {
    fontSize: 17,
  },
  catTextWrap: {
    flex: 1,
    gap: 2,
  },
  catName: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
  },
  catDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  catDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  catSub: {
    fontSize: 10,
    fontWeight: '500',
  },
  savedWrap: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 6,
  },
  savedCheck: {
    fontSize: 28,
  },
  savedMsg: {
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
});
