-- ============================================================================
-- Hindustan Saw Mill — Migration 0006: Meta WhatsApp Cloud API
-- Custom Templates (Utility + Marketing) & Message Delivery Logs
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  meta_template_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('UTILITY', 'MARKETING')),
  language_code TEXT NOT NULL DEFAULT 'en',
  body_preview TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, meta_template_name)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_message_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  collection_id UUID REFERENCES public.salesperson_collections(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  message_type TEXT NOT NULL CHECK (message_type IN ('overdue_reminder', 'marketing', 'custom')),
  template_name TEXT,
  rendered_body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped_unconfigured')),
  meta_message_id TEXT,
  error_message TEXT,
  sent_by UUID REFERENCES public.profiles(id),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_message_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY wa_templates_org ON public.whatsapp_templates
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

CREATE POLICY wa_logs_org ON public.whatsapp_message_logs
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.whatsapp_templates, public.whatsapp_message_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_templates, public.whatsapp_message_logs TO authenticated;

INSERT INTO public.whatsapp_templates (
  organization_id, name, meta_template_name, category, language_code, body_preview
)
VALUES
  (
    '11111111-1111-1111-1111-111111111101',
    'Overdue Payment Reminder',
    'payment_overdue_reminder',
    'UTILITY',
    'en',
    'Hello {{1}}, reminder from Hindustan Saw Mill for invoice {{2}}. Remaining balance ₹{{3}} was due on {{4}}. Please clear at your earliest convenience.'
  ),
  (
    '11111111-1111-1111-1111-111111111101',
    'Timber Arrival & Seasonal Offer',
    'hindustan_timber_offer',
    'MARKETING',
    'en',
    'Hello {{1}}, fresh stock of {{2}} has arrived at Hindustan Saw Mill, Mysuru. Contact us for special rates valid until {{3}}.'
  )
ON CONFLICT (organization_id, meta_template_name) DO NOTHING;
