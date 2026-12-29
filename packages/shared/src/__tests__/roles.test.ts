import { describe, expect, it } from 'vitest';
import { buildPermissionKey, hasPermission, SYSTEM_ROLES } from '../roles.js';

describe('Role and permission helpers', () => {
  it('defines all 12 required enterprise roles', () => {
    expect(SYSTEM_ROLES).toHaveLength(12);
    expect(SYSTEM_ROLES).toContain('owner');
    expect(SYSTEM_ROLES).toContain('read_only_auditor');
  });

  it('grants access when exact permission or module:manage or *:* is present', () => {
    const perms = new Set([buildPermissionKey('raw_inventory', 'view'), 'orders:manage']);
    expect(hasPermission(perms, 'raw_inventory', 'view')).toBe(true);
    expect(hasPermission(perms, 'raw_inventory', 'create')).toBe(false);
    expect(hasPermission(perms, 'orders', 'approve')).toBe(true);
    expect(hasPermission(['*:*'], 'payroll', 'manage')).toBe(true);
  });
});
