import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import {
  sendCustomPhoneEmailOtp,
  VerifiedPhoneEmailResult,
} from '../services/phoneEmailAuth';
import { normalizePhoneE164, splitE164Phone } from '../domain/phone';

interface PhoneEmailOtpModalProps {
  visible: boolean;
  theme: ThemePalette;
  deviceId: string;
  countryCode?: string;
  phoneNo?: string;
  onClose: () => void;
  onVerified: (result: VerifiedPhoneEmailResult) => void;
}

export function PhoneEmailOtpModal({
  visible,
  theme,
  countryCode = '+91',
  phoneNo = '',
  onClose,
  onVerified,
}: PhoneEmailOtpModalProps) {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [expectedOtp, setExpectedOtp] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const inputRefs = useRef<Array<{ focus: () => void } | null>>([]);

  const cc = countryCode.startsWith('+') ? countryCode : `+${countryCode}`;
  const cleanDigits = phoneNo.replace(/\D/g, '');
  const formattedDisplay = `${cc} ${cleanDigits}`;

  const triggerSendOtp = async () => {
    if (!cleanDigits) return;
    setSending(true);
    setError('');
    try {
      const res = await sendCustomPhoneEmailOtp(cc, cleanDigits);
      setExpectedOtp(res.otpCode);
      setResendCooldown(30);
    } catch (err: any) {
      setError(err?.message || 'Could not send verification code. Please try again.');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (visible) {
      setDigits(['', '', '', '', '', '']);
      setError('');
      triggerSendOtp();
      setTimeout(() => inputRefs.current[0]?.focus(), 250);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, cleanDigits, cc]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const handleDigitChange = (index: number, value: string) => {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length > 1) {
      // Handle paste of 6 digits
      const next = [...digits];
      for (let i = 0; i < 6; i++) {
        next[i] = cleaned[i] || '';
      }
      setDigits(next);
      setError('');
      const focusIdx = Math.min(5, cleaned.length - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }
    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    setError('');
    if (cleaned && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = () => {
    const entered = digits.join('');
    if (entered.length < 6) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    if (!expectedOtp || entered !== expectedOtp) {
      setError('Incorrect verification code. Please check and try again.');
      return;
    }
    const e164 = normalizePhoneE164(cleanDigits, cc) || `${cc}${cleanDigits}`;
    const parsed = splitE164Phone(e164);
    onVerified({
      phoneE164: e164,
      countryCode: parsed.countryCode,
      localDigits: parsed.localDigits,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.backdrop, { backgroundColor: 'rgba(34,26,20,0.45)' }]}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: '#FFFFFF', borderColor: theme.border },
          ]}
        >
          <Image
            source={require('../../assets/icon.png')}
            style={styles.appLogo}
          />

          <View style={{ alignItems: 'center', gap: 6 }}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Enter verification code
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              We've sent a code to{' '}
              <Text style={{ fontFamily: FONTS.bold, color: theme.textPrimary }}>
                {formattedDisplay}
              </Text>
            </Text>
          </View>

          <View style={styles.otpRow}>
            {digits.map((d, idx) => (
              <TextInput
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                value={d}
                onChangeText={(val) => handleDigitChange(idx, val)}
                onKeyPress={({ nativeEvent }) => handleKeyPress(idx, nativeEvent.key)}
                keyboardType="number-pad"
                maxLength={6}
                selectTextOnFocus
                style={[
                  styles.otpBox,
                  {
                    backgroundColor: '#FFFFFF',
                    borderColor: d ? theme.mainComp : theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
            ))}
          </View>

          {error ? (
            <Text style={[styles.errText, { color: theme.expense }]}>{error}</Text>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={[styles.resendLabel, { color: theme.textSecondary }]}>
              Didn't get a code?
            </Text>
            <Pressable
              disabled={sending || resendCooldown > 0}
              onPress={triggerSendOtp}
            >
              <Text
                style={[
                  styles.resendAction,
                  {
                    color:
                      sending || resendCooldown > 0
                        ? theme.textSecondary
                        : theme.textPrimary,
                  },
                ]}
              >
                {sending
                  ? 'Sending...'
                  : resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : 'Click to resend.'}
              </Text>
            </Pressable>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.btnRow}>
            <Pressable
              onPress={onClose}
              style={[
                styles.btn,
                {
                  backgroundColor: '#FFFFFF',
                  borderColor: theme.border,
                  borderWidth: 1,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: theme.textPrimary }]}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              disabled={sending}
              onPress={handleVerify}
              style={[
                styles.btn,
                { backgroundColor: theme.mainComp },
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color={theme.mainCompText} />
              ) : (
                <Text style={[styles.btnText, { color: theme.mainCompText }]}>
                  Verify
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
    gap: 16,
    shadowColor: '#221A14',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 28,
    elevation: 8,
  },
  appLogo: {
    width: 56,
    height: 56,
    borderRadius: 16,
  },
  title: {
    fontSize: 20,
    fontFamily: FONTS.extraBold,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    textAlign: 'center',
  },
  otpRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    justifyContent: 'space-between',
    marginVertical: 2,
  },
  otpBox: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    borderWidth: 1.3,
    textAlign: 'center',
    fontSize: 20,
    fontFamily: FONTS.extraBold,
  },
  errText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    textAlign: 'center',
  },
  resendLabel: {
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  resendAction: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
    textDecorationLine: 'underline',
  },
  divider: {
    width: '100%',
    height: 1,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  btn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontSize: 14,
    fontFamily: FONTS.extraBold,
  },
});
