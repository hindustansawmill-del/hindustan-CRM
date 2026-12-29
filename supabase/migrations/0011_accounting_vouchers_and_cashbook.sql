-- ============================================================================
-- Migration 0011: Tally-Style Accounting Vouchers, Cashbook, Daybook &
-- Account Opening Balances
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.accounting_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  voucher_number TEXT NOT NULL,
  voucher_date DATE NOT NULL DEFAULT CURRENT_DATE,
  voucher_type TEXT NOT NULL CHECK (voucher_type IN ('receipt', 'payment', 'contra', 'journal')),
  account TEXT NOT NULL CHECK (account IN ('cash', 'upi', 'bank')),
  to_account TEXT CHECK (to_account IN ('cash', 'upi', 'bank')),
  party_name TEXT NOT NULL DEFAULT '',
  party_phone TEXT,
  category TEXT NOT NULL DEFAULT 'General',
  narration TEXT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reference_number TEXT,
  related_collection_id UUID REFERENCES public.salesperson_collections(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'tally_import', 'system')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, voucher_number)
);

CREATE INDEX IF NOT EXISTS idx_accounting_vouchers_org_date
  ON public.accounting_vouchers (organization_id, voucher_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_accounting_vouchers_org_account
  ON public.accounting_vouchers (organization_id, account, voucher_date);

CREATE TABLE IF NOT EXISTS public.accounting_opening_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  account TEXT NOT NULL CHECK (account IN ('cash', 'upi', 'bank')),
  as_of_date DATE NOT NULL DEFAULT DATE_TRUNC('year', CURRENT_DATE)::date,
  opening_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes TEXT,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, account)
);

ALTER TABLE public.accounting_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_opening_balances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounting_vouchers_org ON public.accounting_vouchers;
CREATE POLICY accounting_vouchers_org ON public.accounting_vouchers
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

DROP POLICY IF EXISTS accounting_opening_balances_org ON public.accounting_opening_balances;
CREATE POLICY accounting_opening_balances_org ON public.accounting_opening_balances
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.accounting_vouchers, public.accounting_opening_balances TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounting_vouchers, public.accounting_opening_balances TO authenticated;
