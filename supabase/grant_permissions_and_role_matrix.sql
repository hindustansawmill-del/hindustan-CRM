-- ============================================================================
-- Hindustan Saw Mill — Grants & Role-Permission Matrix Seed
-- Run this in Supabase SQL Editor if service_role / authenticated encounters
-- "permission denied for table ..." and to populate role_permissions for all 12 roles.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Populate granular role_permissions for Hindustan Saw Mill (org 11111111-1111-1111-1111-111111111101)
DO $$
DECLARE
  v_org_id UUID := '11111111-1111-1111-1111-111111111101';
BEGIN
  -- 1. Super Admin & Owner: all permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.organization_id = v_org_id AND r.code IN ('super_admin', 'owner')
  ON CONFLICT DO NOTHING;

  -- 2. General Manager: all modules except system-level manage on settings
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.organization_id = v_org_id AND r.code = 'general_manager'
    AND NOT (p.module = 'settings' AND p.action = 'manage')
  ON CONFLICT DO NOTHING;

  -- 3. Accountant: dashboard, finance, reports, orders (view), purchases (view), payroll (view/approve)
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module IN ('dashboard', 'reports') AND p.action IN ('view', 'export'))
    OR (p.module = 'finance')
    OR (p.module IN ('orders', 'purchases', 'suppliers', 'crm') AND p.action = 'view')
    OR (p.module = 'payroll' AND p.action IN ('view', 'approve', 'export'))
  )
  WHERE r.organization_id = v_org_id AND r.code = 'accountant'
  ON CONFLICT DO NOTHING;

  -- 4. Sales Executive: dashboard, crm, orders, calculator, processed_inventory (view)
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module = 'dashboard' AND p.action = 'view')
    OR (p.module IN ('crm', 'orders') AND p.action IN ('view', 'create', 'edit', 'export'))
    OR (p.module = 'calculator' AND p.action IN ('view', 'create'))
    OR (p.module IN ('processed_inventory', 'raw_inventory') AND p.action = 'view')
  )
  WHERE r.organization_id = v_org_id AND r.code = 'sales_executive'
  ON CONFLICT DO NOTHING;

  -- 5. Purchase Manager: dashboard, suppliers, purchases, calculator, raw_inventory (view)
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module = 'dashboard' AND p.action = 'view')
    OR (p.module IN ('suppliers', 'purchases') AND p.action IN ('view', 'create', 'edit', 'export'))
    OR (p.module = 'calculator' AND p.action IN ('view', 'create'))
    OR (p.module = 'raw_inventory' AND p.action = 'view')
  )
  WHERE r.organization_id = v_org_id AND r.code = 'purchase_manager'
  ON CONFLICT DO NOTHING;

  -- 6. Inventory Manager
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module = 'dashboard' AND p.action = 'view')
    OR (p.module IN ('raw_inventory', 'processed_inventory', 'warehouses', 'calculator') AND p.action IN ('view', 'create', 'edit', 'export'))
  )
  WHERE r.organization_id = v_org_id AND r.code = 'inventory_manager'
  ON CONFLICT DO NOTHING;

  -- 7. Production Supervisor
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module = 'dashboard' AND p.action = 'view')
    OR (p.module IN ('production', 'quality', 'machinery') AND p.action IN ('view', 'create', 'edit'))
    OR (p.module IN ('raw_inventory', 'processed_inventory', 'calculator') AND p.action = 'view')
  )
  WHERE r.organization_id = v_org_id AND r.code = 'production_supervisor'
  ON CONFLICT DO NOTHING;

  -- 8. Warehouse Manager
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module = 'dashboard' AND p.action = 'view')
    OR (p.module IN ('warehouses', 'dispatch', 'raw_inventory', 'processed_inventory') AND p.action IN ('view', 'create', 'edit'))
  )
  WHERE r.organization_id = v_org_id AND r.code = 'warehouse_manager'
  ON CONFLICT DO NOTHING;

  -- 9. HR Manager
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module = 'dashboard' AND p.action = 'view')
    OR (p.module IN ('hr', 'payroll') AND p.action IN ('view', 'create', 'edit', 'export'))
  )
  WHERE r.organization_id = v_org_id AND r.code = 'hr_manager'
  ON CONFLICT DO NOTHING;

  -- 10. Employee
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON (
    (p.module IN ('dashboard', 'tasks', 'calculator') AND p.action = 'view')
    OR (p.module = 'tasks' AND p.action = 'edit')
  )
  WHERE r.organization_id = v_org_id AND r.code = 'employee'
  ON CONFLICT DO NOTHING;

  -- 11. Read-only Auditor: view & export across all modules
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON p.action IN ('view', 'export')
  WHERE r.organization_id = v_org_id AND r.code = 'read_only_auditor'
  ON CONFLICT DO NOTHING;
END $$;
