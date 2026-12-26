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
}

export async function lookupTrackerIdentity(query: {
  handle?: string;
  publicCode?: string;
}): Promise<TrackerDirectoryProfile | null> {
  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.publishableKey) return null;
  const h = (query.handle || '').trim().toLowerCase().replace(/^@+/, '');
  const c = (query.publicCode || '').replace(/\D+/g, '');
  if (!h && !c) return null;
  const filter = h
    ? `user_handle=eq.${encodeURIComponent(h)}`
    : `public_code=eq.${encodeURIComponent(c)}`;
  try {
    const resp = await fetch(
      `${SUPABASE_CONFIG.url}/rest/v1/tracker_profiles?select=user_handle,public_code,display_name&${filter}&limit=1`,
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
    }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const row = rows[0];
    return {
      userHandle: row.user_handle || h,
      publicCode: row.public_code || c,
      displayName: row.display_name || (row.user_handle ? `@${row.user_handle}` : `ID ${row.public_code}`),
    };
  } catch {
    return null;
  }
}

export const syncAdapter: SyncBackendAdapter = new SupabaseSyncAdapter();
