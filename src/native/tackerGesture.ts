import { Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { Category, EntryType, GestureType, PaymentMode } from '../types';

export type ShakeSensitivity = 'low' | 'medium' | 'high';

export interface PendingQuickTxn {
  amount: number;
  type?: EntryType;
  categoryId: number;
  paymentMode: PaymentMode;
  note: string;
  merchantHint?: string;
  isAuto?: boolean;
  date: string;
  eventTimeMs?: number;
}

interface TackerGestureNative {
  canDrawOverlays(): Promise<boolean>;
  isAccessibilityEnabled(): Promise<boolean>;
  openAccessibilitySettings(): Promise<boolean>;
  startGestureService(mode: string): Promise<boolean>;
  stopGestureService(): Promise<boolean>;
  syncOverlayConfig(isDark: boolean, categoriesJson: string): Promise<boolean>;
  consumePendingQuickTransactions(): Promise<string>;
  isNotificationListenerEnabled(): Promise<boolean>;
  openNotificationListenerSettings(): Promise<boolean>;
  setAutoTrackEnabled(enabled: boolean): Promise<boolean>;
  getAutoTrackEnabled(): Promise<boolean>;
  clearAutoTrackCache(): Promise<boolean>;
  scanRecentPaymentSms(): Promise<number>;
  scanRecentBankAccountSms(): Promise<string>;
  syncPendingCount(count: number): Promise<boolean>;
  setShakeSensitivity(level: string): Promise<boolean>;
  getShakeSensitivity(): Promise<string>;
  requestPhoneNumberHint(): Promise<string>;
  getDeviceContacts(): Promise<string>;
}

const nativeModule: TackerGestureNative | undefined = NativeModules.TackerGesture;

export async function canDrawOverlays(): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeModule?.canDrawOverlays) {
    return false;
  }
  try {
    return await nativeModule.canDrawOverlays();
  } catch {
    return false;
  }
}

export async function isAccessibilityEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeModule?.isAccessibilityEnabled) {
    return false;
  }
  try {
    return await nativeModule.isAccessibilityEnabled();
  } catch {
    return false;
  }
}

export async function openAccessibilitySettings(): Promise<void> {
  if (Platform.OS === 'android' && nativeModule?.openAccessibilitySettings) {
    try {
      await nativeModule.openAccessibilitySettings();
      return;
    } catch {
      // fallback
    }
  }
  await Linking.openSettings();
}

export async function startNativeGestureService(mode: GestureType): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeModule?.startGestureService) {
    return false;
  }
  try {
    return await nativeModule.startGestureService(mode);
  } catch {
    return false;
  }
}

export async function stopNativeGestureService(): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeModule?.stopGestureService) {
    return false;
  }
  try {
    return await nativeModule.stopGestureService();
  } catch {
    return false;
  }
}

export async function syncOverlayConfig(
  isDark: boolean,
  categories: Category[]
): Promise<void> {
  if (Platform.OS !== 'android' || !nativeModule?.syncOverlayConfig) return;
  try {
    const compact = categories.map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.emoji,
    }));
    await nativeModule.syncOverlayConfig(isDark, JSON.stringify(compact));
  } catch {
    // ignore
  }
}

export async function consumePendingQuickTransactions(): Promise<PendingQuickTxn[]> {
  if (Platform.OS !== 'android' || !nativeModule?.consumePendingQuickTransactions) {
    return [];
  }
  try {
    const raw = await nativeModule.consumePendingQuickTransactions();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function isNotificationListenerEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeModule?.isNotificationListenerEnabled) {
    return false;
  }
  try {
    return await nativeModule.isNotificationListenerEnabled();
  } catch {
    return false;
  }
}

export async function openNotificationListenerSettings(): Promise<void> {
  if (Platform.OS === 'android' && nativeModule?.openNotificationListenerSettings) {
    try {
      await nativeModule.openNotificationListenerSettings();
      return;
    } catch {
      // fallback
    }
  }
  await Linking.openSettings();
}

export async function getAutoTrackEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeModule?.getAutoTrackEnabled) {
    return true;
  }
  try {
    return await nativeModule.getAutoTrackEnabled();
  } catch {
    return true;
  }
}

export async function setAutoTrackEnabled(enabled: boolean): Promise<void> {
  if (Platform.OS !== 'android' || !nativeModule?.setAutoTrackEnabled) return;
  try {
    await nativeModule.setAutoTrackEnabled(enabled);
  } catch {
    // ignore
  }
}

export async function clearAutoTrackCache(): Promise<void> {
  if (Platform.OS !== 'android' || !nativeModule?.clearAutoTrackCache) return;
  try {
    await nativeModule.clearAutoTrackCache();
  } catch {
    // ignore
  }
}

export async function scanRecentPaymentSms(): Promise<number> {
  if (Platform.OS !== 'android' || !nativeModule?.scanRecentPaymentSms) {
    return 0;
  }
  try {
    return await nativeModule.scanRecentPaymentSms();
  } catch {
    return 0;
  }
}

export async function hasSmsPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const receive = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS
    );
    const read = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.READ_SMS
    );
    return receive && read;
  } catch {
    return false;
  }
}

export async function requestSmsPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const res = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
      PermissionsAndroid.PERMISSIONS.READ_SMS,
    ]);
    return (
      res[PermissionsAndroid.PERMISSIONS.RECEIVE_SMS] ===
        PermissionsAndroid.RESULTS.GRANTED &&
      res[PermissionsAndroid.PERMISSIONS.READ_SMS] ===
        PermissionsAndroid.RESULTS.GRANTED
    );
  } catch {
    return false;
  }
}

export async function syncPendingCount(count: number): Promise<void> {
  if (Platform.OS !== 'android' || !nativeModule?.syncPendingCount) return;
  try {
    await nativeModule.syncPendingCount(count);
  } catch {
    // ignore
  }
}

export async function openOverlaySettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION');
    return;
  } catch {}
  await Linking.openSettings();
}

export async function hasPostNotificationsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (Number(Platform.Version) < 33) return true;
  try {
    return await PermissionsAndroid.check(
      'android.permission.POST_NOTIFICATIONS' as any
    );
  } catch {
    return true;
  }
}

export async function requestPostNotificationsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (Number(Platform.Version) < 33) return true;
  try {
    const res = await PermissionsAndroid.request(
      'android.permission.POST_NOTIFICATIONS' as any
    );
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function setShakeSensitivity(level: ShakeSensitivity): Promise<void> {
  if (Platform.OS !== 'android' || !nativeModule?.setShakeSensitivity) return;
  try {
    await nativeModule.setShakeSensitivity(level);
  } catch {
    // ignore
  }
}

export async function getShakeSensitivity(): Promise<ShakeSensitivity> {
  if (Platform.OS !== 'android' || !nativeModule?.getShakeSensitivity) {
    return 'medium';
  }
  try {
    const val = await nativeModule.getShakeSensitivity();
    if (val === 'low' || val === 'high') return val;
    return 'medium';
  } catch {
    return 'medium';
  }
}

export interface DiscoveredSmsMessage {
  note: string;
  merchantHint: string;
  date: string;
}

export async function scanRecentBankAccountSms(): Promise<DiscoveredSmsMessage[]> {
  if (Platform.OS !== 'android' || !nativeModule?.scanRecentBankAccountSms) {
    return [];
  }
  try {
    const raw = await nativeModule.scanRecentBankAccountSms();
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function requestPhoneNumberHint(): Promise<string | null> {
  if (Platform.OS !== 'android' || !nativeModule?.requestPhoneNumberHint) {
    return null;
  }
  try {
    const raw = await nativeModule.requestPhoneNumberHint();
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export async function getNativeDeviceContacts(): Promise<Array<{ name: string; phone: string }> | null> {
  if (Platform.OS !== 'android' || !nativeModule?.getDeviceContacts) {
    return null;
  }
  try {
    const raw = await nativeModule.getDeviceContacts();
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
