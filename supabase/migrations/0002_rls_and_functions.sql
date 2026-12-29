-- ============================================================================
-- Hindustan Saw Mill — Migration 0002: RLS Policies, Immutable Ledger Triggers,
-- Transactional Functions & Analytical Reporting Views
-- ============================================================================

-- 1. SECURITY DEFINER HELPERS FOR RLS
CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.user_has_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid()
      AND (
        r.code IN ('super_admin', 'owner')
        OR (p.module = p_module AND p.action IN (p_action, 'manage'))
      )
  );
$$;

-- 2. IMMUTABILITY TRIGGERS (Prevent silent deletion/overwrites of ledgers)
CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Ledger records in % are immutable. Create a compensating transaction instead.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_stock_movements_immutable
  BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

-- Prevent negative available volume on raw_logs
CREATE OR REPLACE FUNCTION public.enforce_non_negative_raw_log()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.available_volume_cft < 0 THEN
    RAISE EXCEPTION 'Negative raw timber inventory is prohibited (log_code: %)', NEW.log_code;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_raw_logs_non_negative
  BEFORE INSERT OR UPDATE ON public.raw_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_non_negative_raw_log();

-- 3. ANALYTICAL VIEWS FOR EXECUTIVE DASHBOARD
CREATE OR REPLACE VIEW public.v_species_stock_summary AS
SELECT
  ws.organization_id,
  ws.id AS species_id,
  ws.code AS species_code,
  ws.name AS species_name,
  ws.low_stock_threshold_cft,
  COALESCE(SUM(rl.available_volume_cft) FILTER (WHERE rl.status IN ('available', 'reserved')), 0) AS raw_available_cft,
  COALESCE(SUM(rl.total_landed_cost) FILTER (WHERE rl.status IN ('available', 'reserved')), 0) AS raw_valuation,
  COALESCE((
    SELECT SUM(ft.volume_cft)
    FROM public.finished_timber ft
    WHERE ft.species_id = ws.id AND ft.status IN ('available', 'partially_reserved', 'reserved')
  ), 0) AS processed_available_cft
FROM public.wood_species ws
LEFT JOIN public.raw_logs rl ON rl.species_id = ws.id
WHERE ws.is_archived = FALSE
GROUP BY ws.organization_id, ws.id, ws.code, ws.name, ws.low_stock_threshold_cft;

CREATE OR REPLACE VIEW public.v_low_stock_alerts AS
SELECT
  organization_id,
  species_id,
  species_code,
  species_name,
  raw_available_cft,
  low_stock_threshold_cft
FROM public.v_species_stock_summary
WHERE raw_available_cft < low_stock_threshold_cft;

CREATE OR REPLACE VIEW public.v_warehouse_utilization AS
SELECT
  w.organization_id,
  w.branch_id,
  w.id AS warehouse_id,
  w.code,
  w.name,
  w.capacity_cft,
  COALESCE(SUM(rl.available_volume_cft) FILTER (WHERE rl.status IN ('available', 'reserved', 'in_processing')), 0)
    + COALESCE((SELECT SUM(ft.volume_cft) FROM public.finished_timber ft WHERE ft.warehouse_id = w.id AND ft.status <> 'dispatched'), 0) AS occupied_cft
FROM public.warehouses w
LEFT JOIN public.raw_logs rl ON rl.warehouse_id = w.id
WHERE w.is_archived = FALSE
GROUP BY w.organization_id, w.branch_id, w.id, w.code, w.name, w.capacity_cft;

-- 4. ENABLE ROW LEVEL SECURITY ON ALL CORE TABLES
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'organizations','organization_settings','branches','roles','profiles','user_roles',
    'wood_species','timber_categories','quality_grades','warehouses','warehouse_zones',
    'suppliers','purchase_requests','purchase_orders','purchase_order_items',
    'goods_receipts','goods_receipt_items','timber_batches','raw_logs','measurement_records',
    'stock_movements','stock_reservations','machinery','production_orders','production_inputs',
    'production_outputs','production_stage_history','finished_timber','quality_inspections',
    'customers','leads','lead_activities','follow_ups','customer_orders','customer_order_items',
    'dispatches','dispatch_items','expense_categories','expenses','payment_records',
    'employees','attendance','payroll_records','machine_maintenance','tasks','approvals',
    'notifications','attachments','audit_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Organization-level isolation policies
CREATE POLICY org_select ON public.organizations
  FOR SELECT USING (id = public.current_user_org_id());

CREATE POLICY org_settings_select ON public.organization_settings
  FOR SELECT USING (organization_id = public.current_user_org_id());

CREATE POLICY org_settings_update ON public.organization_settings
  FOR UPDATE USING (
    organization_id = public.current_user_org_id()
    AND public.user_has_permission('settings', 'edit')
  );

CREATE POLICY branches_org_isolation ON public.branches
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

CREATE POLICY profiles_org_isolation ON public.profiles
  FOR SELECT USING (organization_id = public.current_user_org_id());

CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE USING (id = auth.uid());

-- Generic org-scoped read/write policies for primary operational tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'wood_species','timber_categories','quality_grades','warehouses',
    'suppliers','purchase_requests','purchase_orders','goods_receipts',
    'timber_batches','raw_logs','measurement_records','stock_movements',
    'stock_reservations','machinery','production_orders','finished_timber',
    'quality_inspections','customers','leads','follow_ups','customer_orders',
    'dispatches','expense_categories','expenses','payment_records',
    'employees','attendance','payroll_records','machine_maintenance',
    'tasks','approvals','notifications','attachments','audit_logs'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I_org_read ON public.%I FOR SELECT USING (organization_id = public.current_user_org_id());',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_org_insert ON public.%I FOR INSERT WITH CHECK (organization_id = public.current_user_org_id());',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_org_update ON public.%I FOR UPDATE USING (organization_id = public.current_user_org_id());',
      tbl, tbl
    );
  END LOOP;
END $$;
