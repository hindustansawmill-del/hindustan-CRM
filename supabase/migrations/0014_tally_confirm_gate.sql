-- 0014: Accountant "Confirm to Tally" Gate on Daily Invoices
-- Salespeople in Calcy cannot directly push entries into CRM Cashbook, Daybook,
-- Party Ledger, or Follow-ups until Accountant reviews/edits and confirms to Tally.

ALTER TABLE public.salesperson_collections
  ADD COLUMN IF NOT EXISTS tally_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tally_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tally_confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tally_notes TEXT;

-- Preserve historical books & CRM-edited invoices prior to 2026-12-29
UPDATE public.salesperson_collections
SET
  tally_confirmed = true,
  tally_confirmed_at = COALESCE(last_pushed_to_calci_at, confirmed_at, now())
WHERE tally_confirmed = false
  AND (
    confirmed_at < '2026-12-29T00:00:00Z'
    OR last_pushed_to_calci_at IS NOT NULL
    OR COALESCE(amount_handed_over, 0) > 0
  );

CREATE INDEX IF NOT EXISTS idx_salesperson_collections_tally_confirmed
  ON public.salesperson_collections (organization_id, tally_confirmed, confirmed_at DESC);

NOTIFY pgrst, 'reload schema';
