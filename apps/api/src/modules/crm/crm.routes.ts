import { Router } from 'express';
import { z } from 'zod';
import {
  CustomerCreateSchema,
  LeadCreateSchema,
  LeadStageUpdateSchema,
} from '@hindustan-erp/shared';
import { logger } from '../../config/logger.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

import { calcySyncService } from '../integrations/calcy-sync.service.js';

export const crmRouter = Router();

crmRouter.use(authenticateRequest);

crmRouter.get('/customers', requirePermission('crm', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('customers')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .eq('is_archived', false)
      .order('name');

    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const pattern = `%${req.query.q.trim()}%`;
      query = query.or(`name.ilike.${pattern},company_name.ilike.${pattern},phone.ilike.${pattern}`);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'CUSTOMERS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

crmRouter.post(
  '/customers',
  requirePermission('crm', 'create'),
  validateBody(CustomerCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('customers')
        .insert({
          ...req.body,
          email: req.body.email || null,
          organization_id: req.auth!.organizationId,
          assigned_sales_exec_id: req.auth!.userId,
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'CUSTOMER_CREATE_FAILED', error?.message ?? 'Failed to create customer');
      }
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

crmRouter.get('/leads', requirePermission('crm', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('leads')
      .select('*, wood_species(code, name), customers(name, company_name)')
      .eq('organization_id', req.auth!.organizationId)
      .order('created_at', { ascending: false });

    if (typeof req.query.branchId === 'string') {
      query = query.eq('branch_id', req.query.branchId);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'LEADS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

crmRouter.post(
  '/leads',
  requirePermission('crm', 'create'),
  validateBody(LeadCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('leads')
        .insert({
          ...req.body,
          organization_id: req.auth!.organizationId,
          assigned_to: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'LEAD_CREATE_FAILED', error?.message ?? 'Failed to create lead');
      }

      await supabase.from('lead_activities').insert({
        lead_id: data.id,
        activity_type: 'created',
        summary: `Lead "${data.title}" created`,
        created_by: req.auth!.userId,
      });

      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

crmRouter.patch(
  '/leads/:id/stage',
  requirePermission('crm', 'edit'),
  validateBody(LeadStageUpdateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const leadId = String(req.params.id);
      const { data: before } = await supabase
        .from('leads')
        .select('stage')
        .eq('id', leadId)
        .eq('organization_id', req.auth!.organizationId)
        .single();

      if (!before) throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead not found');

      const { data, error } = await supabase
        .from('leads')
        .update({ stage: req.body.stage, updated_at: new Date().toISOString() })
        .eq('id', leadId)
        .select()
        .single();

      if (error || !data) throw new AppError(400, 'LEAD_UPDATE_FAILED', error?.message ?? 'Update failed');

      await supabase.from('lead_activities').insert({
        lead_id: leadId,
        activity_type: 'stage_change',
        summary: `Moved from ${before.stage} to ${req.body.stage}`,
        created_by: req.auth!.userId,
      });

      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

export async function getDecayingLeads(organizationId: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('leads')
    .select('id, title, contact_name, contact_phone, stage, estimated_value, updated_at, created_at')
    .eq('organization_id', organizationId)
    .not('stage', 'in', '("Completed","Lost","On Hold")');

  if (error) throw new AppError(500, 'DECAY_CHECK_FAILED', error.message);

  const now = Date.now();
  return (data ?? [])
    .map((l) => {
      const lastTouch = new Date(l.updated_at || l.created_at).getTime();
      const hoursIdle = Math.floor((now - lastTouch) / 3_600_000);
      return {
        ...l,
        hoursIdle,
        severity: hoursIdle >= 48 ? ('critical' as const) : ('warning' as const),
      };
    })
    .filter((l) => l.hoursIdle >= 24)
    .sort((a, b) => b.hoursIdle - a.hoursIdle);
}

export async function runDealDecayCheck(organizationId: string) {
  const decaying = await getDecayingLeads(organizationId);
  if (decaying.length > 0) {
    logger.warn('Deal Decay Alert: leads untouched for 24h+', {
      organizationId,
      count: decaying.length,
      criticalCount: decaying.filter((d) => d.severity === 'critical').length,
    });
  }
  return decaying;
}

crmRouter.get('/leads/decay-alerts', requirePermission('crm', 'view'), async (req, res, next) => {
  try {
    const decaying = await getDecayingLeads(req.auth!.organizationId);
    res.json({ data: decaying });
  } catch (err) {
    next(err);
  }
});

crmRouter.post('/leads/:id/touch', requirePermission('crm', 'edit'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const leadId = String(req.params.id);
    const { summary } = z
      .object({ summary: z.string().max(500).optional() })
      .parse(req.body ?? {});

    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('leads')
      .update({ updated_at: nowIso })
      .eq('id', leadId)
      .eq('organization_id', req.auth!.organizationId)
      .select()
      .single();

    if (error || !data) throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead not found');

    await supabase.from('lead_activities').insert({
      lead_id: leadId,
      activity_type: 'follow_up',
      summary: summary?.trim() || 'Sales follow-up logged (Deal Decay cleared)',
      created_by: req.auth!.userId,
    });

    res.json({ data });
  } catch (err) {
    next(err);
  }
});

crmRouter.post('/leads/:id/create-calcy-quote', requirePermission('crm', 'edit'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const leadId = String(req.params.id);
    const orgId = req.auth!.organizationId;

    const { data: lead, error } = await supabase
      .from('leads')
      .select('id, title, contact_name, contact_phone, notes')
      .eq('id', leadId)
      .eq('organization_id', orgId)
      .single();

    if (error || !lead) throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead not found');

    const draft = await calcySyncService.createDraftInCalcy({
      customerName: lead.contact_name,
      customerPhone: lead.contact_phone,
      title: lead.title,
      notes: lead.notes ?? undefined,
      salespersonName: req.auth!.email ?? 'CRM Staff',
    });

    await supabase.from('lead_activities').insert({
      lead_id: lead.id,
      activity_type: 'calcy_quote',
      summary: `Created Calcy draft quote ${draft.referenceNumber} (${draft.invoiceUrl})`,
      created_by: req.auth!.userId,
    });

    await supabase
      .from('leads')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', lead.id);

    res.status(201).json({ data: draft });
  } catch (err) {
    next(err);
  }
});
