import crypto from 'node:crypto';
import { normalizePhoneKey, roundTo } from '@hindustan-erp/shared';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { resolveDefaultOrgId } from '../../config/org.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';
import { whatsappService } from '../whatsapp/whatsapp.service.js';

export const hindustanBridgeRouter = Router();

const FIVE_MINUTES_MS = 5 * 60 * 1000;

function verifyHindustanProxy(req: Request, _res: Response, next: NextFunction): void {
  const expectedKey = process.env.CRM_API_KEY?.trim();
  const sharedSecret = process.env.CRM_SHARED_SECRET?.trim();

  if (!expectedKey || !sharedSecret) {
    next(
      new AppError(
        503,
        'BRIDGE_NOT_CONFIGURED',
        'CRM_API_KEY and CRM_SHARED_SECRET must be configured on the server'
      )
    );
    return;
  }

  const apiKey = req.headers['x-api-key'];
  const timestamp = req.headers['x-timestamp'];
  const signature = req.headers['x-signature'];

  if (apiKey !== expectedKey) {
    next(new AppError(401, 'INVALID_API_KEY', 'Invalid X-API-Key'));
    return;
  }

  if (typeof timestamp !== 'string' || typeof signature !== 'string') {
    next(new AppError(401, 'MISSING_SIGNATURE', 'Missing X-Timestamp or X-Signature'));
    return;
  }

  const tsNum = Number(timestamp);
  const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsMs) > FIVE_MINUTES_MS) {
    next(new AppError(401, 'EXPIRED_TIMESTAMP', 'Request timestamp expired'));
    return;
  }

  const rawBody =
    req.method === 'GET'
      ? ''
      : ((req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {}));

  const expectedSig = crypto
    .createHmac('sha256', sharedSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  const a = Buffer.from(expectedSig, 'utf8');
  const b = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    next(new AppError(401, 'INVALID_SIGNATURE', 'Invalid HMAC signature'));
    return;
  }

  next();
}

// Apply verifyHindustanProxy per route so unknown /api/v1/* paths still fall through to 404

// 1. Public settings expected by Hindustan calculator
hindustanBridgeRouter.get('/settings/public', verifyHindustanProxy, (_req, res) => {
  res.json({
    min_advance_percent: Number(process.env.CALCY_MIN_ADVANCE_PERCENT ?? 20),
    discount_cap_percent: Number(process.env.CALCY_DISCOUNT_CAP_PERCENT ?? 10),
    cash_lock_hours: Number(process.env.CALCY_CASH_LOCK_HOURS ?? 48),
  });
});

// 2. Salesperson cash-held status (filtered to the requested salesperson)
hindustanBridgeRouter.get('/salespersons/:id/status', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = await resolveDefaultOrgId();
    const spKey = decodeURIComponent(String(req.params.id ?? '')).trim();
    const spPhoneKey = normalizePhoneKey(spKey);

    const { data, error } = await supabase
      .from('salesperson_collections')
      .select('salesperson_name, salesperson_phone, balance_due_from_salesperson, confirmed_at')
      .eq('organization_id', orgId)
      .gt('balance_due_from_salesperson', 0);

    if (error) throw new AppError(500, 'SALESPERSON_STATUS_FAILED', error.message);

    const rows = (data ?? []).filter((r) => {
      if (!spKey) return false;
      const nameMatch = String(r.salesperson_name ?? '').trim().toLowerCase() === spKey.toLowerCase();
      const phoneMatch =
        spPhoneKey.length >= 10 && normalizePhoneKey(r.salesperson_phone) === spPhoneKey;
      return nameMatch || phoneMatch;
    });

    const cashHeld = roundTo(
      rows.reduce((acc, r) => acc + Number(r.balance_due_from_salesperson ?? 0), 0),
      2
    );
    const oldestMs = rows.reduce((min, r) => {
      const t = new Date(r.confirmed_at).getTime();
      return t < min ? t : min;
    }, Date.now());
    const oldestHours = rows.length > 0 ? Math.round((Date.now() - oldestMs) / 3_600_000) : 0;
    const lockHours = Number(process.env.CALCY_CASH_LOCK_HOURS ?? 48);

    res.json({
      salesperson_id: spKey,
      locked: cashHeld > 0 && oldestHours >= lockHours,
      reason:
        cashHeld > 0 && oldestHours >= lockHours
          ? `₹${cashHeld.toLocaleString('en-IN')} cash held for ${oldestHours}h`
          : null,
      cash_held: cashHeld,
      oldest_cash_age_hours: oldestHours,
    });
  } catch (err) {
    next(err);
  }
});

// 3. Customer credit status (Regular vs New Customer + Credit Limit + Overdue check)
hindustanBridgeRouter.get('/customers/:id/credit', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = await resolveDefaultOrgId();
    const custKey = decodeURIComponent(String(req.params.id)).trim();
    const custPhoneKey = normalizePhoneKey(custKey);

    const [custListRes, reqListRes, colListRes] = await Promise.all([
      supabase
        .from('customers')
        .select('id, name, phone, customer_code, credit_limit, outstanding_balance')
        .eq('organization_id', orgId)
        .eq('is_archived', false),
      supabase
        .from('customer_credit_requests')
        .select('customer_phone, status, approved_credit_limit, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false }),
      supabase
        .from('salesperson_collections')
        .select(
          'customer_phone, total_order_amount, amount_collected_by_salesperson, customer_amount_paid_direct, customer_due_date, invoice_status'
        )
        .eq('organization_id', orgId),
    ]);

    const cust = (custListRes.data ?? []).find(
      (c) =>
        normalizePhoneKey(c.phone) === custPhoneKey ||
        String(c.customer_code ?? '').toLowerCase() === custKey.toLowerCase()
    );

    const latestReq = (reqListRes.data ?? []).find(
      (r) => normalizePhoneKey(r.customer_phone) === custPhoneKey
    );

    if (!cust) {
      res.json({
        exists: false,
        is_regular: false,
        limit: 0,
        used: 0,
        available: 0,
        overdue_days: 0,
        blocked: true,
        pending_request_status: latestReq?.status ?? null,
      });
      return;
    }

    const nowMs = Date.now();
    let maxOverdueDays = 0;
    for (const col of colListRes.data ?? []) {
      if (normalizePhoneKey(col.customer_phone) !== custPhoneKey) continue;
      if ((col.invoice_status ?? 'confirmed') !== 'confirmed') continue;
      if (!col.customer_due_date) continue;
      const remaining =
        Number(col.total_order_amount ?? 0) -
        Number(col.amount_collected_by_salesperson ?? 0) -
        Number(col.customer_amount_paid_direct ?? 0);
      if (remaining <= 0) continue;
      const dueMs = new Date(col.customer_due_date).getTime();
      if (Number.isFinite(dueMs) && nowMs > dueMs) {
        const days = Math.floor((nowMs - dueMs) / 86_400_000);
        if (days > maxOverdueDays) maxOverdueDays = days;
      }
    }

    const limit = Number(cust.credit_limit ?? 0);
    const used = Number(cust.outstanding_balance ?? 0);
    const available = Math.max(0, roundTo(limit - used, 2));

    res.json({
      exists: true,
      is_regular: true,
      customer_name: cust.name,
      limit,
      used,
      available,
      overdue_days: maxOverdueDays,
      blocked: limit <= 0 || used >= limit || maxOverdueDays > 0,
      pending_request_status: latestReq?.status ?? null,
    });
  } catch (err) {
    next(err);
  }
});

// 3b. Request Owner approval for credit (New Customer or Over Credit Limit)
hindustanBridgeRouter.post('/credit-requests', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = await resolveDefaultOrgId();
    const body = req.body ?? {};
    const customerPhone = String(body.customer_phone || '').trim();
    const customerName = String(body.customer_name || 'Customer').trim();
    const requestedAmount = roundTo(Number(body.requested_amount ?? 0), 2);

    if (!customerPhone || requestedAmount <= 0) {
      throw new AppError(400, 'INVALID_CREDIT_REQUEST', 'customer_phone and positive requested_amount are required');
    }

    const reqPhoneKey = normalizePhoneKey(customerPhone);
    const { data: pendingList } = await supabase
      .from('customer_credit_requests')
      .select('*')
      .eq('organization_id', orgId)
      .eq('status', 'pending_owner_approval');

    const existingPending = (pendingList ?? []).find(
      (r) => normalizePhoneKey(r.customer_phone) === reqPhoneKey
    );

    if (existingPending) {
      res.status(200).json({ data: existingPending, alreadyPending: true });
      return;
    }

    const { data: created, error } = await supabase
      .from('customer_credit_requests')
      .insert({
        organization_id: orgId,
        external_sheet_id: body.external_sheet_id ?? null,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_address: body.customer_address ?? null,
        requested_amount: requestedAmount,
        requested_by_salesperson: String(body.requested_by_salesperson || 'Salesperson'),
        request_type: body.request_type === 'over_credit_limit' ? 'over_credit_limit' : 'new_customer',
        status: 'pending_owner_approval',
      })
      .select()
      .single();

    if (error || !created) {
      throw new AppError(400, 'CREDIT_REQUEST_FAILED', error?.message ?? 'Failed to create credit request');
    }

    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

// 4. Receive confirmed invoice/sheet from Hindustan (POST /api/v1/invoices)
hindustanBridgeRouter.post('/invoices', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const body = req.body ?? {};
    const externalOrderId = String(body.invoice_number || body.external_invoice_id || '');
    if (!externalOrderId) {
      throw new AppError(400, 'MISSING_INVOICE_ID', 'external_invoice_id or invoice_number required');
    }

    const totalInr = roundTo(Number(body.total ?? 0) / 100, 2);
    const discountInr = roundTo(Number(body.discount_amount ?? 0) / 100, 2);
    const beforeDiscountInr = roundTo(totalInr + discountInr, 2);
    const customerName = String(body.customer?.name || 'Walk-in Customer');
    const customerPhone = String(body.customer?.phone || 'N/A');
    const customerGstin = body.customer?.gstin
      ? String(body.customer.gstin).trim().toUpperCase()
      : null;
    const salespersonName = String(body.salesperson?.name || 'Salesperson');
    const itemsSummary = Array.isArray(body.items)
      ? body.items
          .map((i: { name?: string; qty?: number; unit?: string }) => {
            const qtyNum = Number(i.qty ?? 1);
            const qtyFormatted = Number.isInteger(qtyNum)
              ? String(qtyNum)
              : qtyNum.toFixed(2);
            return `${i.name ?? 'Timber'} (${qtyFormatted} ${i.unit ?? ''})`.trim();
          })
          .join(', ')
      : null;
    const discountNote =
      discountInr > 0
        ? ` | Original: ₹${beforeDiscountInr.toLocaleString('en-IN')} | Discount: -₹${discountInr.toLocaleString('en-IN')} | Final: ₹${totalInr.toLocaleString('en-IN')}`
        : '';

    const rawPayMode = String(body.payment_mode || '').toLowerCase();
    const paymentMode = ['cash', 'upi', 'credit', 'split'].includes(rawPayMode) ? rawPayMode : 'cash';
    const upiReference = body.upi_reference ? String(body.upi_reference).trim() : null;
    const customerRequiredDate = body.customer_required_date
      ? String(body.customer_required_date).slice(0, 10)
      : null;
    const alterations = body.alterations ? String(body.alterations).trim() : null;
    const requiresAlteration = Boolean(body.requires_alteration || alterations);

    const rawItems = Array.isArray(body.items) ? [...body.items] : [];
    if (body.proforma_meta && rawItems.length > 0) {
      rawItems[0] = { ...rawItems[0], _proforma: body.proforma_meta };
    } else if (body.proforma_meta) {
      rawItems.push({ name: 'Timber Order', qty: 1, unit: 'lot', amount: body.total ?? 0, _proforma: body.proforma_meta });
    }

    const invoiceStatus =
      body.status === 'DRAFT' || body.status === 'CANCELLED' ? 'unconfirmed' : 'confirmed';

    const orgId = await resolveDefaultOrgId();
    const { data: existing } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .eq('external_order_id', externalOrderId)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('salesperson_collections')
        .update({
          customer_name: customerName,
          customer_phone: customerPhone,
          ...(customerGstin !== null ? { customer_gstin: customerGstin || null } : {}),
          customer_address: body.customer?.address || existing.customer_address,
          salesperson_name: salespersonName,
          order_summary: itemsSummary || existing.order_summary,
          invoice_items_json: rawItems.length > 0 ? rawItems : existing.invoice_items_json,
          total_order_amount: totalInr,
          invoice_status: invoiceStatus,
          ...(body.payment_mode ? { payment_mode: paymentMode } : {}),
          ...(upiReference ? { upi_reference: upiReference } : {}),
          ...(customerRequiredDate ? { customer_required_date: customerRequiredDate } : {}),
          ...(alterations !== null ? { alterations, requires_alteration: requiresAlteration } : {}),
          notes: `${body.notes || `Synced from Hindustan (${body.external_invoice_id ?? externalOrderId})`}${discountNote}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);

      res.status(200).json({
        invoice: {
          id: existing.id,
          external_invoice_id: body.external_invoice_id ?? externalOrderId,
          invoice_number: externalOrderId,
          status: body.status === 'DRAFT' ? 'DRAFT' : 'CONFIRMED',
        },
      });
      return;
    }

    const { data: created, error } = await supabase
      .from('salesperson_collections')
      .insert({
        organization_id: orgId,
        external_source: 'hindustan',
        external_order_id: externalOrderId,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_gstin: customerGstin,
        customer_company: body.customer?.address || null,
        customer_address: body.customer?.address || null,
        invoice_items_json: rawItems,
        salesperson_name: salespersonName,
        order_summary: itemsSummary,
        total_order_amount: totalInr,
        amount_collected_by_salesperson: 0,
        amount_handed_over: 0,
        collection_mode: paymentMode === 'upi' ? 'upi' : 'cash',
        payment_mode: paymentMode,
        upi_reference: upiReference,
        customer_required_date: customerRequiredDate,
        alterations,
        requires_alteration: requiresAlteration,
        accounts_clearance_status: 'pending_verification',
        invoice_status: invoiceStatus,
        status: 'pending_handover',
        notes: `${body.notes || `Synced from Hindustan (${body.external_invoice_id ?? externalOrderId})`}${discountNote}`,
      })
      .select()
      .single();

    if (error || !created) {
      throw new AppError(400, 'INVOICE_SYNC_FAILED', error?.message ?? 'Failed to sync invoice');
    }

    res.status(201).json({
      invoice: {
        id: created.id,
        external_invoice_id: body.external_invoice_id ?? externalOrderId,
        invoice_number: externalOrderId,
        status: body.status === 'DRAFT' ? 'DRAFT' : 'CONFIRMED',
      },
    });
  } catch (err) {
    next(err);
  }
});

// 5. Update invoice/sheet (PATCH /api/v1/invoices/:externalId)
hindustanBridgeRouter.patch('/invoices/:externalId', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const extId = String(req.params.externalId);
    const totalInr = req.body?.total !== undefined ? roundTo(Number(req.body.total) / 100, 2) : undefined;
    const orgId = await resolveDefaultOrgId();

    const { data: existing } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .or(`external_order_id.eq.${extId},notes.ilike.%${extId}%`)
      .maybeSingle();

    if (!existing) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found in CRM');
    }

    const isUnconfirmed = req.body?.status === 'CANCELLED' || req.body?.status === 'DRAFT';

    const { data: updated, error } = await supabase
      .from('salesperson_collections')
      .update({
        ...(req.body?.customer?.gstin !== undefined
          ? { customer_gstin: String(req.body.customer.gstin).trim().toUpperCase() || null }
          : {}),
        ...(totalInr !== undefined ? { total_order_amount: totalInr } : {}),
        ...(req.body?.customer_required_date
          ? { customer_required_date: String(req.body.customer_required_date).slice(0, 10) }
          : {}),
        ...(req.body?.alterations !== undefined
          ? {
              alterations: String(req.body.alterations).trim() || null,
              requires_alteration: Boolean(String(req.body.alterations).trim()),
            }
          : {}),
        ...(req.body?.payment_mode &&
        ['cash', 'upi', 'credit', 'split'].includes(String(req.body.payment_mode).toLowerCase())
          ? { payment_mode: String(req.body.payment_mode).toLowerCase() }
          : {}),
        ...(req.body?.upi_reference
          ? { upi_reference: String(req.body.upi_reference).trim() }
          : {}),
        ...(isUnconfirmed
          ? {
              invoice_status: 'unconfirmed',
              amount_collected_by_salesperson: 0,
              status: 'settled',
              notes: req.body?.reason || 'Unconfirmed by salesperson in Hindustan',
            }
          : {
              ...(req.body?.status === 'CONFIRMED' ? { invoice_status: 'confirmed' } : {}),
              ...(req.body?.notes ? { notes: req.body.notes } : {}),
            }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select()
      .single();

    if (error || !updated) {
      throw new AppError(400, 'INVOICE_UPDATE_FAILED', error?.message ?? 'Update failed');
    }

    res.json({
      invoice: {
        id: updated.id,
        external_invoice_id: extId,
        invoice_number: updated.external_order_id,
        status: isUnconfirmed ? req.body.status : 'CONFIRMED',
      },
    });
  } catch (err) {
    next(err);
  }
});

// 6. Payment declaration from Hindustan (POST /api/v1/invoices/:externalId/payment-declaration)
hindustanBridgeRouter.post('/invoices/:externalId/payment-declaration', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const extId = String(req.params.externalId);
    const amountInr = roundTo(Number(req.body?.amount ?? 0) / 100, 2);
    const mode = String(req.body?.mode || 'CASH').toLowerCase();
    const orgId = await resolveDefaultOrgId();

    const { data: existing } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .or(`external_order_id.eq.${extId},notes.ilike.%${extId}%`)
      .maybeSingle();

    if (!existing) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found in CRM');
    }

    const nextStatus =
      amountInr <= Number(existing.amount_handed_over) ? 'settled' : 'pending_handover';

    const { data: updated, error } = await supabase
      .from('salesperson_collections')
      .update({
        amount_collected_by_salesperson: amountInr,
        collection_mode: ['cash', 'upi', 'bank_transfer', 'cheque'].includes(mode) ? mode : 'cash',
        payment_mode: ['cash', 'upi', 'credit', 'split'].includes(mode) ? mode : existing.payment_mode,
        ...(mode === 'upi' && req.body?.reference
          ? { upi_reference: String(req.body.reference).trim() }
          : {}),
        status: nextStatus,
        notes: req.body?.reference
          ? `${existing.notes ?? ''} | Ref: ${req.body.reference}`.trim()
          : existing.notes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select()
      .single();

    if (error || !updated) {
      throw new AppError(400, 'PAYMENT_DECL_FAILED', error?.message ?? 'Payment declaration failed');
    }

    res.json({
      invoice: {
        id: updated.id,
        external_invoice_id: extId,
        invoice_number: updated.external_order_id,
        status: 'CONFIRMED',
      },
    });
  } catch (err) {
    next(err);
  }
});

// 7. Get invoice status (GET /api/v1/invoices/:externalId)
hindustanBridgeRouter.get('/invoices/:externalId', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = await resolveDefaultOrgId();
    const extId = String(req.params.externalId);
    const { data: existing } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .or(`external_order_id.eq.${extId},notes.ilike.%${extId}%`)
      .maybeSingle();

    if (!existing) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
    }

    const mappedStatus =
      existing.execution_status === 'dispatched'
        ? 'DISPATCHED'
        : existing.invoice_status === 'unconfirmed'
          ? 'DRAFT'
          : 'CONFIRMED';

    res.json({
      invoice: {
        id: existing.id,
        external_invoice_id: extId,
        invoice_number: existing.external_order_id,
        status: mappedStatus,
        payment_mode: existing.payment_mode,
        accounts_clearance_status: existing.accounts_clearance_status,
        priority_level: existing.priority_level,
        priority_rank: existing.priority_rank,
        execution_status: existing.execution_status,
        customer_required_date: existing.customer_required_date,
        alterations: existing.alterations,
      },
      timeline: [],
    });
  } catch (err) {
    next(err);
  }
});

// 8. Mark loaded / dispatched (POST /api/v1/invoices/:externalId/loaded)
hindustanBridgeRouter.post('/invoices/:externalId/loaded', verifyHindustanProxy, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = await resolveDefaultOrgId();
    const extId = String(req.params.externalId);

    const { data: existing } = await supabase
      .from('salesperson_collections')
      .select('id, external_order_id')
      .eq('organization_id', orgId)
      .or(`external_order_id.eq.${extId},notes.ilike.%${extId}%`)
      .maybeSingle();

    if (!existing) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found in CRM');
    }

    const nowIso = new Date().toISOString();
    let { error } = await supabase
      .from('salesperson_collections')
      .update({
        execution_status: 'dispatched',
        dispatched_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', existing.id);

    if (error && error.message?.includes('dispatched_at')) {
      const retry = await supabase
        .from('salesperson_collections')
        .update({
          execution_status: 'dispatched',
          updated_at: nowIso,
        })
        .eq('id', existing.id);
      error = retry.error;
    }

    if (error) {
      throw new AppError(400, 'DISPATCH_UPDATE_FAILED', error.message);
    }

    res.json({
      invoice: {
        id: existing.id,
        external_invoice_id: extId,
        invoice_number: existing.external_order_id,
        status: 'DISPATCHED',
        execution_status: 'dispatched',
      },
    });
  } catch (err) {
    next(err);
  }
});

// 9. Send Invoice PDF on WhatsApp via whatsapp soft bridge
hindustanBridgeRouter.post('/invoices/send-pdf-whatsapp', verifyHindustanProxy, async (req, res, next) => {
  try {
    const orgId = await resolveDefaultOrgId();
    const phone = String(req.body?.phone || '').trim();
    const customerName = String(req.body?.customer_name || 'Customer').trim();
    const invoiceNumber = String(req.body?.invoice_number || 'Invoice').trim();
    const pdfBase64 = String(req.body?.pdf_base64 || '').trim();
    const caption =
      String(req.body?.caption || '').trim() ||
      `Hello ${customerName}, please find attached your Hindustan Saw Mill invoice (${invoiceNumber}). Thank you!`;

    if (!phone || !pdfBase64) {
      throw new AppError(400, 'MISSING_PDF_OR_PHONE', 'phone and pdf_base64 are required');
    }

    const result = await whatsappService.sendMediaViaBridge(orgId, {
      phone,
      customerName,
      caption,
      mediaBase64: pdfBase64,
      mediaFilename: `${invoiceNumber}.pdf`,
    });

    res.json({ sent: true, messageId: result.messageId });
  } catch (err) {
    next(err);
  }
});
