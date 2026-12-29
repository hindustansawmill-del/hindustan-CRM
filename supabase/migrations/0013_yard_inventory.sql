-- 0013: Real Yard Inventory & Stock Movement Ledger for GM / Owner

CREATE TABLE IF NOT EXISTS public.yard_inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'sawn_timber'
    CHECK (category IN ('raw_logs', 'sawn_timber', 'plywood', 'ready_board', 'other')),
  unit TEXT NOT NULL DEFAULT 'CFT'
    CHECK (unit IN ('CFT', 'CBM', 'PCS', 'SQFT')),
  current_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  reorder_level NUMERIC(14, 4) NOT NULL DEFAULT 0,
  notes TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS yard_inventory_items_unique_idx
  ON public.yard_inventory_items (organization_id, lower(trim(item_name)), category, unit);

CREATE INDEX IF NOT EXISTS yard_inventory_items_org_idx
  ON public.yard_inventory_items (organization_id, category);

CREATE TABLE IF NOT EXISTS public.yard_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  inventory_item_id UUID NOT NULL REFERENCES public.yard_inventory_items(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL
    CHECK (movement_type IN ('opening', 'in', 'out', 'adjustment')),
  qty_change NUMERIC(14, 4) NOT NULL,
  previous_qty NUMERIC(14, 4) NOT NULL,
  new_qty NUMERIC(14, 4) NOT NULL,
  reference_no TEXT,
  reason TEXT,
  logged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS yard_stock_movements_item_idx
  ON public.yard_stock_movements (inventory_item_id, created_at DESC);

CREATE INDEX IF NOT EXISTS yard_stock_movements_org_idx
  ON public.yard_stock_movements (organization_id, created_at DESC);

ALTER TABLE public.yard_inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.yard_stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_full_yard_inventory_items" ON public.yard_inventory_items;
CREATE POLICY "service_role_full_yard_inventory_items"
  ON public.yard_inventory_items FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_full_yard_stock_movements" ON public.yard_stock_movements;
CREATE POLICY "service_role_full_yard_stock_movements"
  ON public.yard_stock_movements FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "yard_inventory_items_org" ON public.yard_inventory_items;
CREATE POLICY "yard_inventory_items_org" ON public.yard_inventory_items
  FOR ALL TO authenticated
  USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

DROP POLICY IF EXISTS "yard_stock_movements_org" ON public.yard_stock_movements;
CREATE POLICY "yard_stock_movements_org" ON public.yard_stock_movements
  FOR ALL TO authenticated
  USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.yard_inventory_items, public.yard_stock_movements TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.yard_inventory_items, public.yard_stock_movements TO authenticated;

NOTIFY pgrst, 'reload schema';
