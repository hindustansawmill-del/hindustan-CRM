-- 0007: WhatsApp Lead Conversions synced from Hindustan Connect

CREATE TABLE IF NOT EXISTS public.whatsapp_employee_conversions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_email TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  whatsapp_phone TEXT,
  total_assigned INTEGER NOT NULL DEFAULT 0,
  contacted_count INTEGER NOT NULL DEFAULT 0,
  interested_count INTEGER NOT NULL DEFAULT 0,
  converted_count INTEGER NOT NULL DEFAULT 0,
  lost_count INTEGER NOT NULL DEFAULT 0,
  conversion_rate INTEGER NOT NULL DEFAULT 0,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, employee_email)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_converted_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  external_contact_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  company_name TEXT,
  city TEXT,
  product TEXT,
  employee_name TEXT,
  employee_email TEXT,
  lead_status TEXT NOT NULL DEFAULT 'new',
  converted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, external_contact_id)
);

ALTER TABLE public.whatsapp_employee_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_converted_leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY whatsapp_emp_conv_select ON public.whatsapp_employee_conversions
  FOR SELECT USING (true);
CREATE POLICY whatsapp_conv_leads_select ON public.whatsapp_converted_leads
  FOR SELECT USING (true);
