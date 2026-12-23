import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { verifyAppPin } from '../domain/security';

interface PinLockModalProps {
  visible: boolean;
  theme: ThemePalette;
  storedPinHash: string;
  onUnlock: () => void;
}

export function PinLockModal({
  visible,
  theme,
  storedPinHash,
  onUnlock,
}: PinLockModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (value: string) => {
    const clean = value.replace(/[^0-9]/g, '').slice(0, 4);
    setPin(clean);
    setError('');
    if (clean.length === 4) {
      if (verifyAppPin(clean, storedPinHash)) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setPin('');
        onUnlock();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={[styles.backdrop, { backgroundColor: theme.bgCanvas }]}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={[styles.iconCircle, { backgroundColor: theme.bgSubtle }]}>
            <Ionicons name="lock-closed" size={26} color={theme.mainComp} />
          </View>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Tracker Locked
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Enter your 4-digit App PIN to continue
          </Text>
          <TextInput
            value={pin}
            onChangeText={handleSubmit}
            keyboardType="numeric"
            secureTextEntry
            maxLength={4}
            autoFocus
            placeholder="••••"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.pinInput,
              {
                backgroundColor: theme.bgSubtle,
                borderColor: error ? theme.expense : theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
          {error ? (
            <Text style={[styles.err, { color: theme.expense }]}>{error}</Text>
          ) : null}
          <Pressable
            onPress={() => handleSubmit(pin)}
            style={[styles.btn, { backgroundColor: theme.mainComp }]}
          >
            <Text style={[styles.btnText, { color: theme.mainCompText }]}>Unlock</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontFamily: FONTS.extraBold },
  sub: { fontSize: 13, fontFamily: FONTS.medium, textAlign: 'center' },
  pinInput: {
    width: '70%',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    fontSize: 24,
    fontFamily: FONTS.extraBold,
    textAlign: 'center',
    letterSpacing: 12,
  },
  err: { fontSize: 12, fontFamily: FONTS.semiBold },
  btn: {
    width: '70%',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  btnText: { fontSize: 14, fontFamily: FONTS.bold },
});
