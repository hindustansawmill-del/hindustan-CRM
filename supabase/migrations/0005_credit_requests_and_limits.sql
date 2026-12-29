-- ============================================================================
-- Hindustan Saw Mill — Migration 0005: Customer Credit Limits &
-- Owner Credit Approval Requests (New & Over-Limit Customers)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.customer_credit_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  external_sheet_id TEXT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_address TEXT,
  requested_amount NUMERIC(14,2) NOT NULL CHECK (requested_amount > 0),
  requested_by_salesperson TEXT NOT NULL,
  request_type TEXT NOT NULL DEFAULT 'new_customer' CHECK (request_type IN ('new_customer', 'over_credit_limit')),
  status TEXT NOT NULL DEFAULT 'pending_owner_approval' CHECK (status IN ('pending_owner_approval', 'approved', 'rejected')),
  approved_credit_limit NUMERIC(14,2),
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.customer_credit_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY credit_requests_org ON public.customer_credit_requests
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.customer_credit_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_credit_requests TO authenticated;
