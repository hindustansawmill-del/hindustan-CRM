-- Migration 0009: Add invoice_status column on salesperson_collections
ALTER TABLE public.salesperson_collections
  ADD COLUMN IF NOT EXISTS invoice_status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (invoice_status IN ('confirmed', 'unconfirmed'));

CREATE INDEX IF NOT EXISTS idx_collections_invoice_status
  ON public.salesperson_collections (organization_id, invoice_status);
