import { normalizePhoneKey, roundTo } from '@hindustan-erp/shared';
import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';
import { calcySyncService } from '../integrations/calcy-sync.service.js';

export const accountsRouter = Router();

accountsRouter.use(authenticateRequest);

type BookAccount = 'cash' | 'upi' | 'bank';

function toDateKey(raw: string | null | undefined): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  return String(raw).slice(0, 10);
}

function partyKeyOf(phone: string | null | undefined, name: string | null | undefined): string {
  const pk = normalizePhoneKey(phone);
  if (pk && pk.length >= 6) return pk;
  const cleanName = String(name ?? '').trim().toLowerCase();
  return cleanName ? `name:${cleanName}` : 'walk-in';
}

function mapPayMethodToAccount(raw: string | null | undefined): BookAccount {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('upi')) return 'upi';
  if (s.includes('bank') || s.includes('cheque') || s.includes('neft') || s.includes('rtgs')) {
    return 'bank';
  }
  return 'cash';
}

function isTallyConfirmed(row: Record<string, any>): boolean {
  return row.tally_confirmed === true;
}

function xmlEscape(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toTallyDate(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

interface CashbookEntry {
  id: string;
  date: string;
  timestamp: string;
  voucherNo: string;
  voucherType: 'receipt' | 'payment' | 'contra' | 'journal';
  account: BookAccount;
  counterAccount?: string | null;
  particulars: string;
  category: string;
  narration: string;
  referenceNumber: string | null;
  debit: number;
  credit: number;
  source: 'voucher' | 'handover' | 'calcy_direct' | 'payout_bill' | 'expense';
  editable: boolean;
  collectionId?: string | null;
  invoiceUrl?: string | null;
  runningBalance?: number;
}

interface DaybookEntry {
  id: string;
  date: string;
  timestamp: string;
  voucherNo: string;
  voucherType: 'sales' | 'purchase' | 'receipt' | 'payment' | 'contra' | 'journal';
  partyName: string;
  partyPhone: string | null;
  accountLabel: string;
  account: BookAccount | 'credit' | 'mixed';
  narration: string;
  debit: number;
  credit: number;
  referenceNumber: string | null;
  source: 'calcy' | 'voucher' | 'handover' | 'payout_bill' | 'expense';
  editable: boolean;
  invoiceUrl?: string | null;
  collectionId?: string | null;
}

async function loadCashbookEntries(
  orgId: string,
  accountFilter: BookAccount | 'all'
): Promise<{
  entries: CashbookEntry[];
  openingRows: Array<{ account: BookAccount; as_of_date: string; opening_amount: number; notes: string | null }>;
}> {
  const supabase = getSupabaseAdmin();

  const [openingRes, voucherRes, handoverRes, colRes, billsRes, expRes] = await Promise.all([
    supabase
      .from('accounting_opening_balances')
      .select('account, as_of_date, opening_amount, notes')
      .eq('organization_id', orgId),
    supabase
      .from('accounting_vouchers')
      .select('*')
      .eq('organization_id', orgId)
      .order('voucher_date', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('salesperson_collection_handovers')
      .select('*, salesperson_collections(external_order_id, salesperson_name, customer_name, invoice_url)')
      .eq('organization_id', orgId)
      .order('received_at', { ascending: true }),
    supabase
      .from('salesperson_collections')
      .select(
        'id, external_order_id, customer_name, customer_phone, voucher_type, sheet_mode, invoice_status, tally_confirmed, payment_split, amount_collected_by_salesperson, customer_amount_paid_direct, total_order_amount, payment_method, confirmed_at, last_pushed_to_calci_at, invoice_url'
      )
      .eq('organization_id', orgId),
    supabase
      .from('payout_bills')
      .select('*')
      .eq('organization_id', orgId)
      .eq('status', 'released')
      .order('released_at', { ascending: true }),
    supabase
      .from('expenses')
      .select('*, expense_categories(name)')
      .eq('organization_id', orgId)
      .eq('approval_status', 'approved')
      .order('expense_date', { ascending: true }),
  ]);

  const entries: CashbookEntry[] = [];
  const matchesAcc = (acc: BookAccount) => accountFilter === 'all' || accountFilter === acc;

  // 1. Manual Tally-style vouchers (Receipt / Payment / Contra / Journal)
  for (const v of voucherRes.data ?? []) {
    const amount = roundTo(Number(v.amount ?? 0), 2);
    const vDate = toDateKey(v.voucher_date);
    const vAcc = v.account as BookAccount;
    const toAcc = v.to_account as BookAccount | null;

    if (v.voucher_type === 'receipt' && matchesAcc(vAcc)) {
      entries.push({
        id: `vch-${v.id}`,
        date: vDate,
        timestamp: v.created_at,
        voucherNo: v.voucher_number,
        voucherType: 'receipt',
        account: vAcc,
        particulars: v.party_name || v.category || 'Receipt',
        category: v.category || 'Receipt',
        narration: v.narration || '',
        referenceNumber: v.reference_number ?? null,
        debit: amount,
        credit: 0,
        source: 'voucher',
        editable: true,
      });
    } else if (v.voucher_type === 'payment' && matchesAcc(vAcc)) {
      entries.push({
        id: `vch-${v.id}`,
        date: vDate,
        timestamp: v.created_at,
        voucherNo: v.voucher_number,
        voucherType: 'payment',
        account: vAcc,
        particulars: v.party_name || v.category || 'Payment',
        category: v.category || 'Payment',
        narration: v.narration || '',
        referenceNumber: v.reference_number ?? null,
        debit: 0,
        credit: amount,
        source: 'voucher',
        editable: true,
      });
    } else if (v.voucher_type === 'contra' && toAcc && toAcc !== vAcc) {
      // Contra: money moves FROM vAcc (Cr) TO toAcc (Dr)
      if (accountFilter === 'all') {
        // Show single neutral transfer row in combined view or both legs?
        // In Tally combined view, showing net 0 transfer clarifies movement without distorting totals
        entries.push({
          id: `vch-${v.id}`,
          date: vDate,
          timestamp: v.created_at,
          voucherNo: v.voucher_number,
          voucherType: 'contra',
          account: vAcc,
          counterAccount: toAcc,
          particulars: `${vAcc.toUpperCase()} → ${toAcc.toUpperCase()}`,
          category: 'Contra Transfer',
          narration: v.narration || `Transfer from ${vAcc.toUpperCase()} to ${toAcc.toUpperCase()}`,
          referenceNumber: v.reference_number ?? null,
          debit: 0,
          credit: 0,
          source: 'voucher',
          editable: true,
        });
      } else if (accountFilter === vAcc) {
        entries.push({
          id: `vch-${v.id}-out`,
          date: vDate,
          timestamp: v.created_at,
          voucherNo: v.voucher_number,
          voucherType: 'contra',
          account: vAcc,
          counterAccount: toAcc,
          particulars: `By ${toAcc.toUpperCase()} A/c`,
          category: 'Contra Transfer',
          narration: v.narration || `Transfer to ${toAcc.toUpperCase()}`,
          referenceNumber: v.reference_number ?? null,
          debit: 0,
          credit: amount,
          source: 'voucher',
          editable: true,
        });
      } else if (accountFilter === toAcc) {
        entries.push({
          id: `vch-${v.id}-in`,
          date: vDate,
          timestamp: v.created_at,
          voucherNo: v.voucher_number,
          voucherType: 'contra',
          account: toAcc,
          counterAccount: vAcc,
          particulars: `To ${vAcc.toUpperCase()} A/c`,
          category: 'Contra Transfer',
          narration: v.narration || `Transfer from ${vAcc.toUpperCase()}`,
          referenceNumber: v.reference_number ?? null,
          debit: amount,
          credit: 0,
          source: 'voucher',
          editable: true,
        });
      }
    } else if (v.voucher_type === 'journal' && matchesAcc(vAcc)) {
      entries.push({
        id: `vch-${v.id}`,
        date: vDate,
        timestamp: v.created_at,
        voucherNo: v.voucher_number,
        voucherType: 'journal',
        account: vAcc,
        particulars: v.party_name || v.category || 'Journal Adjustment',
        category: v.category || 'Journal',
        narration: v.narration || '',
        referenceNumber: v.reference_number ?? null,
        debit: amount,
        credit: 0,
        source: 'voucher',
        editable: true,
      });
    }
  }

  // Track real Calcy cash amounts per collection so handovers don't double-count the same cash
  const calcyCashByColId = new Map<string, number>();

  // 2. All REAL Calcy Cash, UPI & Bank money in (sales & advances) and out (purchase payments)
  // STRICT GATE: Only invoices explicitly confirmed to Tally by Accountant enter Cashbook!
  for (const col of colRes.data ?? []) {
    if ((col.sheet_mode ?? 'billing') !== 'billing') continue;
    if (!isTallyConfirmed(col)) continue;

    const isPurchase = (col.voucher_type ?? 'sales') === 'purchase';
    const split = (col.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
    const cashSplit = roundTo(Number(split.cash ?? 0), 2);
    const upiSplit = roundTo(Number(split.upi ?? 0), 2);
    const bankSplit = roundTo(Number(split.bank ?? 0), 2);
    const hasSplit = cashSplit + upiSplit + bankSplit > 0;

    const cashAmt = hasSplit
      ? cashSplit
      : roundTo(Number(col.amount_collected_by_salesperson ?? 0), 2);
    const upiAmt = hasSplit
      ? upiSplit
      : String(col.payment_method ?? '').toLowerCase() === 'bank'
        ? 0
        : roundTo(Number(col.customer_amount_paid_direct ?? 0), 2);
    const bankAmt = hasSplit
      ? bankSplit
      : String(col.payment_method ?? '').toLowerCase() === 'bank'
        ? roundTo(Number(col.customer_amount_paid_direct ?? 0), 2)
        : 0;

    if (!isPurchase && cashAmt > 0) {
      calcyCashByColId.set(col.id, cashAmt);
    }

    const totalPaid = roundTo(cashAmt + upiAmt + bankAmt, 2);
    if (totalPaid <= 0) continue;

    // Use real CRM payment timestamp when updated via CRM, otherwise invoice date
    const payTs = col.last_pushed_to_calci_at || col.confirmed_at;
    const payDate = toDateKey(payTs);
    const billTotal = roundTo(Number(col.total_order_amount ?? 0), 2);
    const isAdvance = billTotal > 0 && totalPaid < billTotal;
    const labelSuffix = isPurchase ? 'Purchase Paid' : isAdvance ? 'Advance Received' : 'Full Payment';
    const vType: 'receipt' | 'payment' = isPurchase ? 'payment' : 'receipt';

    const pushLeg = (acc: BookAccount, amt: number, prefix: string) => {
      if (amt <= 0 || !matchesAcc(acc)) return;
      entries.push({
        id: `calcy-${acc}-${col.id}`,
        date: payDate,
        timestamp: payTs,
        voucherNo: `${prefix}-${col.external_order_id}`,
        voucherType: vType,
        account: acc,
        particulars: col.customer_name || 'Customer',
        category: `${labelSuffix} (${acc.toUpperCase()})`,
        narration: `${labelSuffix} for ${col.external_order_id}${col.invoice_status === 'unconfirmed' ? ' (Enquiry Advance)' : ''}`,
        referenceNumber: null,
        debit: isPurchase ? 0 : amt,
        credit: isPurchase ? amt : 0,
        source: 'calcy_direct',
        editable: false,
        collectionId: col.id,
        invoiceUrl: col.invoice_url ?? null,
      });
    };

    pushLeg('cash', cashAmt, 'CSH');
    pushLeg('upi', upiAmt, 'UPI');
    pushLeg('bank', bankAmt, 'BNK');
  }

  // 3. Salesperson handovers — only add EXCESS above already-recorded Calcy cash (prevents double counting!)
  for (const ho of handoverRes.data ?? []) {
    const acc = mapPayMethodToAccount(ho.payment_method);
    if (!matchesAcc(acc)) continue;
    const col = ho.salesperson_collections as {
      external_order_id?: string;
      salesperson_name?: string;
      customer_name?: string;
      invoice_url?: string | null;
    } | null;
    const hoAmt = roundTo(Number(ho.amount ?? 0), 2);
    const alreadyCountedCash = ho.collection_id ? (calcyCashByColId.get(ho.collection_id) ?? 0) : 0;
    const uncountedAmt = acc === 'cash' ? Math.max(0, roundTo(hoAmt - alreadyCountedCash, 2)) : hoAmt;
    if (acc === 'cash' && ho.collection_id && alreadyCountedCash > 0) {
      calcyCashByColId.set(ho.collection_id, Math.max(0, roundTo(alreadyCountedCash - hoAmt, 2)));
    }
    if (uncountedAmt <= 0) continue;

    entries.push({
      id: `ho-${ho.id}`,
      date: toDateKey(ho.received_at),
      timestamp: ho.received_at,
      voucherNo: col?.external_order_id ? `HO-${col.external_order_id}` : `HO-${String(ho.id).slice(0, 6)}`,
      voucherType: 'receipt',
      account: acc,
      particulars: `${col?.salesperson_name || 'Salesperson'} (Cash Handover)`,
      category: 'Salesperson Handover',
      narration: ho.notes || `Handover for ${col?.customer_name || 'Customer'} (${col?.external_order_id || ''})`,
      referenceNumber: ho.reference_number ?? null,
      debit: uncountedAmt,
      credit: 0,
      source: 'handover',
      editable: false,
      collectionId: ho.collection_id ?? null,
      invoiceUrl: col?.invoice_url ?? null,
    });
  }

  // 4. Released payout bills (outflow / Cr)
  for (const b of billsRes.data ?? []) {
    const acc = mapPayMethodToAccount(b.payment_method);
    if (!matchesAcc(acc)) continue;
    entries.push({
      id: `bill-${b.id}`,
      date: toDateKey(b.released_at || b.created_at),
      timestamp: b.released_at || b.created_at,
      voucherNo: b.bill_number,
      voucherType: 'payment',
      account: acc,
      particulars: b.payee_name,
      category: `Payout (${b.payee_type})`,
      narration: b.purpose || 'Approved payout bill released',
      referenceNumber: b.reference_number ?? null,
      debit: 0,
      credit: roundTo(Number(b.amount ?? 0), 2),
      source: 'payout_bill',
      editable: false,
    });
  }

  // 5. Approved expenses (outflow / Cr)
  for (const e of expRes.data ?? []) {
    const acc = mapPayMethodToAccount(e.payment_method);
    if (!matchesAcc(acc)) continue;
    const catName = (e.expense_categories as { name?: string } | null)?.name ?? 'Expense';
    entries.push({
      id: `exp-${e.id}`,
      date: toDateKey(e.expense_date),
      timestamp: e.created_at,
      voucherNo: `EXP-${String(e.id).slice(0, 6).toUpperCase()}`,
      voucherType: 'payment',
      account: acc,
      particulars: e.paid_to || catName,
      category: catName,
      narration: e.description || catName,
      referenceNumber: null,
      debit: 0,
      credit: roundTo(Number(e.amount ?? 0), 2),
      source: 'expense',
      editable: false,
    });
  }

  entries.sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));

  const openingRows = (openingRes.data ?? []).map((r) => ({
    account: r.account as BookAccount,
    as_of_date: toDateKey(r.as_of_date),
    opening_amount: roundTo(Number(r.opening_amount ?? 0), 2),
    notes: r.notes ?? null,
  }));

  return { entries, openingRows };
}

// ============================================================================
// 1. DAILY INVOICES
// ============================================================================
accountsRouter.get('/daily-invoices', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const today = new Date().toISOString().slice(0, 10);
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : typeof req.query.date === 'string' && req.query.date ? req.query.date : today;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : from;
    const voucher = typeof req.query.voucher === 'string' ? req.query.voucher : 'all';
    const b2bFilter = typeof req.query.b2b === 'string' ? req.query.b2b : 'all';
    const tallyStatus = typeof req.query.tallyStatus === 'string' ? req.query.tallyStatus : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const { data, error } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .order('confirmed_at', { ascending: false });

    if (error) throw new AppError(500, 'DAILY_INVOICES_FAILED', error.message);

    const baseRows = (data ?? []).filter((r) => {
      if ((r.sheet_mode ?? 'billing') !== 'billing') return false;
      const d = toDateKey(r.confirmed_at);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (voucher !== 'all' && (r.voucher_type ?? 'sales') !== voucher) return false;
      const isB2b = r.customer_type === 'b2b' || Boolean(r.customer_gstin?.trim());
      if (b2bFilter === 'b2b' && !isB2b) return false;
      if (b2bFilter === 'b2c' && isB2b) return false;
      if (q) {
        return (
          String(r.external_order_id ?? '').toLowerCase().includes(q) ||
          String(r.customer_name ?? '').toLowerCase().includes(q) ||
          String(r.customer_phone ?? '').toLowerCase().includes(q) ||
          String(r.customer_gstin ?? '').toLowerCase().includes(q) ||
          String(r.salesperson_name ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    const pendingCount = baseRows.filter((r) => !isTallyConfirmed(r)).length;
    const confirmedCount = baseRows.filter((r) => isTallyConfirmed(r)).length;

    const rows = baseRows.filter((r) => {
      if (tallyStatus === 'pending') return !isTallyConfirmed(r);
      if (tallyStatus === 'confirmed') return isTallyConfirmed(r);
      return true;
    });

    const summary = rows.reduce(
      (acc, r) => {
        const amt = Number(r.total_order_amount ?? 0);
        const gst = Number(r.gst_amount ?? 0);
        const disc = Number(r.discount_amount ?? 0);
        const s = (r.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
        const hasSplit = Number(s.cash ?? 0) + Number(s.upi ?? 0) + Number(s.bank ?? 0) > 0;
        const cash = hasSplit ? Number(s.cash ?? 0) : Number(r.amount_collected_by_salesperson ?? 0);
        const upi = hasSplit ? Number(s.upi ?? 0) : Number(r.customer_amount_paid_direct ?? 0);
        const bank = hasSplit ? Number(s.bank ?? 0) : 0;
        const paid = Number(r.amount_collected_by_salesperson ?? 0) + Number(r.customer_amount_paid_direct ?? 0);
        const due = Math.max(0, roundTo(amt - paid, 2));
        const isB2b = r.customer_type === 'b2b' || Boolean(r.customer_gstin?.trim());

        acc.count += 1;
        if ((r.voucher_type ?? 'sales') === 'purchase') {
          acc.purchaseTotal = roundTo(acc.purchaseTotal + amt, 2);
        } else {
          acc.salesTotal = roundTo(acc.salesTotal + amt, 2);
        }
        acc.grossTotal = roundTo(acc.grossTotal + amt, 2);
        acc.gstTotal = roundTo(acc.gstTotal + gst, 2);
        acc.discountTotal = roundTo(acc.discountTotal + disc, 2);
        acc.cashTotal = roundTo(acc.cashTotal + cash, 2);
        acc.upiTotal = roundTo(acc.upiTotal + upi, 2);
        acc.bankTotal = roundTo(acc.bankTotal + bank, 2);
        acc.dueTotal = roundTo(acc.dueTotal + due, 2);
        if (isB2b) acc.b2bCount += 1;
        else acc.b2cCount += 1;
        return acc;
      },
      {
        count: 0,
        grossTotal: 0,
        salesTotal: 0,
        purchaseTotal: 0,
        gstTotal: 0,
        discountTotal: 0,
        cashTotal: 0,
        upiTotal: 0,
        bankTotal: 0,
        dueTotal: 0,
        b2bCount: 0,
        b2cCount: 0,
        pendingCount,
        confirmedCount,
      }
    );

    res.json({ data: { from, to, summary, invoices: rows } });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. PARTY LEDGER (CUSTOMER & SUPPLIER PROFILES — TALLY STYLE)
// ============================================================================
interface PartyOpeningRow {
  party_key: string;
  party_name: string;
  opening_amount: number;
  balance_type: 'dr' | 'cr';
  mode: 'fresh' | 'carry';
  as_of_date: string;
  notes: string | null;
}

function isIncludedByPartyOpening(dateKey: string, op: PartyOpeningRow | null | undefined): boolean {
  if (!op) return true;
  if (op.mode === 'fresh' && op.as_of_date) {
    return dateKey >= String(op.as_of_date).slice(0, 10);
  }
  return true;
}

function signedPartyOpening(op: PartyOpeningRow | null | undefined): number {
  if (!op) return 0;
  const amt = roundTo(Math.abs(Number(op.opening_amount ?? 0)), 2);
  return op.balance_type === 'cr' ? -amt : amt;
}

accountsRouter.get('/ledger', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const balanceFilter = typeof req.query.balance === 'string' ? req.query.balance : 'all';

    const [colRes, vchRes, custRes, openRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId),
      supabase
        .from('accounting_vouchers')
        .select('*')
        .eq('organization_id', orgId),
      supabase
        .from('customers')
        .select('name, phone, company_name, credit_limit')
        .eq('organization_id', orgId)
        .eq('is_archived', false),
      supabase
        .from('party_opening_balances')
        .select('*')
        .eq('organization_id', orgId),
    ]);

    const openingByKey = new Map<string, PartyOpeningRow>();
    for (const o of (openRes.data ?? []) as PartyOpeningRow[]) {
      openingByKey.set(o.party_key, o);
    }

    interface PartySummary {
      partyKey: string;
      name: string;
      phone: string;
      gstin: string | null;
      customerType: 'b2b' | 'b2c';
      companyName: string | null;
      creditLimit: number;
      totalDebit: number;
      totalCredit: number;
      netBalance: number; // +ve = Dr (Receivable), -ve = Cr (Payable)
      invoiceCount: number;
      lastDate: string | null;
    }

    const map = new Map<string, PartySummary>();
    const ensure = (phone: string | null | undefined, name: string | null | undefined): PartySummary => {
      const key = partyKeyOf(phone, name);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          partyKey: key,
          name: String(name || 'Walk-in Party').trim(),
          phone: String(phone || 'N/A').trim(),
          gstin: null,
          customerType: 'b2c',
          companyName: null,
          creditLimit: 0,
          totalDebit: 0,
          totalCredit: 0,
          netBalance: 0,
          invoiceCount: 0,
          lastDate: null,
        };
        map.set(key, entry);
      }
      return entry;
    };

    for (const c of custRes.data ?? []) {
      const p = ensure(c.phone, c.name);
      p.companyName = c.company_name ?? p.companyName;
      p.creditLimit = Number(c.credit_limit ?? 0);
    }

    for (const o of (openRes.data ?? []) as PartyOpeningRow[]) {
      let p = map.get(o.party_key);
      if (!p) {
        p = {
          partyKey: o.party_key,
          name: String(o.party_name || o.party_key).trim(),
          phone: o.party_key.startsWith('name:') ? 'N/A' : o.party_key,
          gstin: null,
          customerType: 'b2c',
          companyName: null,
          creditLimit: 0,
          totalDebit: 0,
          totalCredit: 0,
          netBalance: 0,
          invoiceCount: 0,
          lastDate: null,
        };
        map.set(o.party_key, p);
      }
      const amt = roundTo(Math.abs(Number(o.opening_amount ?? 0)), 2);
      if (o.balance_type === 'cr') p.totalCredit = roundTo(p.totalCredit + amt, 2);
      else p.totalDebit = roundTo(p.totalDebit + amt, 2);
      const od = toDateKey(o.as_of_date);
      if (!p.lastDate || od > p.lastDate) p.lastDate = od;
    }

    for (const r of colRes.data ?? []) {
      if (
        (r.sheet_mode ?? 'billing') !== 'billing' ||
        (r.invoice_status ?? 'confirmed') !== 'confirmed' ||
        !isTallyConfirmed(r)
      ) {
        continue;
      }
      const key = partyKeyOf(r.customer_phone, r.customer_name);
      const d = toDateKey(r.confirmed_at);
      const op = openingByKey.get(key);
      if (!isIncludedByPartyOpening(d, op)) continue;

      const p = ensure(r.customer_phone, r.customer_name);
      if (r.customer_gstin) {
        p.gstin = r.customer_gstin;
        p.customerType = 'b2b';
      }
      const amt = roundTo(Number(r.total_order_amount ?? 0), 2);
      const paid = roundTo(
        Number(r.amount_collected_by_salesperson ?? 0) + Number(r.customer_amount_paid_direct ?? 0),
        2
      );
      if ((r.voucher_type ?? 'sales') === 'purchase') {
        p.totalCredit = roundTo(p.totalCredit + amt, 2);
        if (paid > 0) p.totalDebit = roundTo(p.totalDebit + paid, 2);
      } else {
        p.totalDebit = roundTo(p.totalDebit + amt, 2);
        if (paid > 0) p.totalCredit = roundTo(p.totalCredit + paid, 2);
      }
      p.invoiceCount += 1;
      if (!p.lastDate || d > p.lastDate) p.lastDate = d;
    }

    for (const v of vchRes.data ?? []) {
      if (!v.party_name && !v.party_phone) continue;
      if (v.voucher_type === 'contra') continue;
      const key = partyKeyOf(v.party_phone, v.party_name);
      const d = toDateKey(v.voucher_date);
      if (!isIncludedByPartyOpening(d, openingByKey.get(key))) continue;

      const p = ensure(v.party_phone, v.party_name);
      const amt = roundTo(Number(v.amount ?? 0), 2);
      if (v.voucher_type === 'receipt') {
        p.totalCredit = roundTo(p.totalCredit + amt, 2);
      } else if (v.voucher_type === 'payment') {
        p.totalDebit = roundTo(p.totalDebit + amt, 2);
      }
      if (!p.lastDate || d > p.lastDate) p.lastDate = d;
    }

    let parties = Array.from(map.values()).map((p) => ({
      ...p,
      netBalance: roundTo(p.totalDebit - p.totalCredit, 2),
    }));

    const totals = {
      totalReceivableDr: roundTo(
        parties.filter((p) => p.netBalance > 0).reduce((s, p) => s + p.netBalance, 0),
        2
      ),
      totalPayableCr: roundTo(
        parties.filter((p) => p.netBalance < 0).reduce((s, p) => s + Math.abs(p.netBalance), 0),
        2
      ),
      partyCount: parties.length,
    };

    if (balanceFilter === 'dr') parties = parties.filter((p) => p.netBalance > 0.01);
    if (balanceFilter === 'cr') parties = parties.filter((p) => p.netBalance < -0.01);
    if (balanceFilter === 'settled') parties = parties.filter((p) => Math.abs(p.netBalance) <= 0.01);
    if (balanceFilter === 'b2b') parties = parties.filter((p) => p.customerType === 'b2b');

    if (q) {
      parties = parties.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          (p.gstin ?? '').toLowerCase().includes(q) ||
          (p.companyName ?? '').toLowerCase().includes(q)
      );
    }

    parties.sort((a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance) || (b.lastDate ?? '').localeCompare(a.lastDate ?? ''));

    res.json({ data: { totals, parties } });
  } catch (err) {
    next(err);
  }
});

accountsRouter.get('/ledger/:partyKey', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const targetKey = decodeURIComponent(String(req.params.partyKey));
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : '';
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : '';

    const [colRes, vchRes, openRes] = await Promise.all([
      supabase.from('salesperson_collections').select('*').eq('organization_id', orgId),
      supabase.from('accounting_vouchers').select('*').eq('organization_id', orgId),
      supabase
        .from('party_opening_balances')
        .select('*')
        .eq('organization_id', orgId)
        .eq('party_key', targetKey)
        .maybeSingle(),
    ]);

    const openingRow = (openRes.data ?? null) as PartyOpeningRow | null;

    const partyCols = (colRes.data ?? []).filter(
      (r) =>
        (r.sheet_mode ?? 'billing') === 'billing' &&
        (r.invoice_status ?? 'confirmed') === 'confirmed' &&
        isTallyConfirmed(r) &&
        partyKeyOf(r.customer_phone, r.customer_name) === targetKey &&
        isIncludedByPartyOpening(toDateKey(r.confirmed_at), openingRow)
    );

    const partyVchs = (vchRes.data ?? []).filter(
      (v) =>
        v.voucher_type !== 'contra' &&
        partyKeyOf(v.party_phone, v.party_name) === targetKey &&
        isIncludedByPartyOpening(toDateKey(v.voucher_date), openingRow)
    );

    interface LedgerLine {
      id: string;
      date: string;
      timestamp: string;
      particulars: string;
      voucherType: 'Sales' | 'Purchase' | 'Receipt' | 'Payment' | 'Journal';
      voucherNo: string;
      debit: number;
      credit: number;
      invoiceUrl?: string | null;
      narration?: string;
    }

    const lines: LedgerLine[] = [];

    for (const r of partyCols) {
      const d = toDateKey(r.confirmed_at);
      const amt = roundTo(Number(r.total_order_amount ?? 0), 2);
      const isPurchase = (r.voucher_type ?? 'sales') === 'purchase';
      lines.push({
        id: `inv-${r.id}`,
        date: d,
        timestamp: r.confirmed_at,
        particulars: isPurchase ? 'To Purchase A/c' : 'By Sales A/c',
        voucherType: isPurchase ? 'Purchase' : 'Sales',
        voucherNo: r.external_order_id,
        debit: isPurchase ? 0 : amt,
        credit: isPurchase ? amt : 0,
        invoiceUrl: r.invoice_url ?? null,
        narration: r.order_summary ?? '',
      });

      const paid = roundTo(
        Number(r.amount_collected_by_salesperson ?? 0) + Number(r.customer_amount_paid_direct ?? 0),
        2
      );
      if (paid > 0) {
        lines.push({
          id: `pay-${r.id}`,
          date: d,
          timestamp: r.confirmed_at,
          particulars: `Received (${String(r.payment_method ?? r.payment_mode ?? 'cash').toUpperCase()})`,
          voucherType: isPurchase ? 'Payment' : 'Receipt',
          voucherNo: `RCPT-${r.external_order_id}`,
          debit: isPurchase ? paid : 0,
          credit: isPurchase ? 0 : paid,
          invoiceUrl: r.invoice_url ?? null,
          narration: `Against invoice ${r.external_order_id}`,
        });
      }
    }

    for (const v of partyVchs) {
      const amt = roundTo(Number(v.amount ?? 0), 2);
      lines.push({
        id: `vch-${v.id}`,
        date: toDateKey(v.voucher_date),
        timestamp: v.created_at,
        particulars: `${v.category || v.voucher_type} (${String(v.account).toUpperCase()})`,
        voucherType:
          v.voucher_type === 'payment'
            ? 'Payment'
            : v.voucher_type === 'journal'
              ? 'Journal'
              : 'Receipt',
        voucherNo: v.voucher_number,
        debit: v.voucher_type === 'payment' ? amt : 0,
        credit: v.voucher_type === 'receipt' ? amt : 0,
        narration: v.narration ?? '',
      });
    }

    lines.sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));

    let openingBalance = signedPartyOpening(openingRow);
    const filtered: Array<LedgerLine & { runningBalance: number }> = [];

    for (const line of lines) {
      if (from && line.date < from) {
        openingBalance = roundTo(openingBalance + line.debit - line.credit, 2);
        continue;
      }
      if (to && line.date > to) continue;
      filtered.push({ ...line, runningBalance: 0 });
    }

    let running = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    for (const row of filtered) {
      totalDebit = roundTo(totalDebit + row.debit, 2);
      totalCredit = roundTo(totalCredit + row.credit, 2);
      running = roundTo(running + row.debit - row.credit, 2);
      row.runningBalance = running;
    }

    const sampleCol = partyCols[0];
    const sampleVch = partyVchs[0];

    res.json({
      data: {
        party: {
          partyKey: targetKey,
          name: sampleCol?.customer_name || sampleVch?.party_name || targetKey,
          phone: sampleCol?.customer_phone || sampleVch?.party_phone || 'N/A',
          gstin: partyCols.find((c) => c.customer_gstin)?.customer_gstin || null,
          address: partyCols.find((c) => c.customer_address)?.customer_address || null,
        },
        openingBalance,
        openingInfo: openingRow,
        totalDebit,
        totalCredit,
        closingBalance: running,
        entries: filtered,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Full Company Profile: ALL invoices (incl. complete measurements), transactions, payments, follow-ups & WA logs
accountsRouter.get('/ledger/:partyKey/profile', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const targetKey = decodeURIComponent(String(req.params.partyKey));

    const [colRes, vchRes, custRes, waRes, openRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .order('confirmed_at', { ascending: false }),
      supabase
        .from('accounting_vouchers')
        .select('*')
        .eq('organization_id', orgId)
        .order('voucher_date', { ascending: false }),
      supabase
        .from('customers')
        .select('*')
        .eq('organization_id', orgId)
        .eq('is_archived', false),
      supabase
        .from('whatsapp_message_logs')
        .select('*')
        .eq('organization_id', orgId)
        .order('sent_at', { ascending: false })
        .limit(200),
      supabase
        .from('party_opening_balances')
        .select('*')
        .eq('organization_id', orgId)
        .eq('party_key', targetKey)
        .maybeSingle(),
    ]);

    const openingRow = (openRes.data ?? null) as PartyOpeningRow | null;

    const invoices = (colRes.data ?? []).filter(
      (r) => partyKeyOf(r.customer_phone, r.customer_name) === targetKey
    );
    const vouchers = (vchRes.data ?? []).filter(
      (v) => v.voucher_type !== 'contra' && partyKeyOf(v.party_phone, v.party_name) === targetKey
    );
    const customer =
      (custRes.data ?? []).find((c) => partyKeyOf(c.phone, c.name) === targetKey) ?? null;

    const colIds = invoices.map((i) => i.id);
    const [fuRes, hoRes] = await Promise.all([
      colIds.length > 0
        ? supabase
            .from('salesperson_follow_ups')
            .select('*')
            .eq('organization_id', orgId)
            .in('collection_id', colIds)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] as Array<Record<string, any>> }),
      colIds.length > 0
        ? supabase
            .from('salesperson_collection_handovers')
            .select('*')
            .eq('organization_id', orgId)
            .in('collection_id', colIds)
            .order('received_at', { ascending: false })
        : Promise.resolve({ data: [] as Array<Record<string, any>> }),
    ]);

    const targetPhone = normalizePhoneKey(
      customer?.phone || invoices[0]?.customer_phone || vouchers[0]?.party_phone || ''
    );
    const waLogs =
      targetPhone.length >= 10
        ? (waRes.data ?? []).filter((w) => normalizePhoneKey(w.recipient_phone) === targetPhone)
        : [];

    // Aggregate financials & volumes
    let salesTotal = 0;
    let purchaseTotal = 0;
    let totalCash = 0;
    let totalUpi = 0;
    let totalBank = 0;
    let totalPaid = 0;
    let totalDebit =
      openingRow && openingRow.balance_type === 'dr'
        ? roundTo(Math.abs(Number(openingRow.opening_amount ?? 0)), 2)
        : 0;
    let totalCredit =
      openingRow && openingRow.balance_type === 'cr'
        ? roundTo(Math.abs(Number(openingRow.opening_amount ?? 0)), 2)
        : 0;
    let totalPieces = 0;
    let totalCft = 0;
    let totalSqft = 0;
    let confirmedCount = 0;
    let unconfirmedCount = 0;
    let measurementCount = 0;
    let overdueCount = 0;
    let overdueAmount = 0;

    const speciesSet = new Set<string>();
    const namesSet = new Set<string>();
    const addressesSet = new Set<string>();
    const vehiclesSet = new Set<string>();
    const today = new Date().toISOString().slice(0, 10);

    for (const inv of invoices) {
      if (inv.customer_name) namesSet.add(String(inv.customer_name).trim());
      if (inv.customer_address) addressesSet.add(String(inv.customer_address).trim());
      if (inv.vehicle_no) vehiclesSet.add(String(inv.vehicle_no).trim());

      const items = Array.isArray(inv.invoice_items_json) ? inv.invoice_items_json : [];
      for (const it of items) {
        const sp = String(it.sku || it.name || '')
          .replace(/^LOG-/, '')
          .split('(')[0]
          ?.trim();
        if (sp && sp !== 'TIMBER ORDER') speciesSet.add(sp);
      }

      if ((inv.sheet_mode ?? 'billing') === 'measurement') {
        measurementCount += 1;
        totalPieces = roundTo(totalPieces + Number(inv.total_pieces ?? 0), 2);
        totalCft = roundTo(totalCft + Number(inv.total_cft ?? 0), 4);
        totalSqft = roundTo(totalSqft + Number(inv.total_sqft ?? 0), 2);
        continue;
      }

      if ((inv.invoice_status ?? 'confirmed') !== 'confirmed' || !isTallyConfirmed(inv)) {
        unconfirmedCount += 1;
        continue;
      }
      if (!isIncludedByPartyOpening(toDateKey(inv.confirmed_at), openingRow)) {
        continue;
      }
      confirmedCount += 1;

      const amt = roundTo(Number(inv.total_order_amount ?? 0), 2);
      const isPurchase = (inv.voucher_type ?? 'sales') === 'purchase';
      const paid = roundTo(
        Number(inv.amount_collected_by_salesperson ?? 0) +
          Number(inv.customer_amount_paid_direct ?? 0),
        2
      );
      const split = (inv.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
      const hasSplit =
        Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0) > 0;
      const cash = hasSplit ? Number(split.cash ?? 0) : Number(inv.amount_collected_by_salesperson ?? 0);
      const upi = hasSplit ? Number(split.upi ?? 0) : Number(inv.customer_amount_paid_direct ?? 0);
      const bank = hasSplit ? Number(split.bank ?? 0) : 0;

      totalCash = roundTo(totalCash + cash, 2);
      totalUpi = roundTo(totalUpi + upi, 2);
      totalBank = roundTo(totalBank + bank, 2);
      totalPaid = roundTo(totalPaid + paid, 2);
      totalPieces = roundTo(totalPieces + Number(inv.total_pieces ?? 0), 2);
      totalCft = roundTo(totalCft + Number(inv.total_cft ?? 0), 4);
      totalSqft = roundTo(totalSqft + Number(inv.total_sqft ?? 0), 2);

      if (isPurchase) {
        purchaseTotal = roundTo(purchaseTotal + amt, 2);
        totalCredit = roundTo(totalCredit + amt, 2);
        totalDebit = roundTo(totalDebit + paid, 2);
      } else {
        salesTotal = roundTo(salesTotal + amt, 2);
        totalDebit = roundTo(totalDebit + amt, 2);
        totalCredit = roundTo(totalCredit + paid, 2);
        const due = Math.max(0, roundTo(amt - paid, 2));
        if (due > 0 && inv.customer_due_date && inv.customer_due_date < today) {
          overdueCount += 1;
          overdueAmount = roundTo(overdueAmount + due, 2);
        }
      }
    }

    // Include manual vouchers in net balance & transactions
    const transactions: Array<{
      id: string;
      date: string;
      timestamp: string;
      type: string;
      voucherNo: string;
      mode: string;
      particulars: string;
      narration: string;
      debit: number;
      credit: number;
      source: string;
      invoiceId?: string | null;
      invoiceUrl?: string | null;
    }> = [];

    for (const inv of invoices) {
      if (
        (inv.sheet_mode ?? 'billing') !== 'billing' ||
        (inv.invoice_status ?? 'confirmed') !== 'confirmed' ||
        !isTallyConfirmed(inv)
      ) {
        continue;
      }
      const d = toDateKey(inv.confirmed_at);
      const isPurchase = (inv.voucher_type ?? 'sales') === 'purchase';
      const amt = roundTo(Number(inv.total_order_amount ?? 0), 2);
      transactions.push({
        id: `tx-inv-${inv.id}`,
        date: d,
        timestamp: inv.confirmed_at,
        type: isPurchase ? 'Purchase' : 'Sales',
        voucherNo: inv.external_order_id,
        mode: isPurchase ? 'BILL' : 'INV',
        particulars: isPurchase ? 'Purchase Bill' : 'Sales Invoice',
        narration: inv.order_summary ?? '',
        debit: isPurchase ? 0 : amt,
        credit: isPurchase ? amt : 0,
        source: 'calcy',
        invoiceId: inv.id,
        invoiceUrl: inv.invoice_url ?? null,
      });

      const paid = roundTo(
        Number(inv.amount_collected_by_salesperson ?? 0) +
          Number(inv.customer_amount_paid_direct ?? 0),
        2
      );
      if (paid > 0) {
        const s = (inv.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
        const splitText = [
          Number(s.cash) > 0 ? `Cash ₹${Number(s.cash).toLocaleString('en-IN')}` : '',
          Number(s.upi) > 0 ? `UPI ₹${Number(s.upi).toLocaleString('en-IN')}` : '',
          Number(s.bank) > 0 ? `Bank ₹${Number(s.bank).toLocaleString('en-IN')}` : '',
        ]
          .filter(Boolean)
          .join(' • ');
        transactions.push({
          id: `tx-pay-${inv.id}`,
          date: toDateKey(inv.updated_at || inv.confirmed_at),
          timestamp: inv.updated_at || inv.confirmed_at,
          type: isPurchase ? 'Payment' : 'Receipt',
          voucherNo: `RCPT-${inv.external_order_id}`,
          mode: String(inv.payment_method ?? inv.payment_mode ?? 'cash').toUpperCase(),
          particulars: splitText || `${isPurchase ? 'Paid' : 'Received'} (${String(inv.payment_method ?? inv.payment_mode ?? 'cash').toUpperCase()})`,
          narration: `Against ${inv.external_order_id}`,
          debit: isPurchase ? paid : 0,
          credit: isPurchase ? 0 : paid,
          source: 'calcy_payment',
          invoiceId: inv.id,
          invoiceUrl: inv.invoice_url ?? null,
        });
      }
    }

    for (const v of vouchers) {
      if (!isIncludedByPartyOpening(toDateKey(v.voucher_date), openingRow)) continue;
      const amt = roundTo(Number(v.amount ?? 0), 2);
      if (v.voucher_type === 'receipt') totalCredit = roundTo(totalCredit + amt, 2);
      if (v.voucher_type === 'payment') totalDebit = roundTo(totalDebit + amt, 2);
      transactions.push({
        id: `tx-vch-${v.id}`,
        date: toDateKey(v.voucher_date),
        timestamp: v.created_at,
        type: v.voucher_type === 'payment' ? 'Payment' : v.voucher_type === 'journal' ? 'Journal' : 'Receipt',
        voucherNo: v.voucher_number,
        mode: String(v.account ?? 'cash').toUpperCase(),
        particulars: v.category || v.voucher_type,
        narration: v.narration || (v.reference_number ? `Ref: ${v.reference_number}` : ''),
        debit: v.voucher_type === 'payment' ? amt : 0,
        credit: v.voucher_type === 'receipt' ? amt : 0,
        source: 'manual_voucher',
      });
    }

    for (const ho of hoRes.data ?? []) {
      const linked = invoices.find((i) => i.id === ho.collection_id);
      transactions.push({
        id: `tx-ho-${ho.id}`,
        date: toDateKey(ho.received_at),
        timestamp: ho.received_at,
        type: 'Handover',
        voucherNo: linked ? `HO-${linked.external_order_id}` : 'HO',
        mode: String(ho.payment_method ?? 'cash').toUpperCase(),
        particulars: `Staff Handover (${linked?.salesperson_name ?? 'Salesperson'})`,
        narration: ho.notes || (ho.reference_number ? `Ref: ${ho.reference_number}` : ''),
        debit: 0,
        credit: roundTo(Number(ho.amount ?? 0), 2),
        source: 'handover',
        invoiceId: linked?.id ?? null,
      });
    }

    transactions.sort((a, b) => b.date.localeCompare(a.date) || b.timestamp.localeCompare(a.timestamp));

    const gstin = invoices.find((i) => i.customer_gstin)?.customer_gstin ?? null;

    res.json({
      data: {
        profile: {
          partyKey: targetKey,
          name: customer?.name || invoices[0]?.customer_name || vouchers[0]?.party_name || targetKey,
          altNames: Array.from(namesSet),
          companyName: customer?.company_name || invoices.find((i) => i.customer_company)?.customer_company || null,
          phone: customer?.phone || invoices[0]?.customer_phone || vouchers[0]?.party_phone || 'N/A',
          gstin,
          customerType: gstin || invoices.some((i) => i.customer_type === 'b2b') ? 'b2b' : 'b2c',
          addresses: Array.from(addressesSet),
          creditLimit: Number(customer?.credit_limit ?? 0),
          creditTermsDays: Number(customer?.credit_terms_days ?? 0),
          species: Array.from(speciesSet),
          vehicles: Array.from(vehiclesSet),
        },
        summary: {
          salesTotal,
          purchaseTotal,
          totalPaid,
          cashTotal: totalCash,
          upiTotal: totalUpi,
          bankTotal: totalBank,
          totalDebit,
          totalCredit,
          netBalance: roundTo(totalDebit - totalCredit, 2),
          openingBalanceInfo: openingRow,
          confirmedCount,
          unconfirmedCount,
          measurementCount,
          overdueCount,
          overdueAmount,
          totalPieces,
          totalCft,
          totalSqft,
          totalInvoices: invoices.length,
        },
        invoices,
        transactions,
        followUps: fuRes.data ?? [],
        whatsappLogs: waLogs,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Single full invoice record for dedicated /accounts/invoices/:id page
accountsRouter.get('/invoices/:id', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const invoiceId = String(req.params.id);

    const { data, error } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', orgId)
      .eq('id', invoiceId)
      .maybeSingle();

    if (error || !data) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
    }

    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Update quotation price, payment mode (full/advance/credit), method (cash/upi/bank/split) & split amounts
const UpdateInvoicePaymentSchema = z.object({
  payment_mode: z.enum(['full', 'advance', 'credit']),
  payment_method: z.enum(['cash', 'upi', 'bank', 'split']),
  payment_split: z.object({
    cash: z.coerce.number().min(0).default(0),
    upi: z.coerce.number().min(0).default(0),
    bank: z.coerce.number().min(0).default(0),
  }),
  total_order_amount: z.coerce.number().min(0).optional(),
  discount_amount: z.coerce.number().min(0).optional(),
  is_confirmed: z.boolean().optional(),
  upi_reference: z.string().max(120).optional().nullable(),
  customer_due_date: z.string().optional().nullable(),
  payment_note: z.string().max(500).optional().nullable(),
});

accountsRouter.patch(
  '/invoices/:id/update-payment',
  validateBody(UpdateInvoicePaymentSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const invoiceId = String(req.params.id);
      const body = req.body as z.infer<typeof UpdateInvoicePaymentSchema>;

      const { data: existing, error: fetchErr } = await supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .eq('id', invoiceId)
        .maybeSingle();

      if (fetchErr || !existing) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
      }

      const nextTotal =
        body.total_order_amount !== undefined
          ? roundTo(body.total_order_amount, 2)
          : roundTo(Number(existing.total_order_amount ?? 0), 2);
      const nextDiscount =
        body.discount_amount !== undefined
          ? roundTo(body.discount_amount, 2)
          : roundTo(Number(existing.discount_amount ?? 0), 2);

      let cash = roundTo(body.payment_split.cash, 2);
      let upi = roundTo(body.payment_split.upi, 2);
      let bank = roundTo(body.payment_split.bank, 2);

      if (body.payment_mode === 'credit') {
        cash = 0;
        upi = 0;
        bank = 0;
      } else if (body.payment_mode === 'full' && body.payment_method !== 'split') {
        cash = body.payment_method === 'cash' ? nextTotal : 0;
        upi = body.payment_method === 'upi' ? nextTotal : 0;
        bank = body.payment_method === 'bank' ? nextTotal : 0;
      } else if (body.payment_method === 'cash') {
        upi = 0;
        bank = 0;
      } else if (body.payment_method === 'upi') {
        cash = 0;
        bank = 0;
      } else if (body.payment_method === 'bank') {
        cash = 0;
        upi = 0;
      }

      const directReceipt = roundTo(upi + bank, 2);
      const totalPaid = roundTo(cash + directReceipt, 2);
      const handedOver = Number(existing.amount_handed_over ?? 0);
      const nextStatus =
        cash <= handedOver
          ? 'settled'
          : handedOver > 0
            ? 'partially_settled'
            : 'pending_handover';

      const splitSummary = [
        cash > 0 ? `Cash ₹${cash.toLocaleString('en-IN')}` : '',
        upi > 0 ? `UPI ₹${upi.toLocaleString('en-IN')}` : '',
        bank > 0 ? `Bank ₹${bank.toLocaleString('en-IN')}` : '',
      ]
        .filter(Boolean)
        .join(' • ');

      const autoNote =
        body.payment_mode === 'credit'
          ? 'Credit (Pay Later)'
          : body.payment_method === 'split'
            ? `Split: ${splitSummary || '₹0'}`
            : `Paid by ${body.payment_method.toUpperCase()}${totalPaid > 0 ? ` ₹${totalPaid.toLocaleString('en-IN')}` : ''}`;

      const finalNote = body.payment_note?.trim() || autoNote;
      const dbPayMode =
        body.payment_mode === 'credit'
          ? 'credit'
          : body.payment_method === 'split'
            ? 'split'
            : body.payment_method === 'upi' || body.payment_method === 'bank'
              ? 'upi'
              : 'cash';

      const updatePayload: Record<string, unknown> = {
        total_order_amount: nextTotal,
        discount_amount: nextDiscount,
        amount_collected_by_salesperson: cash,
        cash_collected_by_salesperson: cash,
        customer_amount_paid_direct: directReceipt,
        direct_receipt_amount: directReceipt,
        payment_split: { cash, upi, bank },
        payment_method: body.payment_method,
        payment_mode: dbPayMode,
        collection_mode:
          body.payment_method === 'bank'
            ? 'bank_transfer'
            : body.payment_method === 'upi'
              ? 'upi'
              : 'cash',
        status: nextStatus,
        accounts_decision_notes: finalNote,
        updated_at: new Date().toISOString(),
      };

      if (body.is_confirmed !== undefined) {
        updatePayload.invoice_status = body.is_confirmed ? 'confirmed' : 'unconfirmed';
      }
      if (body.upi_reference !== undefined) {
        updatePayload.upi_reference = body.upi_reference?.trim() || null;
      }
      if (body.customer_due_date !== undefined) {
        updatePayload.customer_due_date = body.customer_due_date || null;
      }

      const { data: updated, error } = await supabase
        .from('salesperson_collections')
        .update(updatePayload)
        .eq('id', invoiceId)
        .eq('organization_id', orgId)
        .select('*')
        .single();

      if (error || !updated) {
        throw new AppError(400, 'INVOICE_PAYMENT_UPDATE_FAILED', error?.message ?? 'Update failed');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'invoice.payment_updated',
        entity_type: 'salesperson_collections',
        entity_id: invoiceId,
        before_state: {
          total_order_amount: existing.total_order_amount,
          payment_method: existing.payment_method,
          payment_split: existing.payment_split,
        },
        after_state: {
          total_order_amount: updated.total_order_amount,
          payment_method: updated.payment_method,
          payment_split: updated.payment_split,
          payment_mode: body.payment_mode,
        },
      });

      const [pushResult] = await Promise.all([
        calcySyncService.pushPaymentToCalcy({
          ...updated,
          calcy_payment_mode: body.payment_mode,
        }),
        calcySyncService.recalculateCustomerBalances(orgId),
      ]);

      res.json({ data: updated, calcyPush: pushResult });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// CONFIRM / UNCONFIRM TO TALLY (Maker-Checker Gate from Daily Invoices)
// ============================================================================
const ConfirmToTallySchema = z.object({
  total_order_amount: z.number().min(0).optional(),
  discount_amount: z.number().min(0).optional(),
  cash: z.number().min(0).default(0),
  upi: z.number().min(0).default(0),
  bank: z.number().min(0).default(0),
  voucher_type: z.enum(['sales', 'purchase']).optional(),
  customer_gstin: z.string().max(20).optional().nullable(),
  upi_reference: z.string().max(120).optional().nullable(),
  customer_due_date: z.string().optional().nullable(),
  tally_notes: z.string().max(500).optional().nullable(),
  confirmed_date: z.string().optional(),
});

accountsRouter.post(
  '/invoices/:id/confirm-tally',
  validateBody(ConfirmToTallySchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const invoiceId = String(req.params.id);
      const body = req.body as z.infer<typeof ConfirmToTallySchema>;

      const { data: existing, error: fetchErr } = await supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .eq('id', invoiceId)
        .maybeSingle();

      if (fetchErr || !existing) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
      }

      const nextTotal =
        body.total_order_amount !== undefined
          ? roundTo(body.total_order_amount, 2)
          : roundTo(Number(existing.total_order_amount ?? 0), 2);
      const nextDiscount =
        body.discount_amount !== undefined
          ? roundTo(body.discount_amount, 2)
          : roundTo(Number(existing.discount_amount ?? 0), 2);
      const cash = roundTo(body.cash, 2);
      const upi = roundTo(body.upi, 2);
      const bank = roundTo(body.bank, 2);
      const directReceipt = roundTo(upi + bank, 2);
      const totalPaid = roundTo(cash + directReceipt, 2);

      const nonZero = [cash > 0 ? 'cash' : null, upi > 0 ? 'upi' : null, bank > 0 ? 'bank' : null].filter(
        Boolean
      ) as Array<'cash' | 'upi' | 'bank'>;
      const payMethod: 'cash' | 'upi' | 'bank' | 'split' =
        nonZero.length > 1 ? 'split' : nonZero[0] ?? 'cash';
      const calcyPayMode: 'full' | 'advance' | 'credit' =
        totalPaid <= 0 ? 'credit' : nextTotal > 0 && totalPaid >= nextTotal ? 'full' : 'advance';
      const dbPayMode =
        totalPaid <= 0
          ? 'credit'
          : payMethod === 'split'
            ? 'split'
            : payMethod === 'upi' || payMethod === 'bank'
              ? 'upi'
              : 'cash';

      const handedOver = Number(existing.amount_handed_over ?? 0);
      const nextStatus =
        cash <= handedOver
          ? 'settled'
          : handedOver > 0
            ? 'partially_settled'
            : 'pending_handover';

      const updatePayload: Record<string, unknown> = {
        total_order_amount: nextTotal,
        discount_amount: nextDiscount,
        amount_collected_by_salesperson: cash,
        cash_collected_by_salesperson: cash,
        customer_amount_paid_direct: directReceipt,
        direct_receipt_amount: directReceipt,
        payment_split: { cash, upi, bank },
        payment_method: payMethod,
        payment_mode: dbPayMode,
        collection_mode:
          payMethod === 'bank' ? 'bank_transfer' : payMethod === 'upi' ? 'upi' : 'cash',
        invoice_status: 'confirmed',
        status: nextStatus,
        tally_confirmed: true,
        tally_confirmed_at: new Date().toISOString(),
        tally_confirmed_by: req.auth!.userId,
        tally_notes: body.tally_notes?.trim() || null,
        accounts_decision_notes:
          body.tally_notes?.trim() || existing.accounts_decision_notes || 'Confirmed to Tally',
        updated_at: new Date().toISOString(),
      };

      if (body.voucher_type) updatePayload.voucher_type = body.voucher_type;
      if (body.customer_gstin !== undefined) {
        const cleanGstin = body.customer_gstin?.trim().toUpperCase() || null;
        updatePayload.customer_gstin = cleanGstin;
        updatePayload.customer_type = cleanGstin ? 'b2b' : 'b2c';
      }
      if (body.upi_reference !== undefined) {
        updatePayload.upi_reference = body.upi_reference?.trim() || null;
      }
      if (body.customer_due_date !== undefined) {
        updatePayload.customer_due_date = body.customer_due_date || null;
      }
      if (body.confirmed_date && /^\d{4}-\d{2}-\d{2}$/.test(body.confirmed_date)) {
        const oldTime = String(existing.confirmed_at || '').slice(10) || 'T06:00:00.000Z';
        updatePayload.confirmed_at = `${body.confirmed_date}${oldTime}`;
      }

      const { data: updated, error } = await supabase
        .from('salesperson_collections')
        .update(updatePayload)
        .eq('id', invoiceId)
        .eq('organization_id', orgId)
        .select('*')
        .single();

      if (error || !updated) {
        throw new AppError(400, 'CONFIRM_TALLY_FAILED', error?.message ?? 'Failed to confirm');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'invoice.confirmed_to_tally',
        entity_type: 'salesperson_collections',
        entity_id: invoiceId,
        after_state: {
          external_order_id: updated.external_order_id,
          total_order_amount: updated.total_order_amount,
          payment_split: updated.payment_split,
          tally_confirmed: true,
        },
      });

      const [pushResult] = await Promise.all([
        calcySyncService.pushPaymentToCalcy({
          ...updated,
          calcy_payment_mode: calcyPayMode,
        }),
        calcySyncService.recalculateCustomerBalances(orgId),
      ]);

      res.json({ data: updated, calcyPush: pushResult });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post('/invoices/:id/unconfirm-tally', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const invoiceId = String(req.params.id);

    const { data: updated, error } = await supabase
      .from('salesperson_collections')
      .update({
        tally_confirmed: false,
        tally_confirmed_at: null,
        tally_confirmed_by: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invoiceId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error || !updated) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', error?.message ?? 'Invoice not found');
    }

    await supabase.from('audit_logs').insert({
      organization_id: orgId,
      actor_id: req.auth!.userId,
      action: 'invoice.unconfirmed_from_tally',
      entity_type: 'salesperson_collections',
      entity_id: invoiceId,
      after_state: { external_order_id: updated.external_order_id, tally_confirmed: false },
    });

    await calcySyncService.recalculateCustomerBalances(orgId);
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Image & Document Attachments for Invoices (stored in Supabase Storage bucket: invoice-attachments)
const ATTACHMENTS_BUCKET = 'invoice-attachments';

accountsRouter.get('/invoices/:id/attachments', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const invoiceId = String(req.params.id);

    const { data, error } = await supabase
      .from('attachments')
      .select('*')
      .eq('organization_id', orgId)
      .eq('entity_type', 'invoice')
      .eq('entity_id', invoiceId)
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'ATTACHMENTS_FETCH_FAILED', error.message);

    const list = (data ?? []).map((row) => {
      const pub = supabase.storage
        .from(row.storage_bucket || ATTACHMENTS_BUCKET)
        .getPublicUrl(row.storage_path);
      return { ...row, public_url: pub.data.publicUrl };
    });

    res.json({ data: list });
  } catch (err) {
    next(err);
  }
});

const UploadAttachmentSchema = z.object({
  file_name: z.string().min(1).max(200),
  mime_type: z.string().min(1).max(120),
  data_base64: z.string().min(10),
});

accountsRouter.post(
  '/invoices/:id/attachments',
  validateBody(UploadAttachmentSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const invoiceId = String(req.params.id);
      const body = req.body as z.infer<typeof UploadAttachmentSchema>;

      const cleanBase64 = body.data_base64.includes(',')
        ? body.data_base64.split(',')[1]!
        : body.data_base64;
      const buffer = Buffer.from(cleanBase64, 'base64');

      if (buffer.byteLength > 10 * 1024 * 1024) {
        throw new AppError(400, 'FILE_TOO_LARGE', 'Image/file must be smaller than 10 MB');
      }

      const safeName = body.file_name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${orgId}/${invoiceId}/${Date.now()}-${safeName}`;

      const { error: upErr } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(storagePath, buffer, {
          contentType: body.mime_type,
          upsert: false,
        });

      if (upErr) {
        throw new AppError(400, 'UPLOAD_FAILED', upErr.message);
      }

      const { data: row, error: dbErr } = await supabase
        .from('attachments')
        .insert({
          organization_id: orgId,
          entity_type: 'invoice',
          entity_id: invoiceId,
          file_name: body.file_name,
          storage_bucket: ATTACHMENTS_BUCKET,
          storage_path: storagePath,
          mime_type: body.mime_type,
          file_size_bytes: buffer.byteLength,
          uploaded_by: req.auth!.userId,
        })
        .select('*')
        .single();

      if (dbErr || !row) {
        throw new AppError(400, 'ATTACHMENT_SAVE_FAILED', dbErr?.message ?? 'Failed to save record');
      }

      const pub = supabase.storage.from(ATTACHMENTS_BUCKET).getPublicUrl(storagePath);
      res.status(201).json({ data: { ...row, public_url: pub.data.publicUrl } });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.delete('/invoices/:id/attachments/:attachmentId', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const attachmentId = String(req.params.attachmentId);

    const { data: row } = await supabase
      .from('attachments')
      .select('*')
      .eq('id', attachmentId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!row) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');

    await supabase.storage
      .from(row.storage_bucket || ATTACHMENTS_BUCKET)
      .remove([row.storage_path])
      .catch(() => {});

    await supabase.from('attachments').delete().eq('id', attachmentId).eq('organization_id', orgId);

    res.json({ data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 3. FOLLOW-UP QUEUE (DUE RECOVERY)
// ============================================================================
accountsRouter.get('/followups', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const tab = typeof req.query.tab === 'string' ? req.query.tab : 'all';
    const today = new Date().toISOString().slice(0, 10);
    const in7Days = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

    const [colRes, fuRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .order('customer_due_date', { ascending: true, nullsFirst: false }),
      supabase
        .from('salesperson_follow_ups')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false }),
    ]);

    const fuMap = new Map<string, Array<Record<string, any>>>();
    for (const f of fuRes.data ?? []) {
      const list = fuMap.get(f.collection_id) ?? [];
      list.push(f);
      fuMap.set(f.collection_id, list);
    }

    const pendingItems = (colRes.data ?? [])
      .filter(
        (c) =>
          (c.voucher_type ?? 'sales') === 'sales' &&
          (c.sheet_mode ?? 'billing') === 'billing' &&
          (c.invoice_status ?? 'confirmed') === 'confirmed' &&
          isTallyConfirmed(c)
      )
      .map((c) => {
        const total = roundTo(Number(c.total_order_amount ?? 0), 2);
        const paid = roundTo(
          Number(c.amount_collected_by_salesperson ?? 0) + Number(c.customer_amount_paid_direct ?? 0),
          2
        );
        const due = Math.max(0, roundTo(total - paid, 2));
        const refDate = c.customer_due_date || toDateKey(c.confirmed_at);
        const agingDays = Math.max(0, Math.floor((Date.now() - new Date(refDate).getTime()) / 86_400_000));
        const followUps = fuMap.get(c.id) ?? [];
        const isOverdue = due > 0 && Boolean(c.customer_due_date ? c.customer_due_date < today : agingDays > 7);
        const isDueToday = due > 0 && c.customer_due_date === today;
        const isUpcoming = due > 0 && Boolean(c.customer_due_date && c.customer_due_date > today && c.customer_due_date <= in7Days);
        return {
          ...c,
          total,
          paid,
          due,
          agingDays,
          isOverdue,
          isDueToday,
          isUpcoming,
          followUps,
          lastFollowUp: followUps[0] ?? null,
        };
      })
      .filter((c) => c.due > 0);

    const kpis = {
      totalPendingDue: roundTo(pendingItems.reduce((s, c) => s + c.due, 0), 2),
      overdueAmount: roundTo(pendingItems.filter((c) => c.isOverdue).reduce((s, c) => s + c.due, 0), 2),
      overdueCount: pendingItems.filter((c) => c.isOverdue).length,
      dueTodayCount: pendingItems.filter((c) => c.isDueToday).length,
      upcomingCount: pendingItems.filter((c) => c.isUpcoming).length,
      totalCount: pendingItems.length,
    };

    const items = pendingItems.filter((c) => {
      if (tab === 'overdue') return c.isOverdue;
      if (tab === 'today') return c.isDueToday;
      if (tab === 'upcoming') return c.isUpcoming;
      if (tab === 'followed') return c.followUps.length > 0;
      return true;
    });

    res.json({ data: { kpis, items } });
  } catch (err) {
    next(err);
  }
});

const FollowUpLogSchema = z.object({
  channel: z.enum(['call', 'whatsapp', 'meeting', 'reminder']).default('call'),
  notes: z.string().min(2).max(1000),
  promise_date: z.string().optional().nullable(),
  auto_remind_customer: z.boolean().optional(),
});

accountsRouter.post('/followups/:collectionId', validateBody(FollowUpLogSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const collectionId = String(req.params.collectionId);
    const body = req.body as z.infer<typeof FollowUpLogSchema>;

    const { data: fu, error } = await supabase
      .from('salesperson_follow_ups')
      .insert({
        organization_id: orgId,
        collection_id: collectionId,
        channel: body.channel,
        due_at: body.promise_date ? `${body.promise_date}T10:00:00.000Z` : null,
        notes: body.notes,
        logged_by: req.auth!.userId,
      })
      .select('*')
      .single();

    if (error) throw new AppError(400, 'FOLLOWUP_FAILED', error.message);

    if (body.promise_date !== undefined || body.auto_remind_customer !== undefined) {
      await supabase
        .from('salesperson_collections')
        .update({
          ...(body.promise_date !== undefined ? { customer_due_date: body.promise_date || null } : {}),
          ...(body.auto_remind_customer !== undefined ? { auto_remind_customer: body.auto_remind_customer } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', collectionId)
        .eq('organization_id', orgId);
    }

    res.status(201).json({ data: fu });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 4. TALLY-STYLE CASHBOOK (CASH / UPI / BANK)
// ============================================================================
accountsRouter.get('/cashbook', async (req, res, next) => {
  try {
    const orgId = req.auth!.organizationId;
    const rawAcc = String(req.query.account ?? 'cash').toLowerCase();
    const accountFilter: BookAccount | 'all' =
      rawAcc === 'upi' || rawAcc === 'bank' || rawAcc === 'all' ? rawAcc : 'cash';

    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 7)}-01`;
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : monthStart;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : today;

    const supabase = getSupabaseAdmin();
    const [{ entries, openingRows }, colRes] = await Promise.all([
      loadCashbookEntries(orgId, accountFilter),
      supabase
        .from('salesperson_collections')
        .select(
          'id, external_order_id, customer_name, customer_phone, voucher_type, sheet_mode, invoice_status, tally_confirmed, total_order_amount, amount_collected_by_salesperson, customer_amount_paid_direct, payment_split, payment_method, confirmed_at, invoice_url'
        )
        .eq('organization_id', orgId),
    ]);

    // Base opening balance from accounting_opening_balances
    const relevantOpenings = openingRows.filter((o) =>
      accountFilter === 'all' ? true : o.account === accountFilter
    );
    let openingBalance = roundTo(
      relevantOpenings.reduce((sum, o) => sum + o.opening_amount, 0),
      2
    );

    const openingDateByAccount = new Map<BookAccount, string>();
    for (const o of relevantOpenings) {
      openingDateByAccount.set(o.account, o.as_of_date);
    }

    const periodEntries: CashbookEntry[] = [];

    for (const e of entries) {
      // Check each entry against its OWN account's opening balance start date
      // so setting Cash to start fresh on today doesn't roll in previous days!
      const accStartDate = openingDateByAccount.get(e.account) ?? '1970-01-01';
      if (e.date < accStartDate) continue;
      if (e.date < from) {
        openingBalance = roundTo(openingBalance + e.debit - e.credit, 2);
      } else if (e.date <= to) {
        periodEntries.push({ ...e });
      }
    }

    let running = openingBalance;
    let totalReceipts = 0;
    let totalPayments = 0;
    for (const e of periodEntries) {
      totalReceipts = roundTo(totalReceipts + e.debit, 2);
      totalPayments = roundTo(totalPayments + e.credit, 2);
      running = roundTo(running + e.debit - e.credit, 2);
      e.runningBalance = running;
    }

    // Credit & Partial-paid invoices created in [from, to] (only Tally-confirmed!)
    const creditInvoices = (colRes.data ?? [])
      .filter((c) => {
        if ((c.sheet_mode ?? 'billing') !== 'billing') return false;
        if (!isTallyConfirmed(c)) return false;
        const d = toDateKey(c.confirmed_at);
        if (d < from || d > to) return false;
        const total = Number(c.total_order_amount ?? 0);
        const paid =
          Number(c.amount_collected_by_salesperson ?? 0) +
          Number(c.customer_amount_paid_direct ?? 0);
        return total > 0 && paid < total;
      })
      .map((c) => {
        const total = roundTo(Number(c.total_order_amount ?? 0), 2);
        const cashPaid = roundTo(Number(c.amount_collected_by_salesperson ?? 0), 2);
        const directPaid = roundTo(Number(c.customer_amount_paid_direct ?? 0), 2);
        const paid = roundTo(cashPaid + directPaid, 2);
        return {
          id: c.id,
          date: toDateKey(c.confirmed_at),
          external_order_id: c.external_order_id,
          customer_name: c.customer_name,
          customer_phone: c.customer_phone,
          voucher_type: c.voucher_type ?? 'sales',
          invoice_status: c.invoice_status ?? 'confirmed',
          payment_method: c.payment_method ?? 'credit',
          total,
          cashPaid,
          directPaid,
          paid,
          due: Math.max(0, roundTo(total - paid, 2)),
          invoice_url: c.invoice_url ?? null,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.due - a.due);

    const creditSummary = {
      count: creditInvoices.length,
      totalBillValue: roundTo(creditInvoices.reduce((sum, r) => sum + r.total, 0), 2),
      totalAdvancePaid: roundTo(creditInvoices.reduce((sum, r) => sum + r.paid, 0), 2),
      totalCreditDue: roundTo(creditInvoices.reduce((sum, r) => sum + r.due, 0), 2),
    };

    res.json({
      data: {
        account: accountFilter,
        from,
        to,
        openingBalance,
        totalReceipts,
        totalPayments,
        closingBalance: running,
        openingRows,
        entries: periodEntries,
        creditInvoices,
        creditSummary,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5. TALLY-STYLE DAYBOOK
// ============================================================================
accountsRouter.get('/daybook', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const today = new Date().toISOString().slice(0, 10);
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : today;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : from;
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';
    const accountFilter = typeof req.query.account === 'string' ? req.query.account : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const [{ entries: cashEntries }, colRes] = await Promise.all([
      loadCashbookEntries(orgId, 'all'),
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId),
    ]);

    const daybook: DaybookEntry[] = [];
    const sameDayInvoiceKeys = new Set<string>();
    const isPaymentSpecificFilter =
      typeFilter === 'receipt' ||
      typeFilter === 'payment' ||
      accountFilter === 'cash' ||
      accountFilter === 'upi' ||
      accountFilter === 'bank';

    // Track real money-in / money-out totals from Cashbook (never double-counted!)
    let cashbookReceiptTotal = 0;
    let cashbookPaymentTotal = 0;
    for (const e of cashEntries) {
      if (e.date < from || e.date > to) continue;
      if (accountFilter !== 'all' && e.account !== accountFilter) continue;
      if (e.voucherType === 'receipt') {
        cashbookReceiptTotal = roundTo(cashbookReceiptTotal + e.debit, 2);
      } else if (e.voucherType === 'payment') {
        cashbookPaymentTotal = roundTo(cashbookPaymentTotal + e.credit, 2);
      }
    }

    // Add confirmed Sales & Purchase vouchers from Calcy with inline payment mode breakdown
    // ONLY invoices explicitly confirmed to Tally enter Daybook!
    for (const c of colRes.data ?? []) {
      if (
        (c.sheet_mode ?? 'billing') !== 'billing' ||
        (c.invoice_status ?? 'confirmed') !== 'confirmed' ||
        !isTallyConfirmed(c)
      ) {
        continue;
      }
      const d = toDateKey(c.confirmed_at);
      if (d < from || d > to) continue;
      sameDayInvoiceKeys.add(`${c.id}::${d}`);

      const isPurchase = (c.voucher_type ?? 'sales') === 'purchase';
      const amt = roundTo(Number(c.total_order_amount ?? 0), 2);
      const split = (c.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
      const hasSplit =
        Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0) > 0;
      const cashAmt = hasSplit
        ? roundTo(Number(split.cash ?? 0), 2)
        : roundTo(Number(c.amount_collected_by_salesperson ?? 0), 2);
      const upiAmt = hasSplit
        ? roundTo(Number(split.upi ?? 0), 2)
        : String(c.payment_method ?? '').toLowerCase() === 'bank'
          ? 0
          : roundTo(Number(c.customer_amount_paid_direct ?? 0), 2);
      const bankAmt = hasSplit
        ? roundTo(Number(split.bank ?? 0), 2)
        : String(c.payment_method ?? '').toLowerCase() === 'bank'
          ? roundTo(Number(c.customer_amount_paid_direct ?? 0), 2)
          : 0;
      const paidTotal = roundTo(cashAmt + upiAmt + bankAmt, 2);
      const payParts = [
        cashAmt > 0 ? `Cash ₹${cashAmt.toLocaleString('en-IN')}` : '',
        upiAmt > 0 ? `UPI ₹${upiAmt.toLocaleString('en-IN')}` : '',
        bankAmt > 0 ? `Bank ₹${bankAmt.toLocaleString('en-IN')}` : '',
      ].filter(Boolean);
      const payDate = toDateKey(c.last_pushed_to_calci_at || c.confirmed_at);
      const accountLabel =
        payDate === d && paidTotal > 0
          ? `${isPurchase ? 'PURCHASE' : 'SALES'} • ${payParts.join(' + ')}${
              amt > 0 && paidTotal < amt ? ' (Adv)' : ' (Paid)'
            }`
          : isPurchase
            ? 'PURCHASE A/C'
            : 'SALES A/C • Credit';

      daybook.push({
        id: `inv-${c.id}`,
        date: d,
        timestamp: c.confirmed_at,
        voucherNo: c.external_order_id,
        voucherType: isPurchase ? 'purchase' : 'sales',
        partyName: c.customer_name || 'Walk-in Customer',
        partyPhone: c.customer_phone ?? null,
        accountLabel,
        account: paidTotal > 0 && payDate === d ? 'mixed' : 'credit',
        narration: c.order_summary || (isPurchase ? 'Purchase bill' : 'Sales invoice'),
        debit: isPurchase ? 0 : amt,
        credit: isPurchase ? amt : 0,
        referenceNumber: c.customer_gstin ?? null,
        source: 'calcy',
        editable: false,
        invoiceUrl: c.invoice_url ?? null,
        collectionId: c.id,
      });
    }

    // Add Cashbook payment/receipt/contra/journal rows.
    // Skip same-day Calcy payment legs already folded into their invoice row above
    // (unless the user explicitly filtered by Receipt / Payment / Cash / UPI / Bank).
    for (const e of cashEntries) {
      if (e.date < from || e.date > to) continue;
      if (
        !isPaymentSpecificFilter &&
        e.source === 'calcy_direct' &&
        e.collectionId &&
        sameDayInvoiceKeys.has(`${e.collectionId}::${e.date}`)
      ) {
        continue;
      }
      daybook.push({
        id: e.id,
        date: e.date,
        timestamp: e.timestamp,
        voucherNo: e.voucherNo,
        voucherType: e.voucherType,
        partyName: e.particulars,
        partyPhone: null,
        accountLabel:
          e.voucherType === 'contra' && e.counterAccount
            ? `${e.account.toUpperCase()} → ${e.counterAccount.toUpperCase()}`
            : e.account.toUpperCase(),
        account: e.account,
        narration: e.narration || e.category,
        debit: e.debit,
        credit: e.credit,
        referenceNumber: e.referenceNumber,
        source: e.source === 'calcy_direct' ? 'calcy' : e.source,
        editable: e.editable,
        collectionId: e.collectionId ?? null,
        invoiceUrl: e.invoiceUrl ?? null,
      });
    }

    let filtered = daybook.filter((row) => {
      if (typeFilter !== 'all' && row.voucherType !== typeFilter) return false;
      if (accountFilter !== 'all' && row.account !== accountFilter) return false;
      if (q) {
        return (
          row.voucherNo.toLowerCase().includes(q) ||
          row.partyName.toLowerCase().includes(q) ||
          row.narration.toLowerCase().includes(q) ||
          (row.referenceNumber ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    filtered.sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));

    const totals = filtered.reduce(
      (acc, r) => {
        acc.count += 1;
        acc.totalDebit = roundTo(acc.totalDebit + r.debit, 2);
        acc.totalCredit = roundTo(acc.totalCredit + r.credit, 2);
        if (r.voucherType === 'sales') acc.salesTotal = roundTo(acc.salesTotal + r.debit, 2);
        if (r.voucherType === 'purchase') acc.purchaseTotal = roundTo(acc.purchaseTotal + r.credit, 2);
        if (r.voucherType === 'receipt') acc.receiptTotal = roundTo(acc.receiptTotal + r.debit, 2);
        if (r.voucherType === 'payment') acc.paymentTotal = roundTo(acc.paymentTotal + r.credit, 2);
        return acc;
      },
      {
        count: 0,
        totalDebit: 0,
        totalCredit: 0,
        salesTotal: 0,
        purchaseTotal: 0,
        receiptTotal: 0,
        paymentTotal: 0,
      }
    );

    // Keep KPI cards showing true total receipts/payments even when same-day legs are folded cleanly into invoice rows
    if (!isPaymentSpecificFilter && !q) {
      totals.receiptTotal = cashbookReceiptTotal;
      totals.paymentTotal = cashbookPaymentTotal;
    }

    res.json({ data: { from, to, totals, entries: filtered } });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5B. TRANSACTIONS REGISTER (Date / Payment Info / Credit / Debit)
// ============================================================================
accountsRouter.get('/transactions', async (req, res, next) => {
  try {
    const orgId = req.auth!.organizationId;
    const rawAcc = String(req.query.account ?? 'all').toLowerCase();
    const accountFilter: BookAccount | 'all' =
      rawAcc === 'cash' || rawAcc === 'upi' || rawAcc === 'bank' ? rawAcc : 'all';
    const typeFilter = String(req.query.type ?? 'all').toLowerCase();
    const direction = String(req.query.direction ?? 'all').toLowerCase();
    const periodMode = String(req.query.mode ?? 'month').toLowerCase();
    const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const monthParam = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const yearParam = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const fromParam = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toParam = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const { entries, openingRows } = await loadCashbookEntries(orgId, accountFilter);

    const yearsSet = new Set<string>([new Date().toISOString().slice(0, 4)]);
    for (const e of entries) {
      if (e.date && /^\d{4}/.test(e.date)) yearsSet.add(e.date.slice(0, 4));
    }
    const availableYears = Array.from(yearsSet).sort((a, b) => b.localeCompare(a));

    // Compute period start date so Opening Balance carries in prior entries accurately
    const periodStart =
      periodMode === 'date' && dateParam
        ? dateParam
        : periodMode === 'month' && monthParam
          ? `${monthParam}-01`
          : periodMode === 'year' && yearParam
            ? `${yearParam}-01-01`
            : periodMode === 'range' && fromParam
              ? fromParam
              : null;

    const relevantOpenings = openingRows.filter((o) =>
      accountFilter === 'all' ? true : o.account === accountFilter
    );
    const openingDateByAccount = new Map<BookAccount, string>();
    for (const o of relevantOpenings) {
      openingDateByAccount.set(o.account, o.as_of_date);
    }

    let openingBalance = roundTo(
      relevantOpenings.reduce((sum, o) => sum + o.opening_amount, 0),
      2
    );
    if (periodStart) {
      for (const e of entries) {
        const accStart = openingDateByAccount.get(e.account) ?? '1970-01-01';
        if (e.date < accStart) continue;
        if (e.date < periodStart) {
          openingBalance = roundTo(openingBalance + e.debit - e.credit, 2);
        }
      }
    }

    const filtered = entries.filter((e) => {
      if (periodMode === 'date' && dateParam && e.date !== dateParam) return false;
      if (periodMode === 'month' && monthParam && !e.date.startsWith(monthParam)) return false;
      if (periodMode === 'year' && yearParam && !e.date.startsWith(yearParam)) return false;
      if (periodMode === 'range') {
        if (fromParam && e.date < fromParam) return false;
        if (toParam && e.date > toParam) return false;
      }
      if (typeFilter !== 'all' && e.voucherType !== typeFilter) return false;
      // Bank-statement convention: Credit = Money In (e.debit), Debit = Money Out (e.credit)
      if (direction === 'credit' && e.debit <= 0) return false;
      if (direction === 'debit' && e.credit <= 0) return false;
      if (q) {
        return (
          e.particulars.toLowerCase().includes(q) ||
          e.voucherNo.toLowerCase().includes(q) ||
          e.narration.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.referenceNumber ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    // Walk chronologically (oldest -> newest) to compute exact running balance
    filtered.sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));

    let totalCredit = 0;
    let totalDebit = 0;
    let cashNet = 0;
    let upiNet = 0;
    let bankNet = 0;
    let running = openingBalance;

    const rows = filtered.map((e) => {
      const creditIn = roundTo(e.debit, 2);
      const debitOut = roundTo(e.credit, 2);
      totalCredit = roundTo(totalCredit + creditIn, 2);
      totalDebit = roundTo(totalDebit + debitOut, 2);
      const delta = roundTo(creditIn - debitOut, 2);
      running = roundTo(running + delta, 2);
      if (e.account === 'cash') cashNet = roundTo(cashNet + delta, 2);
      if (e.account === 'upi') upiNet = roundTo(upiNet + delta, 2);
      if (e.account === 'bank') bankNet = roundTo(bankNet + delta, 2);

      const linkPath = e.collectionId
        ? `/accounts/invoices/${e.collectionId}`
        : e.source === 'payout_bill'
          ? '/bills'
          : '/accounts/cashbook';

      return {
        id: e.id,
        date: e.date,
        timestamp: e.timestamp,
        voucherNo: e.voucherNo,
        voucherType: e.voucherType,
        account: e.account,
        partyName: e.particulars,
        category: e.category,
        narration: e.narration,
        referenceNumber: e.referenceNumber,
        source: e.source,
        collectionId: e.collectionId ?? null,
        invoiceUrl: e.invoiceUrl ?? null,
        linkPath,
        debit: debitOut,
        credit: creditIn,
        runningBalance: running,
      };
    });

    // Display latest first while keeping each row's exact running balance
    rows.reverse();

    const closingBalance = running;

    res.json({
      data: {
        availableYears,
        totals: {
          count: rows.length,
          openingBalance,
          totalDebit,
          totalCredit,
          netFlow: roundTo(totalCredit - totalDebit, 2),
          closingBalance,
          cashNet,
          upiNet,
          bankNet,
        },
        transactions: rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 6. VOUCHERS CRUD (F4 CONTRA, F5 PAYMENT, F6 RECEIPT, F7 JOURNAL)
// ============================================================================
const CreateVoucherSchema = z.object({
  voucher_date: z.string().min(8).max(12),
  voucher_type: z.enum(['receipt', 'payment', 'contra', 'journal']),
  account: z.enum(['cash', 'upi', 'bank']),
  to_account: z.enum(['cash', 'upi', 'bank']).optional().nullable(),
  party_name: z.string().max(160).default(''),
  party_phone: z.string().max(40).optional().nullable(),
  category: z.string().max(120).default('General'),
  narration: z.string().max(1000).optional().nullable(),
  amount: z.coerce.number().positive(),
  reference_number: z.string().max(120).optional().nullable(),
  related_collection_id: z.string().uuid().optional().nullable(),
});

accountsRouter.post('/vouchers', validateBody(CreateVoucherSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const body = req.body as z.infer<typeof CreateVoucherSchema>;

    if (body.voucher_type === 'contra' && (!body.to_account || body.to_account === body.account)) {
      throw new AppError(400, 'INVALID_CONTRA', 'Contra transfer requires a different destination account');
    }

    const prefix =
      body.voucher_type === 'receipt'
        ? 'RCPT'
        : body.voucher_type === 'payment'
          ? 'PYMT'
          : body.voucher_type === 'contra'
            ? 'CNTR'
            : 'JRNL';
    const voucherNumber = `${prefix}-${String(Date.now()).slice(-6)}`;

    const { data: voucher, error } = await supabase
      .from('accounting_vouchers')
      .insert({
        organization_id: orgId,
        voucher_number: voucherNumber,
        voucher_date: body.voucher_date.slice(0, 10),
        voucher_type: body.voucher_type,
        account: body.account,
        to_account: body.voucher_type === 'contra' ? body.to_account : null,
        party_name: body.party_name.trim(),
        party_phone: body.party_phone?.trim() || null,
        category: body.category.trim() || 'General',
        narration: body.narration?.trim() || null,
        amount: roundTo(body.amount, 2),
        reference_number: body.reference_number?.trim() || null,
        related_collection_id: body.related_collection_id || null,
        source: 'manual',
        created_by: req.auth!.userId,
      })
      .select('*')
      .single();

    if (error || !voucher) {
      throw new AppError(400, 'VOUCHER_CREATE_FAILED', error?.message ?? 'Failed to save voucher');
    }

    // If receipt is linked to an invoice, update its paid total and push back to Calcy
    if (body.voucher_type === 'receipt' && body.related_collection_id) {
      const { data: col } = await supabase
        .from('salesperson_collections')
        .select('*')
        .eq('id', body.related_collection_id)
        .eq('organization_id', orgId)
        .maybeSingle();

      if (col) {
        const nextDirect = roundTo(Number(col.customer_amount_paid_direct ?? 0) + Number(body.amount), 2);
        const { data: updatedCol } = await supabase
          .from('salesperson_collections')
          .update({
            customer_amount_paid_direct: nextDirect,
            updated_at: new Date().toISOString(),
          })
          .eq('id', col.id)
          .select('*')
          .single();

        if (updatedCol) {
          void calcySyncService.pushPaymentToCalcy(updatedCol).catch(() => {});
          void calcySyncService.recalculateCustomerBalances(orgId).catch(() => {});
        }
      }
    }

    await supabase.from('audit_logs').insert({
      organization_id: orgId,
      actor_id: req.auth!.userId,
      action: `accounting.voucher_${body.voucher_type}`,
      entity_type: 'accounting_vouchers',
      entity_id: voucher.id,
      after_state: { voucher_number: voucherNumber, amount: voucher.amount, account: voucher.account },
    });

    res.status(201).json({ data: voucher });
  } catch (err) {
    next(err);
  }
});

accountsRouter.delete('/vouchers/:id', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const id = String(req.params.id).replace(/^vch-/, '').replace(/-(in|out)$/, '');

    const { error } = await supabase
      .from('accounting_vouchers')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) throw new AppError(400, 'VOUCHER_DELETE_FAILED', error.message);

    res.json({ data: { deleted: true, id } });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 7. OPENING BALANCES
// ============================================================================
const OpeningBalanceSchema = z.object({
  account: z.enum(['cash', 'upi', 'bank']),
  as_of_date: z.string().min(8).max(12),
  opening_amount: z.coerce.number(),
  notes: z.string().max(400).optional().nullable(),
});

accountsRouter.get('/opening-balances', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('accounting_opening_balances')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .order('account');

    if (error) throw new AppError(500, 'OPENING_BAL_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

accountsRouter.put('/opening-balances', validateBody(OpeningBalanceSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const body = req.body as z.infer<typeof OpeningBalanceSchema>;

    const { data, error } = await supabase
      .from('accounting_opening_balances')
      .upsert(
        {
          organization_id: orgId,
          account: body.account,
          as_of_date: body.as_of_date.slice(0, 10),
          opening_amount: roundTo(body.opening_amount, 2),
          notes: body.notes ?? null,
          updated_by: req.auth!.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'organization_id,account' }
      )
      .select('*')
      .single();

    if (error) throw new AppError(400, 'OPENING_BAL_SAVE_FAILED', error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 8. TALLY CSV IMPORT & TALLY PRIME XML EXPORT
// ============================================================================
const TallyImportSchema = z.object({
  rows: z
    .array(
      z.object({
        date: z.string(),
        voucherType: z.enum(['receipt', 'payment', 'contra', 'journal']).default('receipt'),
        account: z.enum(['cash', 'upi', 'bank']).default('cash'),
        toAccount: z.enum(['cash', 'upi', 'bank']).optional().nullable(),
        partyName: z.string().default(''),
        partyPhone: z.string().optional().nullable(),
        category: z.string().default('Tally Import'),
        narration: z.string().optional().nullable(),
        amount: z.coerce.number().positive(),
        referenceNumber: z.string().optional().nullable(),
      })
    )
    .min(1)
    .max(500),
});

accountsRouter.post('/tally-import', validateBody(TallyImportSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const { rows } = req.body as z.infer<typeof TallyImportSchema>;

    let imported = 0;
    const ts = String(Date.now()).slice(-6);
    const payload = rows.map((r, idx) => ({
      organization_id: orgId,
      voucher_number: `TLY-${ts}-${String(idx + 1).padStart(3, '0')}`,
      voucher_date: r.date.slice(0, 10),
      voucher_type: r.voucherType,
      account: r.account,
      to_account: r.voucherType === 'contra' ? r.toAccount ?? null : null,
      party_name: r.partyName.trim(),
      party_phone: r.partyPhone?.trim() || null,
      category: r.category.trim() || 'Tally Import',
      narration: r.narration?.trim() || 'Imported from Tally',
      amount: roundTo(r.amount, 2),
      reference_number: r.referenceNumber?.trim() || null,
      source: 'tally_import',
      created_by: req.auth!.userId,
    }));

    const { error } = await supabase.from('accounting_vouchers').insert(payload);
    if (error) throw new AppError(400, 'TALLY_IMPORT_FAILED', error.message);
    imported = payload.length;

    res.status(201).json({ data: { imported } });
  } catch (err) {
    next(err);
  }
});

accountsRouter.get('/export-tally-xml', async (req, res, next) => {
  try {
    const orgId = req.auth!.organizationId;
    const today = new Date().toISOString().slice(0, 10);
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : today;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : from;
    const mode = req.query.mode === 'cashbook' ? 'cashbook' : 'daybook';
    const accParam = String(req.query.account ?? 'all').toLowerCase();
    const accountFilter: BookAccount | 'all' =
      accParam === 'cash' || accParam === 'upi' || accParam === 'bank' ? accParam : 'all';

    const { entries } = await loadCashbookEntries(orgId, accountFilter);
    const inRange = entries.filter((e) => e.date >= from && e.date <= to);

    const messages = inRange
      .map((e) => {
        const vchType =
          e.voucherType === 'receipt'
            ? 'Receipt'
            : e.voucherType === 'payment'
              ? 'Payment'
              : e.voucherType === 'contra'
                ? 'Contra'
                : 'Journal';
        const amount = (e.debit > 0 ? e.debit : e.credit).toFixed(2);
        const ledgerName = e.account === 'cash' ? 'Cash' : e.account === 'upi' ? 'UPI Bank' : 'Bank Account';
        const partyLedger = e.particulars || e.category || 'Sundry Party';

        return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
  <VOUCHER VCHTYPE="${xmlEscape(vchType)}" ACTION="Create">
    <DATE>${toTallyDate(e.date)}</DATE>
    <VOUCHERTYPENAME>${xmlEscape(vchType)}</VOUCHERTYPENAME>
    <VOUCHERNUMBER>${xmlEscape(e.voucherNo)}</VOUCHERNUMBER>
    <PARTYLEDGERNAME>${xmlEscape(partyLedger)}</PARTYLEDGERNAME>
    <NARRATION>${xmlEscape(e.narration || e.category)}</NARRATION>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>${xmlEscape(ledgerName)}</LEDGERNAME>
      <ISDEEMEDPOSITIVE>${e.debit > 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
      <AMOUNT>${e.debit > 0 ? `-${amount}` : amount}</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>${xmlEscape(partyLedger)}</LEDGERNAME>
      <ISDEEMEDPOSITIVE>${e.debit > 0 ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
      <AMOUNT>${e.debit > 0 ? amount : `-${amount}`}</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
  </VOUCHER>
</TALLYMESSAGE>`;
      })
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
      </REQUESTDESC>
      <REQUESTDATA>
${messages}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="hindustan-${mode}-${from}-to-${to}.xml"`
    );
    res.send(xml);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// PER-PARTY LEDGER OPENING BALANCE (Start Fresh vs Carry Forward)
// ============================================================================
const PartyOpeningBalanceSchema = z.object({
  party_name: z.string().max(200).optional(),
  opening_amount: z.coerce.number().min(0),
  balance_type: z.enum(['dr', 'cr']),
  mode: z.enum(['fresh', 'carry']),
  as_of_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(500).optional().nullable(),
});

accountsRouter.put(
  '/ledger/:partyKey/opening-balance',
  validateBody(PartyOpeningBalanceSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const partyKey = decodeURIComponent(String(req.params.partyKey));
      const body = req.body as z.infer<typeof PartyOpeningBalanceSchema>;

      const { data, error } = await supabase
        .from('party_opening_balances')
        .upsert(
          {
            organization_id: orgId,
            party_key: partyKey,
            party_name: body.party_name?.trim() || '',
            opening_amount: roundTo(body.opening_amount, 2),
            balance_type: body.balance_type,
            mode: body.mode,
            as_of_date: body.as_of_date,
            notes: body.notes?.trim() || null,
            updated_by: req.auth!.userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'organization_id,party_key' }
        )
        .select('*')
        .single();

      if (error || !data) {
        throw new AppError(400, 'OPENING_BAL_SAVE_FAILED', error?.message ?? 'Failed to save opening balance');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'ledger.opening_balance_saved',
        entity_type: 'party_opening_balances',
        entity_id: data.id,
        after_state: {
          party_key: partyKey,
          opening_amount: data.opening_amount,
          balance_type: data.balance_type,
          mode: data.mode,
          as_of_date: data.as_of_date,
        },
      });

      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.delete('/ledger/:partyKey/opening-balance', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const partyKey = decodeURIComponent(String(req.params.partyKey));

    const { error } = await supabase
      .from('party_opening_balances')
      .delete()
      .eq('organization_id', orgId)
      .eq('party_key', partyKey);

    if (error) {
      throw new AppError(400, 'OPENING_BAL_DELETE_FAILED', error.message);
    }

    res.json({ data: { deleted: true, partyKey } });
  } catch (err) {
    next(err);
  }
});
