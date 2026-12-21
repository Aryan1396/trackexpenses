import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';

export interface ThemedDialogState {
  visible: boolean;
  eyebrow?: string;
  title: string;
  message: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: 'default' | 'success' | 'danger';
  cancelLabel?: string;
  confirmLabel?: string;
  onConfirm?: () => void;
}

interface ThemedDialogModalProps {
  theme: ThemePalette;
  dialog: ThemedDialogState;
  onClose: () => void;
}

export function ThemedDialogModal({
  theme,
  dialog,
  onClose,
}: ThemedDialogModalProps) {
  const iconColor =
    dialog.tone === 'success'
      ? theme.income
      : dialog.tone === 'danger'
      ? theme.expense
      : theme.mainComp;

  const iconName: keyof typeof Ionicons.glyphMap =
    dialog.icon ??
    (dialog.tone === 'success'
      ? 'checkmark-circle'
      : dialog.tone === 'danger'
      ? 'alert-circle'
      : 'cloud-outline');

  const confirmBg = dialog.tone === 'danger' ? theme.expense : theme.mainComp;
  const confirmTextColor = dialog.tone === 'danger' ? '#FFFFFF' : theme.mainCompText;

  return (
    <Modal
      visible={dialog.visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          {!!dialog.eyebrow && (
            <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
              {dialog.eyebrow}
            </Text>
          )}

          <View style={[styles.iconCircle, { backgroundColor: theme.bgSubtle }]}>
            <Ionicons name={iconName} size={26} color={iconColor} />
          </View>

          <Text style={[styles.title, { color: theme.textPrimary }]}>
            {dialog.title}
          </Text>
          <Text style={[styles.message, { color: theme.textSecondary }]}>
            {dialog.message}
          </Text>

          <View style={styles.btnRow}>
            {!!dialog.cancelLabel && (
              <Pressable
                onPress={onClose}
                style={[
                  styles.btn,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text style={[styles.btnText, { color: theme.textPrimary }]}>
                  {dialog.cancelLabel}
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                const cb = dialog.onConfirm;
                onClose();
                if (cb) cb();
              }}
              style={[styles.btn, { backgroundColor: confirmBg }]}
            >
              <Text style={[styles.btnText, { color: confirmTextColor }]}>
                {dialog.confirmLabel || 'OK'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  eyebrow: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    letterSpacing: 1,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 19,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6,
  },
  btn: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontSize: 13.5,
    fontFamily: FONTS.extraBold,
  },
});
