import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';

export const priorityRouter = Router();

priorityRouter.use(authenticateRequest);

function canAccessPriorityQueue(roles: string[], permissions: Set<string>): boolean {
  return (
    roles.includes('general_manager') ||
    roles.includes('owner') ||
    roles.includes('super_admin') ||
    permissions.has('*:*') ||
    permissions.has('orders:view') ||
    permissions.has('raw_inventory:view')
  );
}

priorityRouter.get('/queue', async (req, res, next) => {
  try {
    if (!canAccessPriorityQueue(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to access the Order Priority Queue');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;

    const includeQuotes = req.query.includeQuotes === 'true';

    const { data, error } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .order('priority_rank', { ascending: true })
      .order('customer_required_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) throw new AppError(500, 'PRIORITY_QUEUE_FAILED', error.message);

    // Exclude purchase vouchers always; exclude unconfirmed drafts unless toggled
    const rows = (data ?? []).filter((r) => {
      if ((r.voucher_type ?? 'sales') === 'purchase') return false;
      if ((r.sheet_mode ?? 'billing') === 'measurement') return false;
      if (!includeQuotes && (r.invoice_status ?? 'confirmed') !== 'confirmed') return false;
      return true;
    });
    const summary = {
      total: rows.length,
      cleared: rows.filter((r) => r.accounts_clearance_status === 'cleared').length,
      pendingAccounts: rows.filter((r) => r.accounts_clearance_status === 'pending_verification').length,
      onHold: rows.filter((r) => r.accounts_clearance_status === 'on_hold').length,
      needsAlteration: rows.filter((r) => r.requires_alteration).length,
      urgent: rows.filter((r) => r.priority_level === 'urgent').length,
      dispatched: rows.filter((r) => r.execution_status === 'dispatched').length,
    };

    res.json({ data: { rows, summary } });
  } catch (err) {
    next(err);
  }
});

const PriorityUpdateSchema = z.object({
  priority_level: z.enum(['urgent', 'high', 'normal', 'low']).optional(),
  priority_rank: z.number().int().min(1).max(9999).optional(),
  execution_status: z.enum(['queued', 'in_alteration', 'ready', 'dispatched']).optional(),
});

priorityRouter.patch('/:id', validateBody(PriorityUpdateSchema), async (req, res, next) => {
  try {
    if (!canAccessPriorityQueue(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to prioritize orders');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const id = String(req.params.id);
    const body = req.body as z.infer<typeof PriorityUpdateSchema>;

    const { data, error } = await supabase
      .from('salesperson_collections')
      .update({
        ...body,
        ...(body.execution_status === 'dispatched'
          ? { dispatched_at: new Date().toISOString() }
          : {}),
        prioritized_by: req.auth!.userId,
        prioritized_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('organization_id', orgId)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(404, 'ORDER_NOT_FOUND', error?.message ?? 'Order not found');
    }

    await supabase.from('audit_logs').insert({
      organization_id: orgId,
      actor_id: req.auth!.userId,
      action: 'order.priority_updated',
      entity_type: 'salesperson_collections',
      entity_id: id,
      after_state: body,
    });

    res.json({ data });
  } catch (err) {
    next(err);
  }
});

const ReorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1),
});

priorityRouter.post('/reorder', validateBody(ReorderSchema), async (req, res, next) => {
  try {
    if (!canAccessPriorityQueue(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to reorder priority queue');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const { orderedIds } = req.body as z.infer<typeof ReorderSchema>;

    await Promise.all(
      orderedIds.map((id, idx) =>
        supabase
          .from('salesperson_collections')
          .update({
            priority_rank: idx + 1,
            prioritized_by: req.auth!.userId,
            prioritized_at: new Date().toISOString(),
          })
          .eq('organization_id', orgId)
          .eq('id', id)
      )
    );

    res.json({ data: { reordered: orderedIds.length } });
  } catch (err) {
    next(err);
  }
});

const SetRankSchema = z.object({
  rank: z.number().int().min(1).max(9999),
});

priorityRouter.post('/:id/set-rank', validateBody(SetRankSchema), async (req, res, next) => {
  try {
    if (!canAccessPriorityQueue(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to set priority number');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const targetId = String(req.params.id);
    const { rank } = req.body as z.infer<typeof SetRankSchema>;

    const { data: activeRows, error } = await supabase
      .from('salesperson_collections')
      .select('id')
      .eq('organization_id', orgId)
      .neq('execution_status', 'dispatched')
      .order('priority_rank', { ascending: true })
      .order('customer_required_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'PRIORITY_RANK_FAILED', error.message);

    const ids = (activeRows ?? []).map((r) => r.id).filter((id) => id !== targetId);
    const insertIdx = Math.min(Math.max(0, rank - 1), ids.length);
    ids.splice(insertIdx, 0, targetId);

    await Promise.all(
      ids.map((id, idx) =>
        supabase
          .from('salesperson_collections')
          .update({
            priority_rank: idx + 1,
            prioritized_by: req.auth!.userId,
            prioritized_at: new Date().toISOString(),
          })
          .eq('organization_id', orgId)
          .eq('id', id)
      )
    );

    res.json({ data: { targetId, rank: insertIdx + 1 } });
  } catch (err) {
    next(err);
  }
});
