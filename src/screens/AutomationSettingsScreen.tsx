import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppSettings } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import {
  canDrawOverlays,
  getShakeSensitivity,
  hasPostNotificationsPermission,
  hasSmsPermissions,
  isNotificationListenerEnabled,
  openNotificationListenerSettings,
  openOverlaySettings,
  requestPostNotificationsPermission,
  requestSmsPermissions,
  setShakeSensitivity,
  ShakeSensitivity,
} from '../native/tackerGesture';

interface AutomationSettingsScreenProps {
  theme: ThemePalette;
  settings: AppSettings;
  shakeSensitivity: ShakeSensitivity;
  onChangeShakeSensitivity: (level: ShakeSensitivity) => Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onTestDoubleShake: () => void;
  onBack: () => void;
}

export function AutomationSettingsScreen({
  theme,
  settings,
  shakeSensitivity,
  onChangeShakeSensitivity,
  onUpdateSettings,
  onTestDoubleShake,
  onBack,
}: AutomationSettingsScreenProps) {
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [smsGranted, setSmsGranted] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [alertsGranted, setAlertsGranted] = useState(true);
  const [showTroubleshoot, setShowTroubleshoot] = useState(false);

  const refreshStatuses = useCallback(async () => {
    const [n, s, o, a, sens] = await Promise.all([
      isNotificationListenerEnabled(),
      hasSmsPermissions(),
      canDrawOverlays(),
      hasPostNotificationsPermission(),
      getShakeSensitivity(),
    ]);
    setNotifEnabled(n);
    setSmsGranted(s);
    setOverlayGranted(o);
    setAlertsGranted(a);
    if (sens !== shakeSensitivity) {
      onChangeShakeSensitivity(sens);
    }
  }, [shakeSensitivity, onChangeShakeSensitivity]);

  useEffect(() => {
    refreshStatuses();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshStatuses();
    });
    return () => sub.remove();
  }, [refreshStatuses]);

  const toggleDoubleShake = async () => {
    Haptics.selectionAsync().catch(() => {});
    const nextEnabled = !settings.gestureEnabled;
    await onUpdateSettings({
      gestureEnabled: nextEnabled,
      gestureType: 'shake',
    });
  };

  const renderStatusPill = (active: boolean, activeText = 'On', offText = 'Off') => (
    <View
      style={[
        styles.statusPill,
        {
          backgroundColor: active ? `${theme.income}18` : theme.bgSubtle,
          borderColor: active ? theme.income : theme.border,
        },
      ]}
    >
      <Text
        style={[
          styles.statusText,
          { color: active ? theme.income : theme.textSecondary },
        ]}
      >
        {active ? activeText : offText}
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
        <Pressable
          onPress={onBack}
          style={[
            styles.backBtn,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>
            Settings
          </Text>
        </Pressable>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
          Automation &amp; Permissions
        </Text>
      </View>

      {/* Transaction Detection */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          TRANSACTION DETECTION
        </Text>

        <View style={styles.itemBlock}>
          <View style={styles.itemHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons name="notifications-outline" size={18} color={theme.mainComp} />
            </View>
            <View style={styles.itemTextWrap}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                Payment Notifications
              </Text>
              <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>
                Catches UPI payments from GPay, PhonePe, Paytm, and banking apps offline.
              </Text>
            </View>
            {renderStatusPill(notifEnabled)}
          </View>
          <Pressable
            onPress={() => openNotificationListenerSettings()}
            style={[
              styles.actionBtn,
              {
                backgroundColor: notifEnabled ? theme.bgSubtle : theme.mainComp,
                borderColor: notifEnabled ? theme.border : theme.mainComp,
              },
            ]}
          >
            <Text
              style={[
                styles.actionBtnText,
                { color: notifEnabled ? theme.textPrimary : theme.mainCompText },
              ]}
            >
              {notifEnabled ? 'Manage Notification Access' : 'Enable Payment Notifications'}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.itemBlock}>
          <View style={styles.itemHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={theme.mainComp} />
            </View>
            <View style={styles.itemTextWrap}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                Bank SMS Tracking
              </Text>
              <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>
                Reads official bank debit &amp; card SMS alerts. Optional — manual entry always works.
              </Text>
            </View>
            {renderStatusPill(smsGranted)}
          </View>
          <Pressable
            onPress={async () => {
              if (smsGranted) {
                await Linking.openSettings();
              } else {
                const granted = await requestSmsPermissions();
                if (!granted) await Linking.openSettings();
                await refreshStatuses();
              }
            }}
            style={[
              styles.actionBtn,
              {
                backgroundColor: smsGranted ? theme.bgSubtle : theme.mainComp,
                borderColor: smsGranted ? theme.border : theme.mainComp,
              },
            ]}
          >
            <Text
              style={[
                styles.actionBtnText,
                { color: smsGranted ? theme.textPrimary : theme.mainCompText },
              ]}
            >
              {smsGranted ? 'Manage SMS Permission' : 'Enable Bank SMS'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Quick Log & Double Shake */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          QUICK LOG &amp; DOUBLE SHAKE
        </Text>

        <View style={styles.itemBlock}>
          <View style={styles.itemHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons name="phone-portrait-outline" size={18} color={theme.mainComp} />
            </View>
            <View style={styles.itemTextWrap}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                Double Shake Quick Log
              </Text>
              <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>
                Shake your phone twice to open Quick Log.
              </Text>
            </View>
            {renderStatusPill(settings.gestureEnabled)}
          </View>
          <Pressable
            onPress={toggleDoubleShake}
            style={[
              styles.actionBtn,
              {
                backgroundColor: settings.gestureEnabled ? theme.bgSubtle : theme.mainComp,
                borderColor: settings.gestureEnabled ? theme.border : theme.mainComp,
              },
            ]}
          >
            <Text
              style={[
                styles.actionBtnText,
                { color: settings.gestureEnabled ? theme.textPrimary : theme.mainCompText },
              ]}
            >
              {settings.gestureEnabled ? 'Pause Double Shake' : 'Enable Double Shake'}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.itemBlock}>
          <View style={styles.itemHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons name="layers-outline" size={18} color={theme.mainComp} />
            </View>
            <View style={styles.itemTextWrap}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                Show Popup Over Other Apps
              </Text>
              <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>
                {overlayGranted
                  ? 'Cross-app Double Shake popup is active.'
                  : 'Optional. Without this permission, Double Shake still opens Quick Log inside Tracker.'}
              </Text>
            </View>
            {renderStatusPill(overlayGranted)}
          </View>
          <Pressable
            onPress={() => openOverlaySettings()}
            style={[
              styles.actionBtn,
              {
                backgroundColor: overlayGranted ? theme.bgSubtle : theme.mainComp,
                borderColor: overlayGranted ? theme.border : theme.mainComp,
              },
            ]}
          >
            <Text
              style={[
                styles.actionBtnText,
                { color: overlayGranted ? theme.textPrimary : theme.mainCompText },
              ]}
            >
              {overlayGranted ? 'Manage Overlay Access' : 'Allow Popup Over Apps'}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.itemBlock}>
          <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
            Shake Sensitivity
          </Text>
          <View style={styles.sensRow}>
            {(['low', 'medium', 'high'] as ShakeSensitivity[]).map((lvl) => {
              const active = shakeSensitivity === lvl;
              const label =
                lvl === 'low' ? 'Firm' : lvl === 'medium' ? 'Medium' : 'Light';
              return (
                <Pressable
                  key={lvl}
                  onPress={async () => {
                    Haptics.selectionAsync().catch(() => {});
                    await setShakeSensitivity(lvl);
                    await onChangeShakeSensitivity(lvl);
                  }}
                  style={[
                    styles.sensChip,
                    {
                      backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                      borderColor: active ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.sensText,
                      { color: active ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onTestDoubleShake();
            }}
            style={[
              styles.actionBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.actionBtnText, { color: theme.textPrimary }]}>
              Test Quick Log Popup
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Alerts */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          ALERTS
        </Text>
        <View style={styles.itemBlock}>
          <View style={styles.itemHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons name="alarm-outline" size={18} color={theme.mainComp} />
            </View>
            <View style={styles.itemTextWrap}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                Pending Approval Reminders
              </Text>
              <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>
                Reminds you when detected payments are waiting for review.
              </Text>
            </View>
            {renderStatusPill(alertsGranted)}
          </View>
          {!alertsGranted && (
            <Pressable
              onPress={async () => {
                await requestPostNotificationsPermission();
                await refreshStatuses();
              }}
              style={[
                styles.actionBtn,
                { backgroundColor: theme.mainComp, borderColor: theme.mainComp },
              ]}
            >
              <Text style={[styles.actionBtnText, { color: theme.mainCompText }]}>
                Allow Notification Alerts
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Troubleshooting */}
      <Pressable
        onPress={() => setShowTroubleshoot((v) => !v)}
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.itemHeader}>
          <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
            <Ionicons name="help-circle-outline" size={18} color={theme.mainComp} />
          </View>
          <View style={styles.itemTextWrap}>
            <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
              Troubleshooting
            </Text>
            <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>
              Restricted settings &amp; battery optimization help
            </Text>
          </View>
          <Ionicons
            name={showTroubleshoot ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.textSecondary}
          />
        </View>
        {showTroubleshoot && (
          <View style={styles.troubleBody}>
            <Text style={[styles.troubleLine, { color: theme.textSecondary }]}>
              1. If Android blocks Notification Access or SMS on a direct APK install: open Phone Settings → Apps → Tracker → tap ⋮ (top right) → Allow restricted settings.
            </Text>
            <Text style={[styles.troubleLine, { color: theme.textSecondary }]}>
              2. If Double Shake stops in the background on Xiaomi, Samsung, Oppo, or Vivo: set Battery Saver for Tracker to Unrestricted.
            </Text>
            <Text style={[styles.troubleLine, { color: theme.textSecondary }]}>
              3. Note: Under RBI rules, banks may skip SMS for UPI payments ≤ ₹500 and send only app notifications. Keep Payment Notifications enabled to catch those.
            </Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  topHeader: { gap: 10 },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backText: { fontSize: 13, fontFamily: FONTS.bold },
  pageTitle: { fontSize: 22, fontFamily: FONTS.extraBold },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
  },
  itemBlock: { gap: 10 },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTextWrap: { flex: 1, gap: 2 },
  itemTitle: { fontSize: 15, fontFamily: FONTS.bold },
  itemDesc: { fontSize: 12, fontFamily: FONTS.medium, lineHeight: 17 },
  statusPill: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: { fontSize: 11, fontFamily: FONTS.extraBold },
  actionBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionBtnText: { fontSize: 13, fontFamily: FONTS.bold },
  divider: { height: 1 },
  sensRow: { flexDirection: 'row', gap: 8 },
  sensChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  sensText: { fontSize: 13, fontFamily: FONTS.bold },
  troubleBody: { gap: 8, paddingTop: 4 },
  troubleLine: { fontSize: 12, fontFamily: FONTS.medium, lineHeight: 18 },
});
