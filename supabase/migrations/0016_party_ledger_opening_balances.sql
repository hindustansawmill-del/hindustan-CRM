-- 0016: Per-Party Ledger Opening Balances (Start Fresh vs Carry Forward)

CREATE TABLE IF NOT EXISTS public.party_opening_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  party_key TEXT NOT NULL,
  party_name TEXT NOT NULL DEFAULT '',
  opening_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (opening_amount >= 0),
  balance_type TEXT NOT NULL DEFAULT 'dr' CHECK (balance_type IN ('dr', 'cr')),
  mode TEXT NOT NULL DEFAULT 'carry' CHECK (mode IN ('fresh', 'carry')),
  as_of_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, party_key)
);

CREATE INDEX IF NOT EXISTS idx_party_opening_balances_org
  ON public.party_opening_balances (organization_id);

ALTER TABLE public.party_opening_balances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_full_party_opening_balances" ON public.party_opening_balances;
CREATE POLICY "service_role_full_party_opening_balances"
  ON public.party_opening_balances FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "party_opening_balances_org" ON public.party_opening_balances;
CREATE POLICY "party_opening_balances_org" ON public.party_opening_balances
  FOR ALL TO authenticated
  USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.party_opening_balances TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.party_opening_balances TO authenticated;

NOTIFY pgrst, 'reload schema';
