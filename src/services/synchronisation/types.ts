export type SyncOperationStatus = 'pending' | 'synced' | 'failed';

export interface SyncOutboxItem {
  id: number;
  operationId: string;
  entityType: string;
  payloadJson: string;
  status: SyncOperationStatus;
  retryCount: number;
  lastError: string;
  createdAt: string;
}

export interface CloudSessionUser {
  id: string;
  email?: string;
  friendCode: string;
  displayName: string;
  accessToken: string;
}

export interface SyncPushResult {
  syncedOperationIds: string[];
  failed: Array<{ operationId: string; error: string }>;
}

/**
 * Backend-agnostic synchronisation interface.
 * Screens and SQLite never depend on Supabase directly — swapping to Firebase,
 * Appwrite, PocketBase, or a custom API only requires a new adapter.
 */
export interface SyncBackendAdapter {
  readonly providerName: string;
  isConfigured(): boolean;
  signInWithEmail(email: string, password: string): Promise<CloudSessionUser>;
  signUpWithEmail(email: string, password: string, displayName: string): Promise<CloudSessionUser>;
  pushOperations(
    accessToken: string,
    operations: SyncOutboxItem[]
  ): Promise<SyncPushResult>;
}
