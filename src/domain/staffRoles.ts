export type StaffRole = 'owner' | 'manager' | 'employee' | 'accountant' | 'customer';

export type BusinessAction =
  | 'view_personal_workspace'
  | 'manage_staff'
  | 'record_party_entry'
  | 'view_reports'
  | 'save_daily_closing'
  | 'import_parties';

const ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<BusinessAction>> = {
  owner: new Set([
    'manage_staff',
    'record_party_entry',
    'view_reports',
    'save_daily_closing',
    'import_parties',
  ]),
  manager: new Set([
    'record_party_entry',
    'view_reports',
    'save_daily_closing',
    'import_parties',
  ]),
  employee: new Set(['record_party_entry']),
  accountant: new Set(['view_reports']),
  customer: new Set([]),
};

/**
 * Enforces role-based permissions. Business staff NEVER gain access
 * to the owner's personal workspace.
 */
export function hasBusinessPermission(role: StaffRole, action: BusinessAction): boolean {
  if (action === 'view_personal_workspace') return false;
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}
