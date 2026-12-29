import { Router } from 'express';
import { z } from 'zod';
import { normalizePhoneKey, roundTo } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';

export const customer360Router = Router();

customer360Router.use(authenticateRequest);

function phoneKey(raw: string | null | undefined): string {
  return normalizePhoneKey(raw);
}

customer360Router.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const [custRes, colRes, leadRes] = await Promise.all([
      supabase
        .from('customers')
        .select('id, name, company_name, phone, credit_limit, credit_terms_days')
        .eq('organization_id', orgId)
        .eq('is_archived', false),
      supabase
        .from('salesperson_collections')
        .select(
          'id, customer_name, customer_phone, customer_company, total_order_amount, amount_collected_by_salesperson, customer_amount_paid_direct, confirmed_at'
        )
        .eq('organization_id', orgId),
      supabase
        .from('leads')
        .select('id, contact_name, contact_phone, stage, estimated_value, created_at')
        .eq('organization_id', orgId),
    ]);

    if (custRes.error) throw new AppError(500, 'CUSTOMERS_FETCH_FAILED', custRes.error.message);

    interface UnifiedCustomerSummary {
      phoneKey: string;
      name: string;
      phone: string;
      company_name: string | null;
      credit_limit: number;
      total_billed: number;
      total_paid: number;
      outstanding: number;
      invoices_count: number;
      open_leads_count: number;
      last_activity_at: string | null;
    }

    const map = new Map<string, UnifiedCustomerSummary>();

    const getOrCreate = (
      rawPhone: string,
      name: string,
      company: string | null
    ): UnifiedCustomerSummary => {
      const key = phoneKey(rawPhone) || name.toLowerCase();
      let entry = map.get(key);
      if (!entry) {
        entry = {
          phoneKey: key,
          name,
          phone: rawPhone,
          company_name: company,
          credit_limit: 0,
          total_billed: 0,
          total_paid: 0,
          outstanding: 0,
          invoices_count: 0,
          open_leads_count: 0,
          last_activity_at: null,
        };
        map.set(key, entry);
      }
      return entry;
    };

    for (const c of custRes.data ?? []) {
      const entry = getOrCreate(c.phone ?? c.name, c.name, c.company_name);
      entry.credit_limit = Number(c.credit_limit ?? 0);
    }

    for (const col of colRes.data ?? []) {
      const entry = getOrCreate(
        col.customer_phone ?? col.customer_name,
        col.customer_name,
        col.customer_company
      );
      const total = Number(col.total_order_amount ?? 0);
      const paid =
        Number(col.amount_collected_by_salesperson ?? 0) +
        Number(col.customer_amount_paid_direct ?? 0);
      entry.total_billed = roundTo(entry.total_billed + total, 2);
      entry.total_paid = roundTo(entry.total_paid + paid, 2);
      entry.outstanding = Math.max(0, roundTo(entry.total_billed - entry.total_paid, 2));
      entry.invoices_count += 1;
      if (!entry.last_activity_at || (col.confirmed_at && col.confirmed_at > entry.last_activity_at)) {
        entry.last_activity_at = col.confirmed_at;
      }
    }

    for (const l of leadRes.data ?? []) {
      const entry = getOrCreate(l.contact_phone ?? l.contact_name, l.contact_name, null);
      if (!['completed', 'lost'].includes(String(l.stage ?? '').toLowerCase())) {
        entry.open_leads_count += 1;
      }
      if (!entry.last_activity_at || (l.created_at && l.created_at > entry.last_activity_at)) {
        entry.last_activity_at = l.created_at;
      }
    }

    let list = Array.from(map.values()).sort((a, b) =>
      (b.last_activity_at ?? '').localeCompare(a.last_activity_at ?? '')
    );

    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.company_name ?? '').toLowerCase().includes(q)
      );
    }

    res.json({ data: list });
  } catch (err) {
    next(err);
  }
});

customer360Router.get('/:phone', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const rawKey = decodeURIComponent(String(req.params.phone));
    const targetKey = phoneKey(rawKey);

    const [custRes, colRes, leadRes, waRes] = await Promise.all([
      supabase
        .from('customers')
        .select('*')
        .eq('organization_id', orgId)
        .eq('is_archived', false),
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId),
      supabase
        .from('leads')
        .select('*')
        .eq('organization_id', orgId),
      supabase
        .from('whatsapp_message_logs')
        .select('*')
        .eq('organization_id', orgId)
        .order('sent_at', { ascending: false })
        .limit(200),
    ]);

    const customer = (custRes.data ?? []).find((c) => phoneKey(c.phone) === targetKey) ?? null;
    const collections = (colRes.data ?? []).filter(
      (c) => phoneKey(c.customer_phone) === targetKey
    );
    const leads = (leadRes.data ?? []).filter((l) => phoneKey(l.contact_phone) === targetKey);
    const waLogs = (waRes.data ?? []).filter((w) => phoneKey(w.recipient_phone) === targetKey);

    const colIds = collections.map((c) => c.id);
    const leadIds = leads.map((l) => l.id);

    const [fuRes, hoRes, laRes] = await Promise.all([
      colIds.length > 0
        ? supabase
            .from('salesperson_follow_ups')
            .select('*')
            .in('collection_id', colIds)
        : Promise.resolve({ data: [] }),
      colIds.length > 0
        ? supabase
            .from('salesperson_collection_handovers')
            .select('*')
            .in('collection_id', colIds)
        : Promise.resolve({ data: [] }),
      leadIds.length > 0
        ? supabase.from('lead_activities').select('*').in('lead_id', leadIds)
        : Promise.resolve({ data: [] }),
    ]);

    interface TimelineEvent {
      id: string;
      type: 'invoice' | 'payment' | 'followup' | 'whatsapp' | 'lead';
      title: string;
      detail: string;
      timestamp: string;
      badge?: string;
      invoiceUrl?: string | null;
      collectionId?: string;
      paymentSplit?: { cash?: number; upi?: number; bank?: number } | null;
    }

    const timeline: TimelineEvent[] = [];

    for (const c of collections) {
      const split = (c.payment_split ?? null) as { cash?: number; upi?: number; bank?: number } | null;
      const splitParts = split
        ? [
            Number(split.cash) > 0 ? `Cash ₹${Number(split.cash).toLocaleString('en-IN')}` : '',
            Number(split.upi) > 0 ? `UPI ₹${Number(split.upi).toLocaleString('en-IN')}` : '',
            Number(split.bank) > 0 ? `Bank ₹${Number(split.bank).toLocaleString('en-IN')}` : '',
          ]
            .filter(Boolean)
            .join(' • ')
        : '';
      timeline.push({
        id: `inv-${c.id}`,
        type: 'invoice',
        title: `${(c.voucher_type ?? 'sales') === 'purchase' ? 'Purchase' : 'Invoice'} ${c.external_order_id} (${String(c.payment_method ?? c.payment_mode ?? 'cash').toUpperCase()})`,
        detail: `${c.order_summary || 'Timber Order'} • Total ₹${Number(c.total_order_amount).toLocaleString('en-IN')}${splitParts ? ` • ${splitParts}` : ''}${c.alterations ? ` • Alterations: ${c.alterations}` : ''}`,
        timestamp: c.confirmed_at || c.created_at,
        badge: c.invoice_status ?? c.accounts_clearance_status ?? 'confirmed',
        invoiceUrl: c.invoice_url ?? null,
        collectionId: c.id,
        paymentSplit: split,
      });
    }

    for (const fu of fuRes.data ?? []) {
      timeline.push({
        id: `fu-${fu.id}`,
        type: 'followup',
        title: `Follow-up (${fu.channel})`,
        detail: fu.notes || 'Follow-up logged',
        timestamp: fu.created_at,
      });
    }

    for (const ho of hoRes.data ?? []) {
      timeline.push({
        id: `ho-${ho.id}`,
        type: 'payment',
        title: `Salesperson Handover ₹${Number(ho.amount).toLocaleString('en-IN')}`,
        detail: `Method: ${ho.payment_method}${ho.reference_number ? ` • Ref: ${ho.reference_number}` : ''}`,
        timestamp: ho.received_at || ho.created_at,
      });
    }

    for (const w of waLogs) {
      timeline.push({
        id: `wa-${w.id}`,
        type: 'whatsapp',
        title: `WhatsApp (${w.message_type})`,
        detail: w.rendered_body,
        timestamp: w.sent_at,
        badge: w.status,
      });
    }

    for (const l of leads) {
      timeline.push({
        id: `lead-${l.id}`,
        type: 'lead',
        title: `Enquiry: ${l.title}`,
        detail: `Stage: ${l.stage} • Est. ₹${Number(l.estimated_value ?? 0).toLocaleString('en-IN')} • Source: ${l.source ?? 'Direct'}`,
        timestamp: l.created_at,
      });
    }

    for (const la of laRes.data ?? []) {
      timeline.push({
        id: `la-${la.id}`,
        type: 'followup',
        title: `Lead Activity (${la.activity_type})`,
        detail: la.summary,
        timestamp: la.created_at,
      });
    }

    timeline.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const salesCollections = collections.filter(
      (c) => (c.voucher_type ?? 'sales') === 'sales' && (c.sheet_mode ?? 'billing') === 'billing'
    );
    const totalBilled = roundTo(
      salesCollections.reduce((acc, c) => acc + Number(c.total_order_amount ?? 0), 0),
      2
    );
    const totalPaid = roundTo(
      salesCollections.reduce(
        (acc, c) =>
          acc +
          Number(c.amount_collected_by_salesperson ?? 0) +
          Number(c.customer_amount_paid_direct ?? 0),
        0
      ),
      2
    );
    const paymentBreakdown = salesCollections.reduce(
      (acc, c) => {
        const s = (c.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
        const hasSplit = Number(s.cash ?? 0) + Number(s.upi ?? 0) + Number(s.bank ?? 0) > 0;
        if (hasSplit) {
          acc.cash = roundTo(acc.cash + Number(s.cash ?? 0), 2);
          acc.upi = roundTo(acc.upi + Number(s.upi ?? 0), 2);
          acc.bank = roundTo(acc.bank + Number(s.bank ?? 0), 2);
        } else {
          acc.cash = roundTo(acc.cash + Number(c.amount_collected_by_salesperson ?? 0), 2);
          acc.upi = roundTo(acc.upi + Number(c.customer_amount_paid_direct ?? 0), 2);
        }
        return acc;
      },
      { cash: 0, upi: 0, bank: 0 }
    );

    res.json({
      data: {
        profile: {
          name: customer?.name || collections[0]?.customer_name || leads[0]?.contact_name || rawKey,
          phone: customer?.phone || collections[0]?.customer_phone || leads[0]?.contact_phone || rawKey,
          company_name: customer?.company_name || collections[0]?.customer_company || null,
          gstin: collections.find((c) => c.customer_gstin)?.customer_gstin || null,
          customer_type: collections.some((c) => c.customer_type === 'b2b' || c.customer_gstin) ? 'b2b' : 'b2c',
          credit_limit: Number(customer?.credit_limit ?? 0),
          credit_terms_days: Number(customer?.credit_terms_days ?? 30),
          total_billed: totalBilled,
          total_paid: totalPaid,
          outstanding: Math.max(0, roundTo(totalBilled - totalPaid, 2)),
          payment_breakdown: paymentBreakdown,
          invoices_count: collections.length,
          open_leads_count: leads.filter((l) => !['completed', 'lost'].includes(String(l.stage ?? '').toLowerCase())).length,
        },
        timeline,
      },
    });
  } catch (err) {
    next(err);
  }
});

const NoteSchema = z.object({
  channel: z.enum(['call', 'whatsapp', 'meeting', 'note']).default('call'),
  notes: z.string().min(1).max(2000),
});

customer360Router.post('/:phone/notes', validateBody(NoteSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const targetKey = phoneKey(decodeURIComponent(String(req.params.phone)));
    const body = req.body as z.infer<typeof NoteSchema>;

    const [colRes, leadRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('id, customer_phone')
        .eq('organization_id', orgId),
      supabase
        .from('leads')
        .select('id, contact_phone')
        .eq('organization_id', orgId),
    ]);

    const matchCol = (colRes.data ?? []).find((c) => phoneKey(c.customer_phone) === targetKey);
    const matchLead = (leadRes.data ?? []).find((l) => phoneKey(l.contact_phone) === targetKey);

    if (matchCol) {
      await supabase.from('salesperson_follow_ups').insert({
        organization_id: orgId,
        collection_id: matchCol.id,
        channel: body.channel === 'note' ? 'call' : body.channel,
        notes: body.notes,
        logged_by: req.auth!.userId,
      });
    } else if (matchLead) {
      await supabase.from('lead_activities').insert({
        lead_id: matchLead.id,
        activity_type: body.channel,
        summary: body.notes,
        created_by: req.auth!.userId,
      });
      await supabase
        .from('leads')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', matchLead.id);
    } else {
      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: `customer360.${body.channel}`,
        entity_type: 'customers',
        after_state: { phone: targetKey, notes: body.notes },
      });
    }

    res.status(201).json({ data: { logged: true } });
  } catch (err) {
    next(err);
  }
});
