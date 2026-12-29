-- ============================================================================
-- Hindustan Saw Mill — Migration 0004: Accountant Accountability,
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
