-- ============================================================================
-- Hindustan Saw Mill â€” Migration 0003: Hindustan Sales Integration &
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
    'Karthik Shetty', '+91 98450 99881', 'Nilambur Teak Planks â€” 30 CFT',
    138000.00, 85000.00, 25000.00, 'cash', 'partially_settled',
    'Salesperson collected â‚¹85,000 from customer; â‚¹25,000 handed over, â‚¹60,000 pending.', TRUE
  ),
  (
    '11111111-1111-1111-1111-111111111101', 'hindustan', 'HIN-2026-8802',
    'Ananya Constructions', '+91 99001 55667', 'Ananya Builders & Contractors',
    'Karthik Shetty', '+91 98450 99881', 'Sal & Silver Oak Beams â€” 45 CFT',
    81000.00, 50000.00, 0.00, 'upi', 'pending_handover',
    'Collected at site via salesperson UPI; Accountant to follow up for transfer.', TRUE
  ),
  (
    '11111111-1111-1111-1111-111111111101', 'hindustan', 'HIN-2026-8803',
    'Praveen Furniture Works', '+91 97310 44221', 'Praveen Joinery',
    'Arjun Gowda', '+91 97400 22334', 'Honne Wood Planks â€” 20 CFT',
    59000.00, 59000.00, 59000.00, 'bank_transfer', 'settled',
    'Full amount handed over to Accountant.', TRUE
  )
ON CONFLICT (organization_id, external_order_id) DO NOTHING;


-- ============================================================================
-- Hindustan Saw Mill â€” Migration 0004: Accountant Accountability,
-- Customer Due Dates / Auto-Reminders & Owner-Approved Payout Bills
-- ============================================================================

ALTER TABLE public.salesperson_collections
  ADD COLUMN IF NOT EXISTS customer_address TEXT,
  ADD COLUMN IF NOT EXISTS customer_due_date DATE,
  ADD COLUMN IF NOT EXISTS auto_remind_customer BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS customer_amount_paid_direct NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (customer_amount_paid_direct >= 0),
  ADD COLUMN IF NOT EXISTS last_customer_reminder_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invoice_items_json JSONB DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.payout_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  bill_number TEXT NOT NULL,
  payee_name TEXT NOT NULL,
  payee_type TEXT NOT NULL CHECK (payee_type IN ('supplier', 'transporter', 'labour', 'expense', 'other')),
  purpose TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  due_date DATE,
  related_collection_id UUID REFERENCES public.salesperson_collections(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending_owner_approval' CHECK (status IN ('pending_owner_approval', 'approved_for_release', 'rejected', 'released')),
  raised_by UUID REFERENCES public.profiles(id),
  raised_by_email TEXT,
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  released_by UUID REFERENCES public.profiles(id),
  released_at TIMESTAMPTZ,
  payment_method TEXT CHECK (payment_method IN ('cash', 'bank_transfer', 'upi', 'cheque')),
  reference_number TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, bill_number)
);

ALTER TABLE public.payout_bills ENABLE ROW LEVEL SECURITY;

CREATE POLICY payout_bills_org ON public.payout_bills
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.payout_bills TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payout_bills TO authenticated;

-- Seed 2 demo payout bills so Accountant & Owner can test approval -> release flow
INSERT INTO public.payout_bills (
  organization_id, bill_number, payee_name, payee_type, purpose, amount, due_date, status, raised_by_email, is_demo
)
VALUES
  (
    '11111111-1111-1111-1111-111111111101', 'HSM-BILL-2026-0001',
    'Kaveri Forest Timber Depot', 'supplier', 'Teak Log Lot #8801 Balance Settlement',
    45000.00, CURRENT_DATE + INTERVAL '2 days', 'pending_owner_approval', 'accountant@hindustansawmill.in', TRUE
  ),
  (
    '11111111-1111-1111-1111-111111111101', 'HSM-BILL-2026-0002',
    'Sri Chamundeshwari Transport', 'transporter', 'Mysuru-Hunsur Timber Freight Charges',
    6500.00, CURRENT_DATE, 'approved_for_release', 'accountant@hindustansawmill.in', TRUE
  )
ON CONFLICT (organization_id, bill_number) DO NOTHING;

