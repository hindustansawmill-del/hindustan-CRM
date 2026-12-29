-- Migration 0008: Add customer_gstin column on salesperson_collections
ALTER TABLE public.salesperson_collections
  ADD COLUMN IF NOT EXISTS customer_gstin TEXT;

CREATE INDEX IF NOT EXISTS idx_collections_customer_gstin
  ON public.salesperson_collections (organization_id, customer_gstin)
  WHERE customer_gstin IS NOT NULL;
