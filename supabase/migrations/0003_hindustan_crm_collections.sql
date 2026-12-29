-- ============================================================================
-- Hindustan Saw Mill — Migration 0003: Hindustan Sales Integration &
-- Salesperson Collections (Accountant Follow-up & Handover Ledger)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.salesperson_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  external_source TEXT NOT NULL DEFAULT 'hindustan',
  external_order_id TEXT NOT NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_company TEXT,
  salesperson_name TEXT NOT NULL,
  salesperson_phone TEXT,
  order_summary TEXT,
  total_order_amount NUMERIC(14,2) NOT NULL CHECK (total_order_amount >= 0),
  amount_collected_by_salesperson NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount_collected_by_salesperson >= 0),
  amount_handed_over NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount_handed_over >= 0),
  balance_due_from_salesperson NUMERIC(14,2) GENERATED ALWAYS AS (GREATEST(amount_collected_by_salesperson - amount_handed_over, 0)) STORED,
  collection_mode TEXT NOT NULL DEFAULT 'cash',
  status TEXT NOT NULL DEFAULT 'pending_handover' CHECK (status IN ('pending_handover', 'partially_settled', 'settled')),
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, external_order_id)
);

CREATE TABLE IF NOT EXISTS public.salesperson_collection_handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  collection_id UUID NOT NULL REFERENCES public.salesperson_collections(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'upi', 'cheque')),
  reference_number TEXT,
  notes TEXT,
  received_by UUID REFERENCES public.profiles(id),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.salesperson_follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  collection_id UUID NOT NULL REFERENCES public.salesperson_collections(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('call', 'whatsapp', 'meeting', 'reminder')),
  due_at TIMESTAMPTZ,
  notes TEXT NOT NULL,
  logged_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.salesperson_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salesperson_collection_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salesperson_follow_ups ENABLE ROW LEVEL SECURITY;

CREATE POLICY sp_collections_org ON public.salesperson_collections
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

CREATE POLICY sp_handovers_org ON public.salesperson_collection_handovers
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

CREATE POLICY sp_followups_org ON public.salesperson_follow_ups
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.salesperson_collections, public.salesperson_collection_handovers, public.salesperson_follow_ups TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salesperson_collections, public.salesperson_collection_handovers, public.salesperson_follow_ups TO authenticated;

-- Seed 3 realistic Hindustan-synced salesperson collections for the Accountant
INSERT INTO public.salesperson_collections (
  organization_id, external_source, external_order_id, customer_name, customer_phone,
  customer_company, salesperson_name, salesperson_phone, order_summary,
  total_order_amount, amount_collected_by_salesperson, amount_handed_over,
  collection_mode, status, notes, is_demo
)
VALUES
  (
    '11111111-1111-1111-1111-111111111101', 'hindustan', 'HIN-2026-8801',
    'Raghavendra Rao', '+91 98451 77889', 'Mysuru Heritage Doors',
    'Karthik Shetty', '+91 98450 99881', 'Nilambur Teak Planks — 30 CFT',
    138000.00, 85000.00, 25000.00, 'cash', 'partially_settled',
    'Salesperson collected ₹85,000 from customer; ₹25,000 handed over, ₹60,000 pending.', TRUE
  ),
  (
    '11111111-1111-1111-1111-111111111101', 'hindustan', 'HIN-2026-8802',
    'Ananya Constructions', '+91 99001 55667', 'Ananya Builders & Contractors',
    'Karthik Shetty', '+91 98450 99881', 'Sal & Silver Oak Beams — 45 CFT',
    81000.00, 50000.00, 0.00, 'upi', 'pending_handover',
    'Collected at site via salesperson UPI; Accountant to follow up for transfer.', TRUE
  ),
  (
    '11111111-1111-1111-1111-111111111101', 'hindustan', 'HIN-2026-8803',
    'Praveen Furniture Works', '+91 97310 44221', 'Praveen Joinery',
    'Arjun Gowda', '+91 97400 22334', 'Honne Wood Planks — 20 CFT',
    59000.00, 59000.00, 59000.00, 'bank_transfer', 'settled',
    'Full amount handed over to Accountant.', TRUE
  )
ON CONFLICT (organization_id, external_order_id) DO NOTHING;
