import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  exportBackupSnapshot,
  restoreBackupSnapshot,
  TrackerBackupPayload,
  updateSettings,
} from '../db/database';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupEnvelope,
} from './backup/backupCrypto';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const BACKUP_FILE_NAME = 'tracker_backup.json';

let configured = false;

function ensureConfigured() {
  if (configured) return;
  GoogleSignin.configure({
    scopes: [DRIVE_SCOPE],
  });
  configured = true;
}

export interface GoogleDriveUser {
  email: string;
  name: string;
}

export async function getSignedInGoogleUser(): Promise<GoogleDriveUser | null> {
  try {
    ensureConfigured();
    const current = GoogleSignin.getCurrentUser();
    if (current?.user) {
      return {
        email: current.user.email,
        name: current.user.name || current.user.email,
      };
    }
    const silent = await GoogleSignin.signInSilently();
    if (silent.type === 'success' && silent.data?.user) {
      return {
        email: silent.data.user.email,
        name: silent.data.user.name || silent.data.user.email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function signInGoogleDrive(): Promise<GoogleDriveUser> {
  ensureConfigured();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  try {
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success' || !res.data?.user) {
      throw new Error('Google Sign-In was cancelled.');
    }
    return {
      email: res.data.user.email,
      name: res.data.user.name || res.data.user.email,
    };
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (msg.includes('DEVELOPER_ERROR') || String(err?.code) === '10') {
      throw new Error(
        'Google Cloud OAuth is not linked to this APK yet.\n\n' +
          'In Google Cloud Console → Credentials → Create OAuth Client ID (Android):\n' +
          '• Package: com.tacker.expense\n' +
          '• Current APK SHA-1: E7:AC:6B:F6:F6:9A:2B:EB:65:98:26:40:6C:36:C4:DB:F9:BF:BB:B0\n' +
          '• Debug SHA-1: 5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25\n' +
          '• Enable Google Drive API in APIs & Services.'
      );
    }
    throw err;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  try {
    ensureConfigured();
    await GoogleSignin.signOut();
  } catch {
    // ignore
  }
}

async function findBackupFileId(
  accessToken: string
): Promise<{ id: string; modifiedTime?: string } | null> {
  const url =
    'https://www.googleapis.com/drive/v3/files' +
    `?spaces=appDataFolder&q=${encodeURIComponent(`name='${BACKUP_FILE_NAME}' and trashed=false`)}` +
    '&fields=files(id,modifiedTime)';

  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error(`Drive search failed (${resp.status}).`);
  }
  const data = (await resp.json()) as {
    files?: Array<{ id: string; modifiedTime?: string }>;
  };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function hasExistingDriveBackup(): Promise<{
  exists: boolean;
  modifiedTime?: string;
}> {
  ensureConfigured();
  const { accessToken } = await GoogleSignin.getTokens();
  const existing = await findBackupFileId(accessToken);
  return {
    exists: existing !== null,
    modifiedTime: existing?.modifiedTime,
  };
}

export async function backupToGoogleDrive(): Promise<{ modifiedTime: string }> {
  ensureConfigured();
  const user = await getSignedInGoogleUser();
  if (!user?.email) {
    throw new Error('Sign in with Google before backing up.');
  }
  const { accessToken } = await GoogleSignin.getTokens();
  const snapshot = await exportBackupSnapshot();
  const envelope = encryptBackupPayload(
    JSON.stringify(snapshot),
    `tracker-drive-v1:${user.email.toLowerCase()}`,
    snapshot.exportedAt
  );
  const jsonBody = JSON.stringify(envelope);

  const existing = await findBackupFileId(accessToken);

  if (existing) {
    const patchResp = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: jsonBody,
      }
    );
    if (!patchResp.ok) {
      throw new Error(`Drive update failed (${patchResp.status}).`);
    }
    const updated = (await patchResp.json()) as { modifiedTime?: string };
    const ts = updated.modifiedTime || snapshot.exportedAt;
    await updateSettings({ lastBackupAt: ts });
    return { modifiedTime: ts };
  }

  const boundary = 'tracker_drive_boundary_987654';
  const metadata = JSON.stringify({
    name: BACKUP_FILE_NAME,
    parents: ['appDataFolder'],
  });
  const multipartBody =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    `${jsonBody}\r\n` +
    `--${boundary}--`;

  const createResp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  if (!createResp.ok) {
    throw new Error(`Drive upload failed (${createResp.status}).`);
  }
  const created = (await createResp.json()) as { modifiedTime?: string };
  const ts = created.modifiedTime || snapshot.exportedAt;
  await updateSettings({ lastBackupAt: ts });
  return { modifiedTime: ts };
}

export async function restoreFromGoogleDrive(): Promise<{
  exportedAt: string;
  txnCount: number;
}> {
  ensureConfigured();
  const user = await getSignedInGoogleUser();
  const { accessToken } = await GoogleSignin.getTokens();
  const existing = await findBackupFileId(accessToken);
  if (!existing) {
    throw new Error('No Tracker backup found on this Google Drive.');
  }

  const dlResp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!dlResp.ok) {
    throw new Error(`Drive download failed (${dlResp.status}).`);
  }

  const rawJson = (await dlResp.json()) as unknown;
  let payload: TrackerBackupPayload;
  if (isEncryptedBackupEnvelope(rawJson)) {
    if (!user?.email) {
      throw new Error('Google account email is required to decrypt this backup.');
    }
    const decryptedText = decryptBackupPayload(
      rawJson,
      `tracker-drive-v1:${user.email.toLowerCase()}`
    );
    payload = JSON.parse(decryptedText) as TrackerBackupPayload;
  } else {
    payload = rawJson as TrackerBackupPayload;
  }

  await restoreBackupSnapshot(payload);
  return {
    exportedAt: payload.exportedAt || existing.modifiedTime || '',
    txnCount: payload.transactions?.length ?? 0,
  };
}

export async function autoBackupIfSignedIn(): Promise<void> {
  try {
    const user = await getSignedInGoogleUser();
    if (!user) return;
    await backupToGoogleDrive();
  } catch {
    // Offline or not signed in — silent fail-safe
  }
}
