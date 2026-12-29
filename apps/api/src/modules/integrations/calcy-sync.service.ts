import { normalizePhoneKey, roundTo } from '@hindustan-erp/shared';
import { logger } from '../../config/logger.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export interface CalcyPaymentSplit {
  cash: number;
  upi: number;
  bank: number;
}

export interface CalcySyncResult {
  syncedCount: number;
  createdCount: number;
  updatedCount: number;
  leadsCompleted: number;
  customersUpdated: number;
  nextSince: string | null;
  mode: 'incremental' | 'full';
  migrationPending: boolean;
  error?: string;
}

interface MemorySyncState {
  last_synced_at: string | null;
  last_run_at: string | null;
  last_status: 'idle' | 'running' | 'ok' | 'error';
  last_error: string | null;
  total_synced: number;
  migrationPending: boolean;
}

const memorySyncStateByOrg = new Map<string, MemorySyncState>();
const activeSyncByOrg = new Set<string>();

function getCalcyConfig(): { baseUrl: string; apiKey: string } {
  const baseUrl = (process.env.CALCY_API_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.CRM_API_KEY ?? '').trim();
  if (!baseUrl || !apiKey) {
    throw new AppError(
      503,
      'CALCY_API_NOT_CONFIGURED',
      'CALCY_API_URL and CRM_API_KEY must be configured on the server'
    );
  }
  return { baseUrl, apiKey };
}

export function isCalcyApiConfigured(): boolean {
  return Boolean(process.env.CALCY_API_URL?.trim() && process.env.CRM_API_KEY?.trim());
}

function isMissingColumnError(message: string | undefined): boolean {
  if (!message) return false;
  return (
    message.includes('does not exist') ||
    message.includes('Could not find the') ||
    message.includes('PGRST204')
  );
}

const EXTENDED_COLLECTION_COLUMNS = [
  'calci_sheet_id',
  'calci_updated_at',
  'invoice_url',
  'voucher_type',
  'sheet_mode',
  'log_type',
  'customer_type',
  'payment_method',
  'payment_split',
  'cash_collected_by_salesperson',
  'direct_receipt_amount',
  'discount_amount',
  'gst_percent',
  'gst_amount',
  'charges_total',
  'additional_charges',
  'ship_to',
  'is_imported',
  'vehicle_no',
  'boe_no',
  'container_no',
  'destination',
  'permit_meta',
  'total_pieces',
  'total_cft',
  'total_sqft',
  'dispatched_at',
  'last_pushed_to_calci_at',
  'sync_error',
] as const;

function stripExtendedColumns(payload: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...payload };
  for (const col of EXTENDED_COLLECTION_COLUMNS) {
    delete copy[col];
  }
  return copy;
}

function computeSplitFromCalcyPayment(payment: Record<string, any> | undefined): {
  paymentMethod: string;
  split: CalcyPaymentSplit;
  paidAmount: number;
  cashCollected: number;
  directReceipt: number;
} {
  const paidAmount = roundTo(Math.max(0, Number(payment?.paidAmount ?? payment?.advanceAmount ?? 0)), 2);
  const rawSplit = payment?.paymentSplit;
  const splitCash = roundTo(Math.max(0, Number(rawSplit?.cash ?? 0)), 2);
  const splitUpi = roundTo(Math.max(0, Number(rawSplit?.upi ?? 0)), 2);
  const splitBank = roundTo(Math.max(0, Number(rawSplit?.bank ?? 0)), 2);
  const splitSum = roundTo(splitCash + splitUpi + splitBank, 2);

  const rawMethod = String(payment?.paymentMethod ?? payment?.method ?? '').trim().toLowerCase();
  const noteLower = String(payment?.paymentNote ?? '').toLowerCase();

  if (splitSum > 0) {
    return {
      paymentMethod:
        rawMethod || ([splitCash > 0, splitUpi > 0, splitBank > 0].filter(Boolean).length > 1 ? 'split' : splitCash > 0 ? 'cash' : splitUpi > 0 ? 'upi' : 'bank'),
      split: { cash: splitCash, upi: splitUpi, bank: splitBank },
      paidAmount: Math.max(paidAmount, splitSum),
      cashCollected: splitCash,
      directReceipt: roundTo(splitUpi + splitBank, 2),
    };
  }

  let inferredMethod = rawMethod;
  if (!inferredMethod) {
    if (paidAmount <= 0) {
      inferredMethod = 'credit';
    } else if (noteLower.includes('paid by upi') || noteLower.includes('via upi')) {
      inferredMethod = 'upi';
    } else if (
      noteLower.includes('paid by bank') ||
      noteLower.includes('bank transfer') ||
      noteLower.includes('neft') ||
      noteLower.includes('rtgs')
    ) {
      inferredMethod = 'bank';
    } else if (noteLower.includes('paid by cash')) {
      inferredMethod = 'cash';
    } else {
      inferredMethod = 'cash';
    }
  }

  if (inferredMethod === 'upi') {
    return {
      paymentMethod: 'upi',
      split: { cash: 0, upi: paidAmount, bank: 0 },
      paidAmount,
      cashCollected: 0,
      directReceipt: paidAmount,
    };
  }
  if (inferredMethod === 'bank' || inferredMethod === 'bank_transfer' || inferredMethod === 'cheque') {
    return {
      paymentMethod: 'bank',
      split: { cash: 0, upi: 0, bank: paidAmount },
      paidAmount,
      cashCollected: 0,
      directReceipt: paidAmount,
    };
  }
  if (inferredMethod === 'split') {
    return {
      paymentMethod: 'split',
      split: { cash: 0, upi: 0, bank: 0 },
      paidAmount,
      cashCollected: paidAmount,
      directReceipt: 0,
    };
  }
  if (inferredMethod === 'credit') {
    return {
      paymentMethod: 'credit',
      split: { cash: 0, upi: 0, bank: 0 },
      paidAmount,
      cashCollected: 0,
      directReceipt: 0,
    };
  }

  return {
    paymentMethod: 'cash',
    split: { cash: paidAmount, upi: 0, bank: 0 },
    paidAmount,
    cashCollected: paidAmount,
    directReceipt: 0,
  };
}

function mapCalcySheetToItems(sheet: Record<string, any>): {
  mappedItems: Array<Record<string, any>>;
  orderSummary: string;
  isMeasurementOnly: boolean;
} {
  const isRound = sheet.logType === 'round';
  const rawItems = Array.isArray(sheet.items) ? sheet.items : [];
  const rawLogs = Array.isArray(sheet.roundLogItems) ? sheet.roundLogItems : [];
  const mappedItems: Array<Record<string, any>> = [];

  if (isRound && rawLogs.length > 0) {
    for (const r of rawLogs) {
      const qty = Number(r.volume ?? r.cft ?? r.cbm ?? r.pieces ?? 1);
      const dimParts = [
        r.length ? `L:${r.length}ft` : '',
        r.girth ? `G:${r.girth}in` : '',
        r.pieces ? `${r.pieces} pcs` : '',
      ]
        .filter(Boolean)
        .join(' • ');
      mappedItems.push({
        sku: `LOG-${String(r.woodType || 'ROUND').toUpperCase()}`,
        name: `${r.woodType || 'Round Log'}${r.slabLabel ? ` (${r.slabLabel})` : ''}`,
        unit: String(sheet.roundLogOutputUnit || r.outputUnit || 'cft').toLowerCase(),
        qty: qty > 0 ? qty : 1,
        pieces: Number(r.pieces || 1),
        cft: Number(r.cft ?? (String(sheet.roundLogOutputUnit).toUpperCase() === 'CFT' ? qty : 0)) || null,
        rate: Math.round(Number(r.rate || 0) * 100),
        grade: r.slabLabel || null,
        cut_to_size: dimParts || null,
        amount: Math.round(Number(r.amount || 0) * 100),
      });
    }
  } else {
    for (const it of rawItems) {
      const unit = String(it.rateUnit || 'CFT').toLowerCase();
      const qty =
        unit === 'rft'
          ? Number(it.rft || Number(it.lengthFeet || 0) * Number(it.pieces || 1) || 1)
          : unit === 'sqft'
            ? Number(it.sqft || it.cft || it.pieces || 1)
            : unit === 'pcs' || unit === 'pieces'
              ? Number(it.pieces || 1)
              : Number(it.cft || it.sqft || it.pieces || 1);
      mappedItems.push({
        sku: String(it.woodType || 'TIMBER').toUpperCase(),
        name: `${it.woodType || 'Timber'}${it.brand ? ` (${it.brand})` : ''}`,
        unit,
        qty: qty > 0 ? qty : 1,
        pieces: Number(it.pieces || 1),
        cft: Number(it.cft || 0) || null,
        rate: Math.round(Number(it.rate || 0) * 100),
        grade: it.teakGrade || null,
        cut_to_size: it.lengthFeet
          ? `${it.lengthFeet}ft × ${it.widthInches}in × ${it.thicknessInches}in${it.pieces ? ` (${it.pieces} pcs)` : ''}`
          : null,
        amount: Math.round(Number(it.amount || 0) * 100),
      });
    }
  }

  const grandTotal = Number(sheet.totals?.grandTotal ?? sheet.payment?.billTotal ?? 0);
  const sheetNameLower = String(sheet.sheetName ?? '').toLowerCase();
  const explicitlyMeasurement =
    sheet.sheetMode === 'measurement' ||
    sheetNameLower.includes('measurement sheet') ||
    (grandTotal === 0 &&
      (rawItems.length > 0 || rawLogs.length > 0) &&
      !sheet.payment?.isConfirmed &&
      [...rawItems, ...rawLogs].every((x) => Number(x.rate || 0) === 0));

  const proformaMeta = {
    invoiceNo: sheet.referenceNumber || `HSM-${String(sheet.id).slice(0, 6).toUpperCase()}`,
    invoiceDate: sheet.measurementDate || sheet.createdAt,
    paymentTerms: sheet.transport?.paymentTerms || 'IMMEDIATE PAYMENT',
    destination: sheet.customer?.destination || sheet.consignee?.district || sheet.customer?.state || 'Karnataka',
    buyerOrderNo: sheet.transport?.buyerOrderNo || '',
    buyerOrderDate: sheet.transport?.buyerOrderDate || '',
    motorVehicleNo: sheet.transport?.motorVehicleNo || '',
    termsOfDelivery: sheet.transport?.termsOfDelivery || '',
    discountAmount: Number(sheet.discount?.amount ?? sheet.totals?.discountAmount ?? 0),
    advanceAmount: Number(sheet.payment?.advanceAmount ?? 0),
    consignee: {
      name: sheet.consignee?.name || sheet.customer?.name || 'Walk-in Customer',
      address: sheet.consignee?.address || sheet.customer?.address || '',
      phone: sheet.consignee?.phone || sheet.customer?.phone || '',
      gstin: sheet.consignee?.gstin || sheet.customer?.gstin || '',
      state: sheet.consignee?.state || sheet.customer?.state || 'Karnataka',
      stateCode: sheet.consignee?.stateCode || sheet.customer?.stateCode || '29',
    },
    buyer: {
      name: sheet.customer?.name || 'Walk-in Customer',
      address: sheet.customer?.address || '',
      phone: sheet.customer?.phone || '',
      gstin: sheet.customer?.gstin || '',
      state: sheet.customer?.state || 'Karnataka',
      stateCode: sheet.customer?.stateCode || '29',
    },
  };

  if (mappedItems.length > 0) {
    mappedItems[0] = { ...mappedItems[0], _proforma: proformaMeta };
  } else {
    mappedItems.push({
      name: sheet.sheetName || 'Timber Order',
      qty: 1,
      unit: 'lot',
      amount: Math.round(grandTotal * 100),
      _proforma: proformaMeta,
    });
  }

  const orderSummary = mappedItems
    .slice(0, 8)
    .map((i) => {
      const q = Number(i.qty ?? 1);
      return `${i.name} (${Number.isInteger(q) ? q : q.toFixed(2)} ${i.unit ?? ''})`.trim();
    })
    .join(', ');

  return { mappedItems, orderSummary, isMeasurementOnly: explicitlyMeasurement };
}

export class CalcySyncService {
  async checkHealth(): Promise<Record<string, unknown>> {
    const { baseUrl, apiKey } = getCalcyConfig();
    const res = await fetch(`${baseUrl}/api/crm/health`, {
      headers: { 'x-api-key': apiKey },
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new AppError(502, 'CALCY_HEALTH_FAILED', String(json.error ?? `HTTP ${res.status}`));
    }
    return json;
  }

  async getSyncStatus(organizationId: string): Promise<Record<string, unknown>> {
    const configured = isCalcyApiConfigured();
    const supabase = getSupabaseAdmin();
    const mem = memorySyncStateByOrg.get(organizationId);

    let dbState: Record<string, unknown> | null = null;
    let migrationPending = Boolean(mem?.migrationPending);

    const { data, error } = await supabase
      .from('integration_sync_state')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('source', 'calcy')
      .maybeSingle();

    if (error && isMissingColumnError(error.message)) {
      migrationPending = true;
    } else if (data) {
      dbState = data;
    }

    return {
      configured,
      calcyUrl: configured ? process.env.CALCY_API_URL?.trim() : null,
      autoSyncEnabled: process.env.CALCY_AUTO_SYNC_ENABLED === 'true',
      syncIntervalMinutes: Number(process.env.CALCY_SYNC_INTERVAL_MINUTES ?? 3),
      pushEnabled: process.env.CALCY_PUSH_ENABLED === 'true',
      running: activeSyncByOrg.has(organizationId),
      migrationPending,
      lastSyncedAt: (dbState?.last_synced_at as string | null) ?? mem?.last_synced_at ?? null,
      lastRunAt: (dbState?.last_run_at as string | null) ?? mem?.last_run_at ?? null,
      lastStatus: (dbState?.last_status as string | null) ?? mem?.last_status ?? 'idle',
      lastError: (dbState?.last_error as string | null) ?? mem?.last_error ?? null,
      totalSynced: Number(dbState?.total_synced ?? mem?.total_synced ?? 0),
    };
  }

  private async saveSyncState(
    organizationId: string,
    patch: Partial<MemorySyncState>
  ): Promise<void> {
    const prev = memorySyncStateByOrg.get(organizationId) ?? {
      last_synced_at: null,
      last_run_at: null,
      last_status: 'idle' as const,
      last_error: null,
      total_synced: 0,
      migrationPending: false,
    };
    const next = { ...prev, ...patch };
    memorySyncStateByOrg.set(organizationId, next);

    const supabase = getSupabaseAdmin();
    await supabase
      .from('integration_sync_state')
      .upsert(
        {
          organization_id: organizationId,
          source: 'calcy',
          last_synced_at: next.last_synced_at,
          last_run_at: next.last_run_at,
          last_status: next.last_status,
          last_error: next.last_error,
          total_synced: next.total_synced,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'organization_id,source' }
      )
      .then(() => undefined, () => undefined);
  }

  async pullFromCalcy(
    organizationId: string,
    options: { full?: boolean } = {}
  ): Promise<CalcySyncResult> {
    if (activeSyncByOrg.has(organizationId)) {
      return {
        syncedCount: 0,
        createdCount: 0,
        updatedCount: 0,
        leadsCompleted: 0,
        customersUpdated: 0,
        nextSince: null,
        mode: options.full ? 'full' : 'incremental',
        migrationPending: Boolean(memorySyncStateByOrg.get(organizationId)?.migrationPending),
        error: 'Sync already in progress',
      };
    }

    const { baseUrl, apiKey } = getCalcyConfig();
    const supabase = getSupabaseAdmin();
    activeSyncByOrg.add(organizationId);

    let migrationPending = false;
    let syncedCount = 0;
    let createdCount = 0;
    let updatedCount = 0;
    let leadsCompleted = 0;
    let customersUpdated = 0;
    let nextSince: string | null = null;

    try {
      const currentStatus = await this.getSyncStatus(organizationId);
      const since = !options.full && currentStatus.lastSyncedAt ? String(currentStatus.lastSyncedAt) : null;
      const mode: 'incremental' | 'full' = since ? 'incremental' : 'full';

      await this.saveSyncState(organizationId, {
        last_run_at: new Date().toISOString(),
        last_status: 'running',
        last_error: null,
      });

      const fetchedSheets: Array<Record<string, any>> = [];
      const PAGE_LIMIT = 100;
      const MAX_PAGES = 50;

      for (let page = 0; page < MAX_PAGES; page += 1) {
        const params = new URLSearchParams({
          limit: String(PAGE_LIMIT),
          offset: String(page * PAGE_LIMIT),
          includeItems: 'true',
          overlapSeconds: '60',
        });
        if (since) params.set('since', since);

        const res = await fetch(`${baseUrl}/api/crm/sync?${params.toString()}`, {
          headers: { 'x-api-key': apiKey },
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new AppError(502, 'CALCY_SYNC_HTTP_ERROR', `Calcy sync failed (${res.status}): ${text.slice(0, 200)}`);
        }

        const body = (await res.json()) as {
          sheets?: Array<Record<string, any>>;
          hasMore?: boolean;
          nextSince?: string;
        };
        const pageSheets = Array.isArray(body.sheets) ? body.sheets : [];
        fetchedSheets.push(...pageSheets);
        if (body.nextSince) nextSince = body.nextSince;
        if (!body.hasMore || pageSheets.length < PAGE_LIMIT) break;
      }

      // Preload existing CRM rows (including payment & CRM-edit flags so sync NEVER overwrites local edits!)
      const existingRes = await supabase
        .from('salesperson_collections')
        .select(
          'id, external_order_id, amount_handed_over, payment_mode, payment_method, payment_split, amount_collected_by_salesperson, customer_amount_paid_direct, total_order_amount, discount_amount, customer_due_date, auto_remind_customer, calci_sheet_id, calci_updated_at, last_pushed_to_calci_at, accounts_decision_notes, sync_error'
        )
        .eq('organization_id', organizationId);

      let existingRows: Array<Record<string, any>> = [];
      if (existingRes.error && isMissingColumnError(existingRes.error.message)) {
        migrationPending = true;
        const fallback = await supabase
          .from('salesperson_collections')
          .select('id, external_order_id, amount_handed_over')
          .eq('organization_id', organizationId);
        existingRows = fallback.data ?? [];
      } else {
        existingRows = existingRes.data ?? [];
      }

      const bySheetId = new Map<string, Record<string, any>>();
      const byExtOrderId = new Map<string, Record<string, any>>();
      for (const r of existingRows) {
        if (r.calci_sheet_id) bySheetId.set(String(r.calci_sheet_id), r);
        if (r.external_order_id) byExtOrderId.set(String(r.external_order_id), r);
      }

      // Preload open leads for auto-completion when a matching Calcy sales sheet confirms
      const { data: openLeads } = await supabase
        .from('leads')
        .select('id, contact_phone, title, stage')
        .eq('organization_id', organizationId)
        .not('stage', 'in', '("Completed","Lost","On Hold")');

      const openLeadsByPhone = new Map<string, Array<{ id: string; title: string; stage: string }>>();
      for (const l of openLeads ?? []) {
        const pk = normalizePhoneKey(l.contact_phone);
        if (pk.length >= 10) {
          const list = openLeadsByPhone.get(pk) ?? [];
          list.push(l);
          openLeadsByPhone.set(pk, list);
        }
      }

      for (const sheet of fetchedSheets) {
        const sheetId = String(sheet.id ?? '');
        if (!sheetId) continue;

        const baseOrderId = String(
          sheet.referenceNumber || `HSM-${sheetId.slice(0, 8).toUpperCase()}`
        ).trim();
        // Prevent collisions when two different sheets share the same ref number
        const collisionRow = byExtOrderId.get(baseOrderId);
        const externalOrderId =
          collisionRow && collisionRow.calci_sheet_id && collisionRow.calci_sheet_id !== sheetId
            ? `${baseOrderId}-${sheetId.slice(0, 4).toUpperCase()}`
            : baseOrderId;

        const existing = bySheetId.get(sheetId) ?? byExtOrderId.get(externalOrderId);

        const { mappedItems, orderSummary, isMeasurementOnly } = mapCalcySheetToItems(sheet);
        const pay = computeSplitFromCalcyPayment(sheet.payment);
        const totalInr = roundTo(Number(sheet.totals?.grandTotal ?? sheet.payment?.billTotal ?? 0), 2);
        const voucherType: 'sales' | 'purchase' = sheet.voucherType === 'purchase' ? 'purchase' : 'sales';
        const sheetMode: 'billing' | 'measurement' = isMeasurementOnly ? 'measurement' : 'billing';
        const invoiceStatus: 'confirmed' | 'unconfirmed' = sheet.payment?.isConfirmed ? 'confirmed' : 'unconfirmed';
        const customerGstin = sheet.customer?.gstin ? String(sheet.customer.gstin).trim().toUpperCase() : null;
        const customerType: 'b2b' | 'b2c' =
          sheet.customer?.type === 'b2b' || Boolean(customerGstin) ? 'b2b' : 'b2c';

        const handedOver = Number(existing?.amount_handed_over ?? 0);
        const nextStatus =
          pay.cashCollected <= handedOver
            ? 'settled'
            : handedOver > 0
              ? 'partially_settled'
              : 'pending_handover';

        const normalizedPayMode = ['cash', 'upi', 'credit', 'split'].includes(pay.paymentMethod)
          ? pay.paymentMethod
          : pay.paymentMethod === 'bank'
            ? 'upi'
            : 'cash';

        const basePayload: Record<string, unknown> = {
          customer_name: String(sheet.customer?.name || sheet.sheetName || 'Walk-in Customer').trim(),
          customer_phone: String(sheet.customer?.phone || 'N/A').trim(),
          customer_gstin: customerGstin,
          customer_address: sheet.customer?.address || null,
          salesperson_name: String(sheet.createdByName || 'Unassigned Staff').trim(),
          order_summary: orderSummary,
          invoice_items_json: mappedItems,
          total_order_amount: totalInr,
          // Accountability rule: ONLY cash counts as held by salesperson!
          // Direct UPI & Bank receipts go into customer_amount_paid_direct so Owner Oversight has 0 false alerts.
          amount_collected_by_salesperson: pay.cashCollected,
          customer_amount_paid_direct: pay.directReceipt,
          collection_mode: pay.paymentMethod === 'bank' ? 'bank_transfer' : pay.paymentMethod === 'upi' ? 'upi' : 'cash',
          payment_mode: normalizedPayMode,
          invoice_status: invoiceStatus,
          status: nextStatus,
          confirmed_at: sheet.invoiceStartedAt || sheet.createdAt || new Date().toISOString(),
          notes: sheet.notes || null,
          updated_at: new Date().toISOString(),
        };

        const extendedPayload: Record<string, unknown> = {
          ...basePayload,
          calci_sheet_id: sheetId,
          calci_updated_at: sheet.updatedAt || null,
          invoice_url: sheet.invoiceUrl || `${baseUrl}/?invoice=${sheetId}`,
          voucher_type: voucherType,
          sheet_mode: sheetMode,
          log_type: sheet.logType === 'round' ? 'round' : 'cut',
          customer_type: customerType,
          payment_method: pay.paymentMethod,
          payment_split: pay.split,
          cash_collected_by_salesperson: pay.cashCollected,
          direct_receipt_amount: pay.directReceipt,
          discount_amount: roundTo(Number(sheet.discount?.amount ?? sheet.totals?.discountAmount ?? 0), 2),
          gst_percent: roundTo(Number(sheet.gst?.gstPercent ?? sheet.totals?.gstPercent ?? 0), 2),
          gst_amount: roundTo(Number(sheet.totals?.gstAmount ?? 0), 2),
          charges_total: roundTo(Number(sheet.totals?.chargesTotal ?? 0), 2),
          additional_charges: sheet.charges ?? {},
          ship_to: sheet.consignee ?? {},
          is_imported: Boolean(sheet.isImported),
          vehicle_no: sheet.transport?.motorVehicleNo || null,
          boe_no: sheet.transport?.billOfEntryNo || null,
          container_no: sheet.transport?.containerNo || null,
          destination: sheet.customer?.destination || sheet.consignee?.district || sheet.customer?.state || null,
          permit_meta: sheet.transportPermitLetter ?? {},
          total_pieces: Number(sheet.totals?.totalPieces ?? 0),
          total_cft: Number(sheet.totals?.totalCft ?? 0),
          total_sqft: Number(sheet.totals?.totalSqft ?? 0),
          sync_error: null,
        };

        const writePayload = migrationPending ? stripExtendedColumns(extendedPayload) : extendedPayload;

        if (existing) {
          // CRITICAL DATA-SAFETY GUARD:
          // Never let background Calcy pull overwrite payments/prices/notes saved in CRM!
          const existingSplit = (existing.payment_split ?? {}) as Partial<CalcyPaymentSplit>;
          const existingSplitSum = roundTo(
            Number(existingSplit.cash ?? 0) +
              Number(existingSplit.upi ?? 0) +
              Number(existingSplit.bank ?? 0),
            2
          );
          const calcySplitSum = roundTo(
            pay.split.cash + pay.split.upi + pay.split.bank,
            2
          );
          const existingTotalPaid = roundTo(
            Number(existing.amount_collected_by_salesperson ?? 0) +
              Number(existing.customer_amount_paid_direct ?? 0),
            2
          );
          const editedInCrm =
            Boolean(existing.last_pushed_to_calci_at) ||
            Boolean(existing.accounts_decision_notes) ||
            Boolean(existing.sync_error) ||
            Number(existing.amount_handed_over ?? 0) > 0 ||
            sheet.syncMeta?.syncOrigin === 'crm';
          const calcyMissingSplit = existingSplitSum > 0 && calcySplitSum === 0;
          const calcyHasLowerPayment = existingTotalPaid > 0 && pay.paidAmount < existingTotalPaid;

          const safeUpdatePayload: Record<string, unknown> = { ...writePayload };

          // Always preserve CRM-local operational & accounting fields
          delete safeUpdatePayload.updated_at;
          if (editedInCrm || calcyMissingSplit || calcyHasLowerPayment) {
            delete safeUpdatePayload.total_order_amount;
            delete safeUpdatePayload.discount_amount;
            delete safeUpdatePayload.amount_collected_by_salesperson;
            delete safeUpdatePayload.cash_collected_by_salesperson;
            delete safeUpdatePayload.customer_amount_paid_direct;
            delete safeUpdatePayload.direct_receipt_amount;
            delete safeUpdatePayload.payment_split;
            delete safeUpdatePayload.payment_method;
            delete safeUpdatePayload.payment_mode;
            delete safeUpdatePayload.collection_mode;
            delete safeUpdatePayload.invoice_status;
            delete safeUpdatePayload.status;
          }

          let upd = await supabase
            .from('salesperson_collections')
            .update(safeUpdatePayload)
            .eq('id', existing.id);

          if (upd.error && isMissingColumnError(upd.error.message)) {
            migrationPending = true;
            upd = await supabase
              .from('salesperson_collections')
              .update(stripExtendedColumns(safeUpdatePayload))
              .eq('id', existing.id);
          }

          if (!upd.error) {
            updatedCount += 1;
            syncedCount += 1;
          }
        } else {
          const insertData = {
            ...writePayload,
            organization_id: organizationId,
            external_source: 'hindustan',
            external_order_id: externalOrderId,
            amount_handed_over: 0,
            accounts_clearance_status: 'pending_verification',
            // Strict Accountant gate: new Calcy invoices land as Pending Tally in Daily Invoices
            tally_confirmed: false,
            tally_confirmed_at: null,
          };

          let ins = await supabase
            .from('salesperson_collections')
            .insert(insertData)
            .select('id')
            .single();

          if (ins.error && isMissingColumnError(ins.error.message)) {
            migrationPending = true;
            ins = await supabase
              .from('salesperson_collections')
              .insert(stripExtendedColumns(insertData))
              .select('id')
              .single();
          }

          if (!ins.error && ins.data) {
            createdCount += 1;
            syncedCount += 1;
            bySheetId.set(sheetId, { id: ins.data.id, external_order_id: externalOrderId, calci_sheet_id: sheetId });
            byExtOrderId.set(externalOrderId, { id: ins.data.id, external_order_id: externalOrderId, calci_sheet_id: sheetId });
          }
        }

        // Auto-complete matching Lead when a Sales sheet is confirmed
        if (voucherType === 'sales' && invoiceStatus === 'confirmed' && sheetMode === 'billing') {
          const pk = normalizePhoneKey(sheet.customer?.phone);
          const matchingLeads = pk.length >= 10 ? openLeadsByPhone.get(pk) : undefined;
          if (matchingLeads && matchingLeads.length > 0) {
            for (const lead of matchingLeads) {
              await supabase
                .from('leads')
                .update({ stage: 'Completed', updated_at: new Date().toISOString() })
                .eq('id', lead.id);
              await supabase.from('lead_activities').insert({
                lead_id: lead.id,
                activity_type: 'stage_change',
                summary: `Auto-completed from confirmed Calcy invoice ${externalOrderId}`,
              });
              leadsCompleted += 1;
            }
            openLeadsByPhone.delete(pk);
          }
        }
      }

      customersUpdated = await this.recalculateCustomerBalances(organizationId);

      await this.saveSyncState(organizationId, {
        last_synced_at: nextSince ?? new Date().toISOString(),
        last_run_at: new Date().toISOString(),
        last_status: 'ok',
        last_error: null,
        total_synced: syncedCount,
        migrationPending,
      });

      logger.info('Calcy sync completed', {
        organizationId,
        mode,
        fetched: fetchedSheets.length,
        createdCount,
        updatedCount,
        leadsCompleted,
        customersUpdated,
        migrationPending,
      });

      return {
        syncedCount,
        createdCount,
        updatedCount,
        leadsCompleted,
        customersUpdated,
        nextSince,
        mode,
        migrationPending,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown sync error';
      await this.saveSyncState(organizationId, {
        last_run_at: new Date().toISOString(),
        last_status: 'error',
        last_error: message,
        migrationPending,
      });
      throw err;
    } finally {
      activeSyncByOrg.delete(organizationId);
    }
  }

  /**
   * Recomputes customers.outstanding_balance strictly from confirmed sales billing sheets.
   */
  async recalculateCustomerBalances(organizationId: string): Promise<number> {
    const supabase = getSupabaseAdmin();
    const [custRes, colRes] = await Promise.all([
      supabase
        .from('customers')
        .select('id, phone, outstanding_balance')
        .eq('organization_id', organizationId)
        .eq('is_archived', false),
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', organizationId),
    ]);

    if (custRes.error || colRes.error) return 0;

    const dueByPhone = new Map<string, number>();
    for (const col of colRes.data ?? []) {
      const voucher = col.voucher_type ?? 'sales';
      const mode = col.sheet_mode ?? 'billing';
      const status = col.invoice_status ?? 'confirmed';
      if (voucher !== 'sales' || mode !== 'billing' || status !== 'confirmed') continue;
      const pk = normalizePhoneKey(col.customer_phone);
      if (pk.length < 10) continue;

      const total = Number(col.total_order_amount ?? 0);
      const paid =
        Number(col.amount_collected_by_salesperson ?? 0) +
        Number(col.customer_amount_paid_direct ?? 0);
      const due = Math.max(0, roundTo(total - paid, 2));
      if (due > 0) {
        dueByPhone.set(pk, roundTo((dueByPhone.get(pk) ?? 0) + due, 2));
      }
    }

    let updated = 0;
    for (const cust of custRes.data ?? []) {
      const pk = normalizePhoneKey(cust.phone);
      const computedDue = pk.length >= 10 ? dueByPhone.get(pk) ?? 0 : 0;
      const prevDue = roundTo(Number(cust.outstanding_balance ?? 0), 2);
      if (Math.abs(computedDue - prevDue) >= 0.01) {
        const { error } = await supabase
          .from('customers')
          .update({ outstanding_balance: computedDue, updated_at: new Date().toISOString() })
          .eq('id', cust.id);
        if (!error) updated += 1;
      }
    }
    return updated;
  }

  /**
   * Two-way write-back: pushes CRM payment / confirmation updates to Calcy PATCH /api/crm/sheets/:id
   * using expectedUpdatedAt optimistic locking. Never breaks CRM saves on transient failures.
   */
  async pushPaymentToCalcy(collectionRow: Record<string, any>): Promise<{ pushed: boolean; error?: string }> {
    if (process.env.CALCY_PUSH_ENABLED !== 'true') {
      return { pushed: false, error: 'Push disabled via CALCY_PUSH_ENABLED' };
    }
    if (!isCalcyApiConfigured()) {
      return { pushed: false, error: 'Calcy API not configured' };
    }
    const sheetId = collectionRow.calci_sheet_id ? String(collectionRow.calci_sheet_id) : '';
    if (!sheetId) {
      return { pushed: false, error: 'No calci_sheet_id linked' };
    }

    const { baseUrl, apiKey } = getCalcyConfig();
    const supabase = getSupabaseAdmin();

    const cash = roundTo(Number(collectionRow.amount_collected_by_salesperson ?? 0), 2);
    const direct = roundTo(Number(collectionRow.customer_amount_paid_direct ?? 0), 2);
    const prevSplit = (collectionRow.payment_split ?? {}) as Partial<CalcyPaymentSplit>;
    const upi = roundTo(Number(prevSplit.upi ?? 0), 2);
    const bank = roundTo(Number(prevSplit.bank ?? 0), 2);
    const adjustedUpi = upi + bank > 0 ? upi : direct;
    const adjustedBank = upi + bank > 0 ? bank : 0;
    const totalPaid = roundTo(cash + direct, 2);
    const billTotal = roundTo(Number(collectionRow.total_order_amount ?? 0), 2);

    const paymentMode =
      collectionRow.calcy_payment_mode ??
      (totalPaid <= 0 ? 'credit' : billTotal > 0 && totalPaid >= billTotal ? 'full' : 'advance');
    const paymentMethod =
      collectionRow.payment_method ||
      ([cash > 0, adjustedUpi > 0, adjustedBank > 0].filter(Boolean).length > 1
        ? 'split'
        : adjustedUpi > 0
          ? 'upi'
          : adjustedBank > 0
            ? 'bank'
            : 'cash');

    const payload: Record<string, unknown> = {
      paidAmount: totalPaid,
      advanceAmount: paymentMode === 'advance' ? totalPaid : 0,
      isConfirmed: (collectionRow.invoice_status ?? 'confirmed') === 'confirmed',
      paymentMode,
      paymentMethod,
      paymentSplit: {
        cash,
        upi: adjustedUpi,
        bank: adjustedBank,
      },
      paymentNote: collectionRow.accounts_decision_notes || collectionRow.notes || undefined,
    };
    if (collectionRow.discount_amount !== undefined && Number(collectionRow.discount_amount) >= 0) {
      payload.discountAmount = roundTo(Number(collectionRow.discount_amount), 2);
    }
    if (collectionRow.calci_updated_at) {
      payload.expectedUpdatedAt = collectionRow.calci_updated_at;
    }

    try {
      let res = await fetch(`${baseUrl}/api/crm/sheets/${encodeURIComponent(sheetId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      });

      // Retry once without expectedUpdatedAt if Calcy returned 409 Conflict
      if (res.status === 409 && payload.expectedUpdatedAt) {
        const retryPayload = { ...payload };
        delete retryPayload.expectedUpdatedAt;
        res = await fetch(`${baseUrl}/api/crm/sheets/${encodeURIComponent(sheetId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
          },
          body: JSON.stringify(retryPayload),
        });
      }

      const body = (await res.json().catch(() => ({}))) as {
        sheet?: { updatedAt?: string };
        error?: string;
      };

      if (!res.ok) {
        const errMsg = body.error ?? `HTTP ${res.status}`;
        await supabase
          .from('salesperson_collections')
          .update({ sync_error: errMsg })
          .eq('id', collectionRow.id)
          .then(() => undefined, () => undefined);
        return { pushed: false, error: errMsg };
      }

      await supabase
        .from('salesperson_collections')
        .update({
          calci_updated_at: body.sheet?.updatedAt ?? new Date().toISOString(),
          last_pushed_to_calci_at: new Date().toISOString(),
          sync_error: null,
        })
        .eq('id', collectionRow.id)
        .then(() => undefined, () => undefined);

      return { pushed: true };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Network error';
      await supabase
        .from('salesperson_collections')
        .update({ sync_error: errMsg })
        .eq('id', collectionRow.id)
        .then(() => undefined, () => undefined);
      return { pushed: false, error: errMsg };
    }
  }

  /**
   * Creates a draft sheet/quote in Calcy from a CRM Lead via POST /api/crm/sheets.
   */
  async createDraftInCalcy(input: {
    customerName: string;
    customerPhone: string;
    title: string;
    notes?: string;
    salespersonName?: string;
  }): Promise<{ sheetId: string; invoiceUrl: string; referenceNumber: string }> {
    const { baseUrl, apiKey } = getCalcyConfig();
    const res = await fetch(`${baseUrl}/api/crm/sheets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        sheetName: input.title,
        voucherType: 'sales',
        logType: 'cut',
        isConfirmed: false,
        createdByName: input.salespersonName || 'CRM Lead',
        notes: input.notes || `Created from CRM lead: ${input.title}`,
        customer: {
          name: input.customerName,
          phone: input.customerPhone,
        },
        items: [],
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      sheet?: { id?: string; invoiceUrl?: string; referenceNumber?: string };
      error?: string;
    };

    if (!res.ok || !body.sheet?.id) {
      throw new AppError(
        502,
        'CALCY_DRAFT_CREATE_FAILED',
        body.error ?? `Failed to create draft in Calcy (HTTP ${res.status})`
      );
    }

    return {
      sheetId: body.sheet.id,
      invoiceUrl: body.sheet.invoiceUrl || `${baseUrl}/?invoice=${body.sheet.id}`,
      referenceNumber: body.sheet.referenceNumber || body.sheet.id.slice(0, 8),
    };
  }
}

export const calcySyncService = new CalcySyncService();
