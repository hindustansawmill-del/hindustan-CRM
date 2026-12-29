export const SYSTEM_ROLES = [
  'super_admin',
  'owner',
  'general_manager',
  'accountant',
  'sales_executive',
  'purchase_manager',
  'inventory_manager',
  'production_supervisor',
  'warehouse_manager',
  'hr_manager',
  'employee',
  'read_only_auditor',
] as const;

export type SystemRole = (typeof SYSTEM_ROLES)[number];

export const ROLE_LABELS: Record<SystemRole, string> = {
  super_admin: 'Super Admin',
  owner: 'Owner',
  general_manager: 'General Manager',
  accountant: 'Accountant',
  sales_executive: 'Sales Executive',
  purchase_manager: 'Purchase Manager',
  inventory_manager: 'Inventory Manager',
  production_supervisor: 'Production Supervisor',
  warehouse_manager: 'Warehouse Manager',
  hr_manager: 'HR Manager',
  employee: 'Employee',
  read_only_auditor: 'Read-only Auditor',
};

export const PERMISSION_ACTIONS = [
  'view',
  'create',
  'edit',
  'archive',
  'approve',
  'export',
  'manage',
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const ERP_MODULES = [
  'dashboard',
  'crm',
  'suppliers',
  'purchases',
  'raw_inventory',
  'processed_inventory',
  'calculator',
  'production',
  'orders',
  'warehouses',
  'quality',
  'dispatch',
  'finance',
  'hr',
  'payroll',
  'machinery',
  'tasks',
  'approvals',
  'reports',
  'settings',
  'audit_logs',
] as const;

export type ErpModule = (typeof ERP_MODULES)[number];

export type PermissionKey = `${ErpModule}:${PermissionAction}`;

export function buildPermissionKey(module: ErpModule, action: PermissionAction): PermissionKey {
  return `${module}:${action}`;
}

export function hasPermission(
  grantedPermissions: ReadonlySet<string> | readonly string[],
  module: ErpModule,
  action: PermissionAction
): boolean {
  const permSet = grantedPermissions instanceof Set ? grantedPermissions : new Set(grantedPermissions);
  if (permSet.has('*:*') || permSet.has(`${module}:manage`)) {
    return true;
  }
  return permSet.has(buildPermissionKey(module, action));
}
