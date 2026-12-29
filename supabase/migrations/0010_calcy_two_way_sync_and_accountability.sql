-- ============================================================================
-- Migration 0010: Hindustan Calcy Two-Way Sync, Split Payments,
-- Voucher/Mode Separation, Permit Metadata & Sync State Cursor
-- ============================================================================

ALTER TABLE public.salesperson_collections
  ADD COLUMN IF NOT EXISTS calci_sheet_id UUID,
  ADD COLUMN IF NOT EXISTS calci_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invoice_url TEXT,
  ADD COLUMN IF NOT EXISTS voucher_type TEXT NOT NULL DEFAULT 'sales'
    CHECK (voucher_type IN ('sales', 'purchase')),
  ADD COLUMN IF NOT EXISTS sheet_mode TEXT NOT NULL DEFAULT 'billing'
    CHECK (sheet_mode IN ('billing', 'measurement')),
  ADD COLUMN IF NOT EXISTS log_type TEXT NOT NULL DEFAULT 'cut'
    CHECK (log_type IN ('cut', 'round')),
  ADD COLUMN IF NOT EXISTS customer_type TEXT NOT NULL DEFAULT 'b2c'
    CHECK (customer_type IN ('b2b', 'b2c')),
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_split JSONB NOT NULL DEFAULT '{"cash":0,"upi":0,"bank":0}'::jsonb,
  ADD COLUMN IF NOT EXISTS cash_collected_by_salesperson NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS direct_receipt_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS charges_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS additional_charges JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ship_to JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_imported BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS vehicle_no TEXT,
  ADD COLUMN IF NOT EXISTS boe_no TEXT,
  ADD COLUMN IF NOT EXISTS container_no TEXT,
  ADD COLUMN IF NOT EXISTS destination TEXT,
  ADD COLUMN IF NOT EXISTS permit_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS total_pieces NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_cft NUMERIC(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_sqft NUMERIC(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_pushed_to_calci_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sync_error TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_org_calci_sheet_id
  ON public.salesperson_collections (organization_id, calci_sheet_id)
  WHERE calci_sheet_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_collections_voucher_mode
  ON public.salesperson_collections (organization_id, voucher_type, sheet_mode, invoice_status);

CREATE INDEX IF NOT EXISTS idx_collections_vehicle_no
  ON public.salesperson_collections (organization_id, vehicle_no)
  WHERE vehicle_no IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_collections_boe_no
  ON public.salesperson_collections (organization_id, boe_no)
  WHERE boe_no IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.integration_sync_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'idle' CHECK (last_status IN ('idle', 'running', 'ok', 'error')),
  last_error TEXT,
  total_synced INTEGER NOT NULL DEFAULT 0,
  auto_sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, source)
);

ALTER TABLE public.integration_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integration_sync_state_org ON public.integration_sync_state;
CREATE POLICY integration_sync_state_org ON public.integration_sync_state
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.integration_sync_state TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.integration_sync_state TO authenticated;
