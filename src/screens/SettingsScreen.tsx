import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppSettings, GestureType } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency } from '../utils/format';
import { ThemedDialogModal, ThemedDialogState } from '../components/ThemedDialogModal';
import {
  backupToGoogleDrive,
  getSignedInGoogleUser,
  GoogleDriveUser,
  hasExistingDriveBackup,
  restoreFromGoogleDrive,
  signInGoogleDrive,
  signOutGoogleDrive,
} from '../services/googleDriveBackup';

interface SettingsScreenProps {
  theme: ThemePalette;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onOpenShortcutPopup?: () => void;
  onClearTransactions: () => Promise<void>;
  onRefreshData: () => Promise<void>;
  onLogout?: () => Promise<void>;
}

export function SettingsScreen({
  theme,
  settings,
  onUpdateSettings,
  onClearTransactions,
  onRefreshData,
  onLogout,
}: SettingsScreenProps) {
  const [nameInput, setNameInput] = useState(settings.userName);
  const [budgetInput, setBudgetInput] = useState(String(settings.monthlyBudget));
  const [driveUser, setDriveUser] = useState<GoogleDriveUser | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [lastBackup, setLastBackup] = useState<string>('');
  const [dialog, setDialog] = useState<ThemedDialogState>({
    visible: false,
    title: '',
    message: '',
  });

  useEffect(() => {
    getSignedInGoogleUser().then((u) => setDriveUser(u));
  }, []);

  const parsedBudget = parseInt(budgetInput, 10) || 0;
  const hasProfileChanges =
    nameInput.trim() !== settings.userName ||
    parsedBudget !== settings.monthlyBudget;

  useEffect(() => {
    setNameInput(settings.userName);
    setBudgetInput(String(settings.monthlyBudget));
  }, [settings.userName, settings.monthlyBudget]);

  const handleSaveProfile = async () => {
    await onUpdateSettings({
      userName: nameInput.trim() || 'Aryan',
      monthlyBudget: parseInt(budgetInput, 10) || 30000,
    });
    setDialog({
      visible: true,
      title: 'Saved',
      message: 'Your offline preferences have been updated.',
      tone: 'success',
      confirmLabel: 'OK',
    });
  };

  const handleClear = () => {
    setDialog({
      visible: true,
      title: 'Clear All Transactions?',
      message: 'This deletes all locally stored transactions on this device.',
      icon: 'trash-outline',
      tone: 'danger',
      cancelLabel: 'Cancel',
      confirmLabel: 'Clear All',
      onConfirm: () => {
        onClearTransactions();
      },
    });
  };

  return (
    <View style={styles.container}>
      {/* Quick Gesture Switcher */}
      <View
        style={[
          styles.formCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          Active Quick Gesture
        </Text>
        <View style={styles.gestureGrid}>
          {(
            [
              { id: 'all', label: '✨ All Global' },
              { id: 'shake', label: '📳 Double Shake' },
              { id: 'overlay', label: '🫧 Floating ₹' },
            ] as Array<{ id: GestureType; label: string }>
          ).map((g) => {
            const active = settings.gestureType === g.id;
            return (
              <Pressable
                key={g.id}
                onPress={() => onUpdateSettings({ gestureType: g.id })}
                style={[
                  styles.gestureChip,
                  {
                    backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                    borderColor: active ? theme.mainComp : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.gestureChipText,
                    { color: active ? theme.mainCompText : theme.textPrimary },
                  ]}
                >
                  {g.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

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

        {hasProfileChanges && (
          <Pressable
            onPress={handleSaveProfile}
            style={[styles.saveBtn, { backgroundColor: theme.mainComp }]}
          >
            <Text style={[styles.saveText, { color: theme.mainCompText }]}>
              Save Preferences
            </Text>
          </Pressable>
        )}
      </View>

      {/* Google Drive Cloud Backup */}
      <View
        style={[
          styles.formCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.infoRow}>
          <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>
            ☁️ Google Drive Backup
          </Text>
          {driveBusy ? (
            <ActivityIndicator size="small" color={theme.mainComp} />
          ) : (
            <Text
              style={[
                styles.badge,
                { color: driveUser ? theme.income : theme.textSecondary },
              ]}
            >
              {driveUser ? 'Connected' : 'Not Connected'}
            </Text>
          )}
        </View>
        <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
          {driveUser
            ? `Signed in as ${driveUser.email}${
                lastBackup ? ` • Last backup: ${new Date(lastBackup).toLocaleTimeString()}` : ''
              }`
            : 'Back up your expenses & categories to your personal Google Drive.'}
        </Text>

        {!driveUser ? (
          <Pressable
            disabled={driveBusy}
            onPress={async () => {
              setDriveBusy(true);
              try {
                const user = await signInGoogleDrive();
                setDriveUser(user);
                const existing = await hasExistingDriveBackup();
                if (existing.exists) {
                  setDialog({
                    visible: true,
                    title: 'Existing Backup Found',
                    message: `Found a previous backup on ${user.email}. Restore it now?`,
                    icon: 'cloud-download-outline',
                    cancelLabel: 'Later',
                    confirmLabel: 'Restore',
                    onConfirm: async () => {
                      setDriveBusy(true);
                      try {
                        const res = await restoreFromGoogleDrive();
                        await onRefreshData();
                        setDialog({
                          visible: true,
                          title: 'Restored',
                          message: `Restored ${res.txnCount} transaction(s) from ${user.email}.`,
                          tone: 'success',
                          confirmLabel: 'Continue',
                        });
                      } catch (e: any) {
                        setDialog({
                          visible: true,
                          title: 'Restore Failed',
                          message: e?.message || 'Error',
                          tone: 'danger',
                          confirmLabel: 'OK',
                        });
                      } finally {
                        setDriveBusy(false);
                      }
                    },
                  });
                } else {
                  const res = await backupToGoogleDrive();
                  setLastBackup(res.modifiedTime);
                  setDialog({
                    visible: true,
                    title: 'Connected & Backed Up',
                    message: `Saved to ${user.email}`,
                    tone: 'success',
                    confirmLabel: 'OK',
                  });
                }
              } catch (err: any) {
                setDialog({
                  visible: true,
                  title: 'Google Drive',
                  message: err?.message || 'Sign-in failed.',
                  tone: 'danger',
                  confirmLabel: 'OK',
                });
              } finally {
                setDriveBusy(false);
              }
            }}
            style={[styles.saveBtn, { backgroundColor: theme.mainComp }]}
          >
            <Text style={[styles.saveText, { color: theme.mainCompText }]}>
              Connect Google Drive
            </Text>
          </Pressable>
        ) : (
          <View style={styles.gestureGrid}>
            <Pressable
              disabled={driveBusy}
              onPress={async () => {
                setDriveBusy(true);
                try {
                  const res = await backupToGoogleDrive();
                  setLastBackup(res.modifiedTime);
                  setDialog({
                    visible: true,
                    title: 'Backup Complete',
                    message: 'All data saved to Google Drive.',
                    tone: 'success',
                    confirmLabel: 'OK',
                  });
                } catch (err: any) {
                  setDialog({
                    visible: true,
                    title: 'Backup Failed',
                    message: err?.message || 'Check internet connection.',
                    tone: 'danger',
                    confirmLabel: 'OK',
                  });
                } finally {
                  setDriveBusy(false);
                }
              }}
              style={[
                styles.gestureChip,
                { backgroundColor: theme.mainComp, borderColor: theme.mainComp },
              ]}
            >
              <Text style={[styles.gestureChipText, { color: theme.mainCompText }]}>
                ☁️ Back Up Now
              </Text>
            </Pressable>

            <Pressable
              disabled={driveBusy}
              onPress={() => {
                setDialog({
                  visible: true,
                  title: 'Restore from Google Drive?',
                  message:
                    'This will replace your current local data with your latest Google Drive backup.',
                  icon: 'cloud-download-outline',
                  cancelLabel: 'Cancel',
                  confirmLabel: 'Restore',
                  onConfirm: async () => {
                    setDriveBusy(true);
                    try {
                      const res = await restoreFromGoogleDrive();
                      await onRefreshData();
                      setDialog({
                        visible: true,
                        title: 'Restored',
                        message: `Restored ${res.txnCount} transaction(s) from Google Drive.`,
                        tone: 'success',
                        confirmLabel: 'Continue',
                      });
                    } catch (err: any) {
                      setDialog({
                        visible: true,
                        title: 'Restore Failed',
                        message: err?.message || 'Could not restore backup.',
                        tone: 'danger',
                        confirmLabel: 'OK',
                      });
                    } finally {
                      setDriveBusy(false);
                    }
                  },
                });
              }}
              style={[
                styles.gestureChip,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.gestureChipText, { color: theme.textPrimary }]}>
                ⬇️ Restore
              </Text>
            </Pressable>

            <Pressable
              disabled={driveBusy}
              onPress={async () => {
                await signOutGoogleDrive();
                setDriveUser(null);
              }}
              style={[
                styles.gestureChip,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.gestureChipText, { color: theme.expense }]}>
                Disconnect
              </Text>
            </Pressable>
          </View>
        )}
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

        {onLogout && (
          <Pressable
            onPress={() => {
              setDialog({
                visible: true,
                title: 'Log Out of Tracker?',
                message:
                  'Signs out of Google Drive and returns to the Login screen. Your local data stays safe on this device.',
                icon: 'log-out-outline',
                tone: 'danger',
                cancelLabel: 'Cancel',
                confirmLabel: 'Log Out',
                onConfirm: () => {
                  onLogout();
                },
              });
            }}
            style={[
              styles.dangerBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.dangerText, { color: theme.textPrimary }]}>
              Log Out
            </Text>
          </Pressable>
        )}
      </View>
      <ThemedDialogModal
        theme={theme}
        dialog={dialog}
        onClose={() => setDialog((d) => ({ ...d, visible: false }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 22,
    borderWidth: 1,
    padding: 15,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 16 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 13, fontFamily: FONTS.extraBold },
  rowSub: { fontSize: 11, fontFamily: FONTS.medium, marginTop: 2 },
  actionLink: { fontSize: 12, fontFamily: FONTS.extraBold, marginLeft: 8 },
  formCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    overflow: 'hidden',
  },
  sectionTitle: { fontSize: 14, fontFamily: FONTS.extraBold },
  field: { gap: 5 },
  label: { fontSize: 11, fontFamily: FONTS.bold },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  saveBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveText: { fontSize: 13, fontFamily: FONTS.extraBold },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: { fontSize: 11, fontFamily: FONTS.extraBold },
  dangerBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  dangerText: { fontSize: 12, fontFamily: FONTS.extraBold },
  gestureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  gestureChip: {
    width: '48%',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  gestureChipText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
});
