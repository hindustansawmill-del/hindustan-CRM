-- Migration 0007: Order Alterations, Customer Required Date, Accounts Clearance & Priority Queue

ALTER TABLE public.salesperson_collections
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_mode IN ('cash', 'upi', 'credit', 'split')),
  ADD COLUMN IF NOT EXISTS upi_reference TEXT,
  ADD COLUMN IF NOT EXISTS customer_required_date DATE,
  ADD COLUMN IF NOT EXISTS alterations TEXT,
  ADD COLUMN IF NOT EXISTS requires_alteration BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS accounts_clearance_status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK (accounts_clearance_status IN ('pending_verification', 'cleared', 'on_hold')),
  ADD COLUMN IF NOT EXISTS accounts_cleared_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS accounts_cleared_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accounts_decision_notes TEXT,
  ADD COLUMN IF NOT EXISTS priority_level TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority_level IN ('urgent', 'high', 'normal', 'low')),
  ADD COLUMN IF NOT EXISTS priority_rank INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS execution_status TEXT NOT NULL DEFAULT 'queued'
    CHECK (execution_status IN ('queued', 'in_alteration', 'ready', 'dispatched')),
  ADD COLUMN IF NOT EXISTS prioritized_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS prioritized_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_collections_priority_queue
  ON public.salesperson_collections (organization_id, execution_status, priority_rank, customer_required_date);

CREATE INDEX IF NOT EXISTS idx_collections_accounts_clearance
  ON public.salesperson_collections (organization_id, accounts_clearance_status);
