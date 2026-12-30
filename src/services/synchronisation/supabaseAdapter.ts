import { SUPABASE_CONFIG } from './supabaseConfig';
import {
  CloudSessionUser,
  SyncBackendAdapter,
  SyncOutboxItem,
  SyncPushResult,
} from './types';

function makeFriendCode(userId: string): string {
  const clean = userId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `TRK-${clean.slice(0, 6) || '000000'}`;
}

export class SupabaseSyncAdapter implements SyncBackendAdapter {
  readonly providerName = 'supabase';

  isConfigured(): boolean {
    return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.publishableKey);
  }

  private headers(accessToken?: string): Record<string, string> {
    const h: Record<string, string> = {
      apikey: SUPABASE_CONFIG.publishableKey,
      'Content-Type': 'application/json',
    };
    if (accessToken) {
      h.Authorization = `Bearer ${accessToken}`;
    }
    return h;
  }

  async signInWithEmail(email: string, password: string): Promise<CloudSessionUser> {
    const resp = await fetch(`${SUPABASE_CONFIG.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const data = (await resp.json()) as any;
    if (!resp.ok || !data?.access_token || !data?.user?.id) {
      throw new Error(data?.error_description || data?.msg || 'Sign-in failed.');
    }
    return {
      id: data.user.id,
      email: data.user.email,
      friendCode: makeFriendCode(data.user.id),
      displayName: data.user.user_metadata?.display_name || email.split('@')[0] || 'User',
      accessToken: data.access_token,
    };
  }

  async signUpWithEmail(
    email: string,
    password: string,
    displayName: string
  ): Promise<CloudSessionUser> {
    const resp = await fetch(`${SUPABASE_CONFIG.url}/auth/v1/signup`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        email: email.trim(),
        password,
        data: { display_name: displayName.trim() || 'User' },
      }),
    });
    const data = (await resp.json()) as any;
    if (!resp.ok || !data?.user?.id) {
      throw new Error(data?.error_description || data?.msg || 'Sign-up failed.');
    }
    return {
      id: data.user.id,
      email: data.user.email,
      friendCode: makeFriendCode(data.user.id),
      displayName: displayName.trim() || 'User',
      accessToken: data.access_token || '',
    };
  }

  async pushOperations(
    accessToken: string,
    operations: SyncOutboxItem[]
  ): Promise<SyncPushResult> {
    if (!accessToken || operations.length === 0) {
      return { syncedOperationIds: [], failed: [] };
    }

    const syncedOperationIds: string[] = [];
    const failed: Array<{ operationId: string; error: string }> = [];

    for (const op of operations) {
      try {
        const resp = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/sync_operations`, {
          method: 'POST',
          headers: {
            ...this.headers(accessToken),
            Prefer: 'resolution=ignore-duplicates',
          },
          body: JSON.stringify({
            operation_id: op.operationId,
            entity_type: op.entityType,
            payload: JSON.parse(op.payloadJson || '{}'),
          }),
        });
        if (resp.ok) {
          syncedOperationIds.push(op.operationId);
        } else {
          failed.push({
            operationId: op.operationId,
            error: `HTTP ${resp.status}`,
          });
        }
      } catch (err: any) {
        failed.push({
          operationId: op.operationId,
          error: err?.message || 'Network error',
        });
      }
    }

    return { syncedOperationIds, failed };
  }
}

export interface TrackerDirectoryProfile {
  userHandle: string;
  publicCode: string;
  displayName: string;
  phone10?: string;
}

export async function lookupTrackerIdentity(query: {
  handle?: string;
  publicCode?: string;
  phone10?: string;
}): Promise<TrackerDirectoryProfile | null> {
  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.publishableKey) return null;
  const h = (query.handle || '').trim().toLowerCase().replace(/^@+/, '');
  const c = (query.publicCode || '').replace(/\D+/g, '');
  const pDigits = (query.phone10 || '').replace(/\D+/g, '');
  const p = pDigits.length > 10 ? `+${pDigits}` : pDigits;
  if (!h && !c && !p) return null;
  const filter = p
    ? `phone_10=eq.${encodeURIComponent(p)}`
    : h
    ? `user_handle=eq.${encodeURIComponent(h)}`
    : `public_code=eq.${encodeURIComponent(c)}`;
  try {
    const resp = await fetch(
      `${SUPABASE_CONFIG.url}/rest/v1/tracker_profiles?select=user_handle,public_code,display_name,phone_10&${filter}&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: SUPABASE_CONFIG.publishableKey,
          'Content-Type': 'application/json',
        },
      }
    );
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{
      user_handle?: string;
      public_code?: string;
      display_name?: string;
      phone_10?: string;
    }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const row = rows[0];
    return {
      userHandle: row.user_handle || h,
      publicCode: row.public_code || c,
      displayName:
        row.display_name ||
        (row.user_handle ? `@${row.user_handle}` : row.phone_10 ? `•••• ${row.phone_10.slice(-4)}` : `ID ${row.public_code}`),
      phone10: row.phone_10 || p,
    };
  } catch {
    return null;
  }
}

export async function registerTrackerPhoneProfile(input: {
  phone10: string;
  displayName: string;
  userHandle?: string;
  publicCode?: string;
}): Promise<void> {
  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.publishableKey) return;
  const pDigits = input.phone10.replace(/\D+/g, '');
  if (pDigits.length < 7) return;
  const p = input.phone10.trim().startsWith('+') ? `+${pDigits}` : pDigits;
  try {
    await fetch(`${SUPABASE_CONFIG.url}/rest/v1/tracker_profiles`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_CONFIG.publishableKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        phone_10: p,
        display_name: input.displayName.trim() || `User ${p.slice(-4)}`,
        user_handle: (input.userHandle || '').trim().toLowerCase(),
        public_code: (input.publicCode || '').trim(),
      }),
    });
  } catch {
    // Best-effort cloud directory sync
  }
}

export async function claimSequentialTrackerId(input: {
  email: string;
  displayName: string;
  existingCode?: string;
}): Promise<{ publicCode: string; userHandle: string }> {
  const emailNorm = input.email.trim().toLowerCase();
  const handleBase =
    emailNorm.split('@')[0]?.replace(/[^a-z0-9_]/g, '').slice(0, 16) || 'user';

  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.publishableKey || !emailNorm) {
    return {
      publicCode: input.existingCode && /^\d{5,}$/.test(input.existingCode) ? input.existingCode : '00001',
      userHandle: handleBase,
    };
  }

  const headers = {
    apikey: SUPABASE_CONFIG.publishableKey,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Check if this email already claimed a Tracker ID
    const existingResp = await fetch(
      `${SUPABASE_CONFIG.url}/rest/v1/tracker_profiles?select=public_code,user_handle&user_handle=eq.${encodeURIComponent(handleBase)}&limit=1`,
      { method: 'GET', headers }
    );
    if (existingResp.ok) {
      const rows = (await existingResp.json()) as Array<{ public_code?: string; user_handle?: string }>;
      if (Array.isArray(rows) && rows[0]?.public_code) {
        return {
          publicCode: rows[0].public_code,
          userHandle: rows[0].user_handle || handleBase,
        };
      }
    }

    // 2. Otherwise compute next sequential 00001-based ID
    let nextNum = 1;
    const maxResp = await fetch(
      `${SUPABASE_CONFIG.url}/rest/v1/tracker_profiles?select=public_code&order=public_code.desc&limit=1`,
      { method: 'GET', headers }
    );
    if (maxResp.ok) {
      const maxRows = (await maxResp.json()) as Array<{ public_code?: string }>;
      const top = parseInt((maxRows[0]?.public_code || '0').replace(/\D/g, ''), 10);
      if (Number.isFinite(top) && top >= 1) {
        nextNum = top + 1;
      }
    }
    const assignedCode =
      input.existingCode && /^\d{5,}$/.test(input.existingCode)
        ? input.existingCode
        : String(nextNum).padStart(5, '0');

    await fetch(`${SUPABASE_CONFIG.url}/rest/v1/tracker_profiles`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({
        phone_10: emailNorm,
        display_name: input.displayName.trim() || handleBase,
        user_handle: handleBase,
        public_code: assignedCode,
      }),
    });

    return { publicCode: assignedCode, userHandle: handleBase };
  } catch {
    return {
      publicCode: input.existingCode && /^\d{5,}$/.test(input.existingCode) ? input.existingCode : '00001',
      userHandle: handleBase,
    };
  }
}

export const syncAdapter: SyncBackendAdapter = new SupabaseSyncAdapter();
