import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppSettings } from '../types';
import { ThemePalette } from '../theme/colors';
import { formatCurrency } from '../utils/format';

interface SettingsScreenProps {
  theme: ThemePalette;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onOpenShortcutPopup: () => void;
  onClearTransactions: () => Promise<void>;
}

export function SettingsScreen({
  theme,
  settings,
  onUpdateSettings,
  onOpenShortcutPopup,
  onClearTransactions,
}: SettingsScreenProps) {
  const [nameInput, setNameInput] = useState(settings.userName);
  const [budgetInput, setBudgetInput] = useState(String(settings.monthlyBudget));

  useEffect(() => {
    setNameInput(settings.userName);
    setBudgetInput(String(settings.monthlyBudget));
  }, [settings.userName, settings.monthlyBudget]);

  const handleSaveProfile = async () => {
    await onUpdateSettings({
      userName: nameInput.trim() || 'Aryan',
      monthlyBudget: parseInt(budgetInput, 10) || 30000,
    });
    Alert.alert('Saved', 'Your offline preferences have been updated.');
  };

  const handleClear = () => {
    Alert.alert(
      'Clear All Transactions?',
      'This deletes all locally stored transactions on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => {
            onClearTransactions();
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Android Shortcut Card */}
      <Pressable
        onPress={onOpenShortcutPopup}
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.rowLeft}>
          <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
            <Text style={styles.emoji}>⚡</Text>
          </View>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>
              Android Quick-Log Shortcut
            </Text>
            <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
              Test 2-step instant-save popup (Amount + Mode → Tap Category)
            </Text>
          </View>
        </View>
        <Text style={[styles.actionLink, { color: theme.mainComp }]}>Open ›</Text>
      </Pressable>

      {/* Profile & Budget Settings */}
      <View
        style={[
          styles.formCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          Profile &amp; Offline Budget
        </Text>

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>Your Name</Text>
          <TextInput
            value={nameInput}
            onChangeText={setNameInput}
            style={[
              styles.input,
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
            Monthly Budget ({settings.currency} INR)
          </Text>
          <TextInput
            value={budgetInput}
            onChangeText={setBudgetInput}
            keyboardType="numeric"
            style={[
              styles.input,
              {
                backgroundColor: theme.bgSubtle,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>

        <Pressable
          onPress={handleSaveProfile}
          style={[styles.saveBtn, { backgroundColor: theme.mainComp }]}
        >
          <Text style={[styles.saveText, { color: theme.mainCompText }]}>
            Save Preferences
          </Text>
        </Pressable>
      </View>

      {/* Offline Storage Info */}
      <View
        style={[
          styles.formCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.infoRow}>
          <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>
            💾 100% Offline SQLite
          </Text>
          <Text style={[styles.badge, { color: theme.income }]}>No Internet Used</Text>
        </View>
        <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
          Currency: {settings.currency} INR • Current Limit:{' '}
          {formatCurrency(settings.monthlyBudget, settings.currency)}
        </Text>

        <Pressable
          onPress={handleClear}
          style={[
            styles.dangerBtn,
            { backgroundColor: theme.bgSubtle, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.dangerText, { color: theme.expense }]}>
            Clear All Transactions
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 16 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 13, fontWeight: '800' },
  rowSub: { fontSize: 11, fontWeight: '500', marginTop: 2 },
  actionLink: { fontSize: 12, fontWeight: '800', marginLeft: 8 },
  formCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  field: { gap: 5 },
  label: { fontSize: 11, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveText: { fontSize: 13, fontWeight: '800' },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: { fontSize: 11, fontWeight: '800' },
  dangerBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  dangerText: { fontSize: 12, fontWeight: '800' },
});
