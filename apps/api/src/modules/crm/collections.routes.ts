import { Router } from 'express';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import {
  CollectionAccountantUpdateSchema,
  hasPermission,
  roundTo,
  SalespersonFollowUpCreateSchema,
  SalespersonHandoverCreateSchema,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { calcySyncService } from '../integrations/calcy-sync.service.js';
import { isWhatsAppConfigured, whatsappService } from '../whatsapp/whatsapp.service.js';

export const collectionsRouter = Router();

const CALCY_CASH_KV_ID =
  process.env.HINDUSTAN_CASH_KV_ID?.trim() || '00000000-0000-4000-8000-000000000002';

async function subtractFromCalcyCashKv(salespersonName: string, amount: number): Promise<void> {
  const hindustanUrl = process.env.HINDUSTAN_SUPABASE_URL;
  const hindustanKey = process.env.HINDUSTAN_SUPABASE_KEY;
  if (!hindustanUrl || !hindustanKey || amount <= 0) return;

  try {
    const hSb = createClient(hindustanUrl, hindustanKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: kvRow } = await hSb
      .from('measurement_sheets')
      .select('notes')
      .eq('id', CALCY_CASH_KV_ID)
      .maybeSingle();

    const map: Record<string, number> = kvRow?.notes ? JSON.parse(kvRow.notes) : {};
    const spKey = salespersonName.trim();
    map[spKey] = Math.max(0, roundTo((map[spKey] || 0) - amount, 2));

    await hSb.from('measurement_sheets').upsert(
      {
        id: CALCY_CASH_KV_ID,
        user_id: null,
        sheet_name: '__HS_SALESPERSON_CASH_KV__',
        customer_name: '',
        project_name: '',
        reference_number: '',
        measurement_date: '2026-01-01',
        notes: JSON.stringify(map),
        total_entries: Object.keys(map).length,
        total_pieces: 0,
        total_cft: 0,
        total_sqft: Object.values(map).reduce((s, v) => s + Number(v || 0), 0),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-fatal
  }
}

collectionsRouter.use(authenticateRequest);

collectionsRouter.get('/sync-status', requirePermission('crm', 'view'), async (req, res, next) => {
  try {
    const status = await calcySyncService.getSyncStatus(req.auth!.organizationId);
    res.json({ data: status });
  } catch (err) {
    next(err);
  }
});

collectionsRouter.get('/calcy-health', requirePermission('crm', 'view'), async (_req, res, next) => {
  try {
    const health = await calcySyncService.checkHealth();
    res.json({ data: health });
  } catch (err) {
    next(err);
  }
});

collectionsRouter.get('/', requirePermission('crm', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;

    const [colRes, fuRes, hoRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .order('confirmed_at', { ascending: false }),
      supabase
        .from('salesperson_follow_ups')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false }),
      supabase
        .from('salesperson_collection_handovers')
        .select('*')
        .eq('organization_id', orgId)
        .order('received_at', { ascending: false }),
    ]);

    if (colRes.error) throw new AppError(500, 'COLLECTIONS_FETCH_FAILED', colRes.error.message);

    const collections = colRes.data ?? [];
    const followUps = fuRes.data ?? [];
    const handovers = hoRes.data ?? [];

    // Aggregate full billed + Cash/UPI/Bank receipts + cash-held due per creator
    // so any Accounts price/discount/payment update reflects immediately on their card
    const bySalespersonMap = new Map<
      string,
      {
        salesperson_name: string;
        salesperson_phone: string | null;
        orders_count: number;
        confirmed_count: number;
        enquiry_count: number;
        total_billed: number;
        total_collected: number; // Cash collected by SP
        total_upi: number;
        total_bank: number;
        total_direct_upi_bank: number;
        total_received: number; // Cash + UPI + Bank
        total_customer_due: number;
        total_handed_over: number;
        balance_due: number; // Cash still due from SP
        accounts_updated_count: number;
        last_activity_at: string | null;
      }
    >();

    for (const c of collections) {
      // Only count sales billing sheets toward salesperson accountability
      const vType = c.voucher_type ?? 'sales';
      const sMode = c.sheet_mode ?? 'billing';
      if (vType !== 'sales' || sMode !== 'billing') continue;

      const displayName = String(c.salesperson_name || 'Unassigned Staff').trim();
      const key = displayName.toLowerCase();
      const prev = bySalespersonMap.get(key) ?? {
        salesperson_name: displayName,
        salesperson_phone: c.salesperson_phone ?? null,
        orders_count: 0,
        confirmed_count: 0,
        enquiry_count: 0,
        total_billed: 0,
        total_collected: 0,
        total_upi: 0,
        total_bank: 0,
        total_direct_upi_bank: 0,
        total_received: 0,
        total_customer_due: 0,
        total_handed_over: 0,
        balance_due: 0,
        accounts_updated_count: 0,
        last_activity_at: null,
      };
      if (!prev.salesperson_phone && c.salesperson_phone) {
        prev.salesperson_phone = c.salesperson_phone;
      }

      const billed = roundTo(Number(c.total_order_amount ?? 0), 2);
      const split = (c.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
      const hasSplit =
        Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0) > 0;
      const cash = roundTo(Number(c.amount_collected_by_salesperson ?? 0), 2);
      const direct = roundTo(Number(c.customer_amount_paid_direct ?? 0), 2);
      const upi = roundTo(hasSplit ? Number(split.upi ?? 0) : direct, 2);
      const bank = roundTo(hasSplit ? Number(split.bank ?? 0) : 0, 2);
      const paid = roundTo(cash + direct, 2);
      const custDue = Math.max(0, roundTo(billed - paid, 2));

      prev.orders_count += 1;
      if ((c.invoice_status ?? 'confirmed') === 'confirmed') prev.confirmed_count += 1;
      else prev.enquiry_count += 1;
      prev.total_billed = roundTo(prev.total_billed + billed, 2);
      prev.total_collected = roundTo(prev.total_collected + cash, 2);
      prev.total_upi = roundTo(prev.total_upi + upi, 2);
      prev.total_bank = roundTo(prev.total_bank + bank, 2);
      prev.total_direct_upi_bank = roundTo(prev.total_direct_upi_bank + direct, 2);
      prev.total_received = roundTo(prev.total_received + paid, 2);
      prev.total_customer_due = roundTo(prev.total_customer_due + custDue, 2);
      prev.total_handed_over = roundTo(
        prev.total_handed_over + Number(c.amount_handed_over ?? 0),
        2
      );
      prev.balance_due = roundTo(
        prev.balance_due + Number(c.balance_due_from_salesperson ?? 0),
        2
      );
      if (c.last_pushed_to_calci_at) prev.accounts_updated_count += 1;
      const ts = String(c.last_pushed_to_calci_at || c.confirmed_at || '');
      if (ts && (!prev.last_activity_at || ts > prev.last_activity_at)) {
        prev.last_activity_at = ts;
      }
      bySalespersonMap.set(key, prev);
    }

    const syncStatus = await calcySyncService.getSyncStatus(orgId).catch(() => null);

    res.json({
      data: {
        collections: collections.map((c) => ({
          ...c,
          follow_ups: followUps.filter((f) => f.collection_id === c.id),
          handovers: handovers.filter((h) => h.collection_id === c.id),
        })),
        salespersonSummary: Array.from(bySalespersonMap.values()),
        syncStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

const BatchHandoverSchema = z.object({
  salesperson_name: z.string().min(1).max(160),
  collection_ids: z.array(z.string().uuid()).min(1).optional(),
  payment_method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque']).default('cash'),
  reference_number: z.string().max(120).optional(),
  notes: z.string().max(500).optional(),
});

collectionsRouter.post(
  '/batch-handover',
  requirePermission('finance', 'create'),
  validateBody(BatchHandoverSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const body = req.body as z.infer<typeof BatchHandoverSchema>;

      let query = supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .eq('salesperson_name', body.salesperson_name)
        .gt('balance_due_from_salesperson', 0);

      if (body.collection_ids && body.collection_ids.length > 0) {
        query = query.in('id', body.collection_ids);
      }

      const { data: rows, error } = await query;
      if (error) throw new AppError(500, 'BATCH_HANDOVER_FETCH_FAILED', error.message);

      const pendingRows = (rows ?? []).filter(
        (r) =>
          (r.voucher_type ?? 'sales') === 'sales' &&
          (r.sheet_mode ?? 'billing') === 'billing' &&
          Number(r.balance_due_from_salesperson ?? 0) > 0
      );

      if (pendingRows.length === 0) {
        throw new AppError(400, 'NO_PENDING_CASH', 'No pending cash invoices found for this salesperson');
      }

      let totalSettled = 0;
      const settledIds: string[] = [];

      for (const col of pendingRows) {
        const due = roundTo(Number(col.balance_due_from_salesperson ?? 0), 2);
        if (due <= 0) continue;

        const { error: hoErr } = await supabase.from('salesperson_collection_handovers').insert({
          organization_id: orgId,
          collection_id: col.id,
          amount: due,
          payment_method: body.payment_method,
          reference_number: body.reference_number ?? null,
          notes: body.notes ?? `Daily EOD batch handover (${body.salesperson_name})`,
          received_by: req.auth!.userId,
        });
        if (hoErr) continue;

        const nextHandedOver = roundTo(Number(col.amount_handed_over ?? 0) + due, 2);
        await supabase
          .from('salesperson_collections')
          .update({
            amount_handed_over: nextHandedOver,
            status: 'settled',
            updated_at: new Date().toISOString(),
          })
          .eq('id', col.id);

        totalSettled = roundTo(totalSettled + due, 2);
        settledIds.push(col.id);
      }

      await subtractFromCalcyCashKv(body.salesperson_name, totalSettled);

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'accountant.batch_handover',
        entity_type: 'salesperson_collections',
        after_state: {
          salesperson_name: body.salesperson_name,
          count: settledIds.length,
          total_settled: totalSettled,
          payment_method: body.payment_method,
          reference_number: body.reference_number ?? null,
        },
      });

      res.status(201).json({
        data: {
          salesperson_name: body.salesperson_name,
          settledCount: settledIds.length,
          totalSettled,
          settledIds,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

function csvCell(v: unknown): string {
  const s = String(v ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

collectionsRouter.get('/export-csv', requirePermission('crm', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const fromDate = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toDate = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const voucherFilter = typeof req.query.voucher === 'string' ? req.query.voucher : 'all';

    const { data, error } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .order('confirmed_at', { ascending: false });

    if (error) throw new AppError(500, 'EXPORT_FAILED', error.message);

    const filtered = (data ?? []).filter((r) => {
      if (voucherFilter !== 'all' && (r.voucher_type ?? 'sales') !== voucherFilter) return false;
      const d = String(r.confirmed_at ?? '').slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });

    const headers = [
      'Invoice No',
      'Date',
      'Voucher Type',
      'Sheet Mode',
      'Status',
      'B2B/B2C',
      'Customer Name',
      'Phone',
      'GSTIN',
      'Salesperson',
      'Total Amount (INR)',
      'GST %',
      'GST Amount (INR)',
      'Discount (INR)',
      'Charges (INR)',
      'Cash (INR)',
      'UPI (INR)',
      'Bank (INR)',
      'Total Paid (INR)',
      'Customer Due (INR)',
      'Cash Handed Over (INR)',
      'Due From Salesperson (INR)',
      'Accounts Clearance',
      'Execution Status',
      'Vehicle No',
      'BOE No',
      'Invoice URL',
    ];

    const lines = [headers.map(csvCell).join(',')];
    for (const r of filtered) {
      const split = (r.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
      const cash = Number(split.cash ?? r.amount_collected_by_salesperson ?? 0);
      const upi = Number(split.upi ?? 0);
      const bank = Number(split.bank ?? 0);
      const totalPaid =
        Number(r.amount_collected_by_salesperson ?? 0) + Number(r.customer_amount_paid_direct ?? 0);
      const totalAmt = Number(r.total_order_amount ?? 0);
      const custDue = Math.max(0, roundTo(totalAmt - totalPaid, 2));

      lines.push(
        [
          r.external_order_id,
          String(r.confirmed_at ?? '').slice(0, 10),
          r.voucher_type ?? 'sales',
          r.sheet_mode ?? 'billing',
          r.invoice_status ?? 'confirmed',
          (r.customer_type ?? (r.customer_gstin ? 'b2b' : 'b2c')).toUpperCase(),
          r.customer_name,
          r.customer_phone,
          r.customer_gstin ?? '',
          r.salesperson_name,
          totalAmt.toFixed(2),
          Number(r.gst_percent ?? 0).toFixed(2),
          Number(r.gst_amount ?? 0).toFixed(2),
          Number(r.discount_amount ?? 0).toFixed(2),
          Number(r.charges_total ?? 0).toFixed(2),
          cash.toFixed(2),
          upi.toFixed(2),
          bank.toFixed(2),
          totalPaid.toFixed(2),
          custDue.toFixed(2),
          Number(r.amount_handed_over ?? 0).toFixed(2),
          Number(r.balance_due_from_salesperson ?? 0).toFixed(2),
          r.accounts_clearance_status ?? 'pending_verification',
          r.execution_status ?? 'queued',
          r.vehicle_no ?? '',
          r.boe_no ?? '',
          r.invoice_url ?? '',
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="hindustan-crm-reconciliation-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

collectionsRouter.post(
  '/:id/follow-ups',
  validateBody(SalespersonFollowUpCreateSchema),
  async (req, res, next) => {
    try {
      if (
        !hasPermission(req.auth!.permissions, 'crm', 'edit') &&
        !hasPermission(req.auth!.permissions, 'finance', 'create')
      ) {
        throw new AppError(403, 'FORBIDDEN', 'Missing permission to log collection follow-up');
      }
      const supabase = getSupabaseAdmin();
      const collectionId = String(req.params.id);

      const { data: col } = await supabase
        .from('salesperson_collections')
        .select('id')
        .eq('id', collectionId)
        .eq('organization_id', req.auth!.organizationId)
        .single();

      if (!col) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection record not found');

      const { data, error } = await supabase
        .from('salesperson_follow_ups')
        .insert({
          organization_id: req.auth!.organizationId,
          collection_id: collectionId,
          channel: req.body.channel,
          due_at: req.body.due_at ?? null,
          notes: req.body.notes,
          logged_by: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'FOLLOWUP_CREATE_FAILED', error?.message ?? 'Failed to log follow-up');
      }

      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

collectionsRouter.post(
  '/:id/handovers',
  requirePermission('finance', 'create'),
  validateBody(SalespersonHandoverCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const collectionId = String(req.params.id);
      const orgId = req.auth!.organizationId;

      const { data: col } = await supabase
        .from('salesperson_collections')
        .select('*')
        .eq('id', collectionId)
        .eq('organization_id', orgId)
        .single();

      if (!col) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection record not found');

      const amount = roundTo(req.body.amount, 2);
      const due = Number(col.balance_due_from_salesperson ?? 0);
      if (amount > due) {
        throw new AppError(
          400,
          'OVER_SETTLEMENT',
          `Handover amount (₹${amount}) exceeds balance due from salesperson (₹${due})`
        );
      }

      const { data: handover, error: hoErr } = await supabase
        .from('salesperson_collection_handovers')
        .insert({
          organization_id: orgId,
          collection_id: collectionId,
          amount,
          payment_method: req.body.payment_method,
          reference_number: req.body.reference_number ?? null,
          notes: req.body.notes ?? null,
          received_by: req.auth!.userId,
        })
        .select()
        .single();

      if (hoErr || !handover) {
        throw new AppError(400, 'HANDOVER_FAILED', hoErr?.message ?? 'Failed to record handover');
      }

      const nextHandedOver = roundTo(Number(col.amount_handed_over) + amount, 2);
      const nextStatus =
        nextHandedOver >= Number(col.amount_collected_by_salesperson)
          ? 'settled'
          : 'partially_settled';

      await supabase
        .from('salesperson_collections')
        .update({
          amount_handed_over: nextHandedOver,
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', collectionId);

      await subtractFromCalcyCashKv(String(col.salesperson_name), amount);

      res.status(201).json({ data: handover });
    } catch (err) {
      next(err);
    }
  }
);

collectionsRouter.patch(
  '/:id/accountant-update',
  validateBody(CollectionAccountantUpdateSchema),
  async (req, res, next) => {
    try {
      if (!hasPermission(req.auth!.permissions, 'finance', 'create')) {
        throw new AppError(403, 'FORBIDDEN', 'Only Accountant/Owner can update collection records');
      }
      const supabase = getSupabaseAdmin();
      const collectionId = String(req.params.id);
      const orgId = req.auth!.organizationId;

      const { data: before } = await supabase
        .from('salesperson_collections')
        .select('*')
        .eq('id', collectionId)
        .eq('organization_id', orgId)
        .single();

      if (!before) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found');

      const { data: updated, error } = await supabase
        .from('salesperson_collections')
        .update({
          ...(req.body.customer_due_date !== undefined
            ? { customer_due_date: req.body.customer_due_date || null }
            : {}),
          ...(req.body.auto_remind_customer !== undefined
            ? { auto_remind_customer: req.body.auto_remind_customer }
            : {}),
          ...(req.body.customer_amount_paid_direct !== undefined
            ? { customer_amount_paid_direct: roundTo(req.body.customer_amount_paid_direct, 2) }
            : {}),
          ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', collectionId)
        .select()
        .single();

      if (error || !updated) {
        throw new AppError(400, 'UPDATE_FAILED', error?.message ?? 'Failed to update collection');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'accountant.collection_updated',
        entity_type: 'salesperson_collections',
        entity_id: collectionId,
        before_state: {
          customer_due_date: before.customer_due_date,
          auto_remind_customer: before.auto_remind_customer,
          customer_amount_paid_direct: before.customer_amount_paid_direct,
        },
        after_state: {
          customer_due_date: updated.customer_due_date,
          auto_remind_customer: updated.auto_remind_customer,
          customer_amount_paid_direct: updated.customer_amount_paid_direct,
        },
      });

      // Push updated payment back to Calcy & recalculate customer balance
      const [pushResult] = await Promise.all([
        calcySyncService.pushPaymentToCalcy(updated),
        calcySyncService.recalculateCustomerBalances(orgId),
      ]);

      res.json({ data: updated, calcyPush: pushResult });
    } catch (err) {
      next(err);
    }
  }
);

collectionsRouter.post('/:id/send-reminder', async (req, res, next) => {
  try {
    if (!hasPermission(req.auth!.permissions, 'finance', 'create')) {
      throw new AppError(403, 'FORBIDDEN', 'Only Accountant/Owner can send reminders');
    }
    const supabase = getSupabaseAdmin();
    const collectionId = String(req.params.id);
    const orgId = req.auth!.organizationId;

    const { data: col } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('id', collectionId)
      .eq('organization_id', orgId)
      .single();

    if (!col) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found');

    const remaining = Math.max(
      0,
      roundTo(
        Number(col.total_order_amount) -
          Number(col.amount_collected_by_salesperson) -
          Number(col.customer_amount_paid_direct ?? 0),
        2
      )
    );

    let sent = false;
    let sendError: string | undefined;

    if (isWhatsAppConfigured() && col.customer_phone) {
      const invoiceLink = col.invoice_url ? `\nView Invoice: ${col.invoice_url}` : '';
      const msg = `Hello ${col.customer_name}, reminder from Hindustan Saw Mill regarding invoice ${col.external_order_id}. Remaining balance due: ₹${remaining.toLocaleString('en-IN')}${col.customer_due_date ? ` (Due Date: ${col.customer_due_date})` : ''}.${invoiceLink}\nPlease arrange settlement at your earliest convenience. Thank you.`;
      const results = await whatsappService.sendCustomOrMarketing(orgId, req.auth!.userId, {
        recipients: [{ name: col.customer_name, phone: col.customer_phone }],
        mode: 'freeform_text',
        message_type: 'overdue_reminder',
        language_code: 'en',
        variables: [],
        custom_text: msg,
      });
      sent = results[0]?.status === 'sent';
      sendError = results[0]?.error;
    }

    await supabase
      .from('salesperson_collections')
      .update({ last_customer_reminder_at: new Date().toISOString() })
      .eq('id', collectionId);

    await supabase.from('salesperson_follow_ups').insert({
      organization_id: orgId,
      collection_id: collectionId,
      channel: 'whatsapp',
      notes: sent
        ? `WhatsApp overdue reminder sent to ${col.customer_name} (Remaining: ₹${remaining})`
        : `Customer overdue reminder logged for ${col.customer_name} (Remaining: ₹${remaining})${sendError ? ` — Send error: ${sendError}` : ''}`,
      logged_by: req.auth!.userId,
    });

    await supabase.from('audit_logs').insert({
      organization_id: orgId,
      actor_id: req.auth!.userId,
      action: sent ? 'accountant.customer_reminder_sent' : 'accountant.customer_reminder_logged',
      entity_type: 'salesperson_collections',
      entity_id: collectionId,
      after_state: { customer_name: col.customer_name, remaining_inr: remaining, sent },
    });

    res.json({ data: { reminded: true, remaining, sent, error: sendError } });
  } catch (err) {
    next(err);
  }
});

collectionsRouter.post('/sync-calci', async (req, res, next) => {
  try {
    if (!hasPermission(req.auth!.permissions, 'crm', 'view')) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to sync Calci sheets');
    }

    const full = req.query.full === 'true' || Boolean(req.body?.full);
    const result = await calcySyncService.pullFromCalcy(req.auth!.organizationId, { full });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

const AccountsDecisionSchema = z.object({
  accounts_clearance_status: z.enum(['pending_verification', 'cleared', 'on_hold']),
  payment_mode: z.enum(['cash', 'upi', 'credit', 'split']).optional(),
  upi_reference: z.string().max(120).optional().nullable(),
  accounts_decision_notes: z.string().max(1000).optional().nullable(),
  customer_amount_paid_direct: z.number().min(0).optional(),
});

collectionsRouter.patch(
  '/:id/accounts-decision',
  validateBody(AccountsDecisionSchema),
  async (req, res, next) => {
    try {
      if (!hasPermission(req.auth!.permissions, 'finance', 'create')) {
        throw new AppError(403, 'FORBIDDEN', 'Only Accountant or Owner can make accounts clearance decisions');
      }

      const supabase = getSupabaseAdmin();
      const collectionId = String(req.params.id);
      const orgId = req.auth!.organizationId;
      const body = req.body as z.infer<typeof AccountsDecisionSchema>;

      const updatePayload: Record<string, unknown> = {
        accounts_clearance_status: body.accounts_clearance_status,
        accounts_decision_notes: body.accounts_decision_notes ?? null,
        updated_at: new Date().toISOString(),
      };

      if (body.payment_mode) updatePayload.payment_mode = body.payment_mode;
      if (body.upi_reference !== undefined) updatePayload.upi_reference = body.upi_reference || null;
      if (body.customer_amount_paid_direct !== undefined) {
        updatePayload.customer_amount_paid_direct = body.customer_amount_paid_direct;
      }
      if (body.accounts_clearance_status === 'cleared') {
        updatePayload.accounts_cleared_by = req.auth!.userId;
        updatePayload.accounts_cleared_at = new Date().toISOString();
      }

      const { data, error } = await supabase
        .from('salesperson_collections')
        .update(updatePayload)
        .eq('id', collectionId)
        .eq('organization_id', orgId)
        .select('*')
        .single();

      if (error || !data) {
        throw new AppError(404, 'COLLECTION_NOT_FOUND', error?.message ?? 'Invoice not found');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: `accountant.clearance_${body.accounts_clearance_status}`,
        entity_type: 'salesperson_collections',
        entity_id: collectionId,
        after_state: updatePayload,
      });

      const [pushResult] = await Promise.all([
        calcySyncService.pushPaymentToCalcy(data),
        calcySyncService.recalculateCustomerBalances(orgId),
      ]);

      res.json({ data, calcyPush: pushResult });
    } catch (err) {
      next(err);
    }
  }
);
