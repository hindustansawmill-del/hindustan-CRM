import { Router } from 'express';
import { HindustanOrderConfirmedSchema, normalizePhoneKey, roundTo } from '@hindustan-erp/shared';
import { resolveDefaultOrgId } from '../../config/org.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';

export const integrationsRouter = Router();

async function processHindustanOrder(organizationId: string, body: ReturnType<typeof HindustanOrderConfirmedSchema.parse>) {
  const supabase = getSupabaseAdmin();

  // Idempotent check on external_order_id
  const { data: existing } = await supabase
    .from('salesperson_collections')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('external_order_id', body.external_order_id)
    .maybeSingle();

  if (existing) {
    return { collection: existing, created: false };
  }

  // Match or create customer in CRM by normalized phone (last 10 digits)
  let customerId: string | null = null;
  const incomingPhoneKey = normalizePhoneKey(body.customer_phone);
  const { data: orgCustomers } = await supabase
    .from('customers')
    .select('id, phone')
    .eq('organization_id', organizationId)
    .eq('is_archived', false);

  const existingCust = (orgCustomers ?? []).find(
    (c) => normalizePhoneKey(c.phone) === incomingPhoneKey
  );

  if (existingCust) {
    customerId = existingCust.id;
  } else {
    const custCode = `HIN-CUST-${String(Date.now()).slice(-5)}`;
    const { data: newCust } = await supabase
      .from('customers')
      .insert({
        organization_id: organizationId,
        customer_code: custCode,
        name: body.customer_name,
        company_name: body.customer_company ?? null,
        phone: body.customer_phone,
        category: 'Hindustan Synced Customer',
      })
      .select('id')
      .single();
    customerId = newCust?.id ?? null;
  }

  const collected = roundTo(body.amount_collected_by_salesperson, 2);
  const status = collected > 0 ? 'pending_handover' : 'settled';

  const { data: collection, error } = await supabase
    .from('salesperson_collections')
    .insert({
      organization_id: organizationId,
      external_source: 'hindustan',
      external_order_id: body.external_order_id,
      customer_id: customerId,
      customer_name: body.customer_name,
      customer_phone: body.customer_phone,
      customer_company: body.customer_company ?? null,
      salesperson_name: body.salesperson_name,
      salesperson_phone: body.salesperson_phone ?? null,
      order_summary: body.order_summary ?? null,
      total_order_amount: roundTo(body.total_order_amount, 2),
      amount_collected_by_salesperson: collected,
      amount_handed_over: 0,
      collection_mode: body.collection_mode,
      status,
      confirmed_at: body.confirmed_at ?? new Date().toISOString(),
      notes: body.notes ?? 'Synced from Hindustan app upon order confirmation',
    })
    .select()
    .single();

  if (error || !collection) {
    throw new AppError(400, 'HINDUSTAN_SYNC_FAILED', error?.message ?? 'Failed to sync Hindustan order');
  }

  return { collection, created: true };
}

/**
 * External Webhook endpoint called by the separate "Hindustan" app when an order confirms.
 * Authenticated via `x-hindustan-webhook-secret` header (matches HINDUSTAN_WEBHOOK_SECRET env var).
 */
integrationsRouter.post(
  '/hindustan/order-confirmed',
  validateBody(HindustanOrderConfirmedSchema),
  async (req, res, next) => {
    try {
      const configuredSecret = process.env.HINDUSTAN_WEBHOOK_SECRET?.trim();
      const incomingSecret = req.headers['x-hindustan-webhook-secret'];

      if (configuredSecret && incomingSecret !== configuredSecret) {
        throw new AppError(401, 'INVALID_WEBHOOK_SECRET', 'Invalid Hindustan webhook secret');
      }

      const orgId = await resolveDefaultOrgId();
      const result = await processHindustanOrder(orgId, req.body);
      res.status(result.created ? 201 : 200).json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Authenticated UI test/simulation endpoint so Admins/Accountants can test
 * Hindustan order confirmation sync directly from the CRM UI.
 */
integrationsRouter.post(
  '/hindustan/simulate',
  authenticateRequest,
  validateBody(HindustanOrderConfirmedSchema),
  async (req, res, next) => {
    try {
      const result = await processHindustanOrder(req.auth!.organizationId, req.body);
      res.status(result.created ? 201 : 200).json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);
