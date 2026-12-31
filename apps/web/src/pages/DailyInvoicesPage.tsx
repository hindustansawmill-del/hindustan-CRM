import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, getApiBase } from '@/services/api';
import { supabase } from '@/services/supabase';

interface InvoiceRow {
  id: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  customer_gstin: string | null;
  customer_type: 'b2b' | 'b2c' | null;
  salesperson_name: string;
  voucher_type: 'sales' | 'purchase' | null;
  invoice_status: 'confirmed' | 'unconfirmed' | null;
  order_summary: string | null;
  total_order_amount: number;
  gst_percent: number | null;
  gst_amount: number | null;
  discount_amount: number | null;
  amount_collected_by_salesperson: number;
  customer_amount_paid_direct: number;
  payment_split: { cash?: number; upi?: number; bank?: number } | null;
  confirmed_at: string;
  invoice_url: string | null;
  tally_confirmed?: boolean;
  tally_confirmed_at?: string | null;
  tally_notes?: string | null;
  upi_reference?: string | null;
  customer_due_date?: string | null;
  accounts_decision_notes?: string | null;
}

interface DailyInvoicesResponse {
  data: {
    from: string;
    to: string;
    summary: {
      count: number;
      grossTotal: number;
      salesTotal: number;
      purchaseTotal: number;
      gstTotal: number;
      discountTotal: number;
      cashTotal: number;
      upiTotal: number;
      bankTotal: number;
      dueTotal: number;
      b2bCount: number;
      b2cCount: number;
      pendingCount?: number;
      confirmedCount?: number;
    };
    invoices: InvoiceRow[];
  };
}

function isoDate(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function DailyInvoicesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [from, setFrom] = useState(isoDate(0));
  const [to, setTo] = useState(isoDate(0));
  const [voucher, setVoucher] = useState<'all' | 'sales' | 'purchase'>('all');
  const [b2b, setB2b] = useState<'all' | 'b2b' | 'b2c'>('all');
  const [tallyStatus, setTallyStatus] = useState<'all' | 'pending' | 'confirmed'>('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    inv: InvoiceRow;
    confirmed_date: string;
    voucher_type: 'sales' | 'purchase';
    total_order_amount: string;
    discount_amount: string;
    cash: string;
    upi: string;
    bank: string;
    customer_gstin: string;
    upi_reference: string;
    customer_due_date: string;
    tally_notes: string;
  } | null>(null);

  const invalidateAllFinancials = () => {
    qc.invalidateQueries({ queryKey: ['accounts-daily-invoices'] });
    qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
    qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
    qc.invalidateQueries({ queryKey: ['accounts-ledger'] });
    qc.invalidateQueries({ queryKey: ['accounts-ledger-detail'] });
    qc.invalidateQueries({ queryKey: ['party-full-profile'] });
    qc.invalidateQueries({ queryKey: ['accounts-followups'] });
    qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
    qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const query = useQuery({
    queryKey: ['accounts-daily-invoices', from, to, voucher, b2b, tallyStatus, search],
    queryFn: () =>
      apiFetch<DailyInvoicesResponse>(
        `/accounts/daily-invoices?from=${from}&to=${to}&voucher=${voucher}&b2b=${b2b}&tallyStatus=${tallyStatus}${
          search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ''
        }`
      ),
  });

  const syncMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ data: { syncedCount: number } }>('/crm/collections/sync-calci', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      invalidateAllFinancials();
      setNotice({
        ok: true,
        text: `Synced ${res.data.syncedCount} updated sheets from Calcy. New invoices appear as Pending Tally until you confirm.`,
      });
    },
    onError: (err) => setNotice({ ok: false, text: err instanceof Error ? err.message : 'Sync failed' }),
  });

  const confirmTallyMutation = useMutation({
    mutationFn: () => {
      if (!confirmModal) throw new Error('No invoice selected');
      return apiFetch<{ data: InvoiceRow; calcyPush?: { pushed: boolean; error?: string } }>(
        `/accounts/invoices/${confirmModal.inv.id}/confirm-tally`,
        {
          method: 'POST',
          body: JSON.stringify({
            confirmed_date: confirmModal.confirmed_date || undefined,
            voucher_type: confirmModal.voucher_type,
            total_order_amount: Number(confirmModal.total_order_amount) || 0,
            discount_amount: Number(confirmModal.discount_amount) || 0,
            cash: Number(confirmModal.cash) || 0,
            upi: Number(confirmModal.upi) || 0,
            bank: Number(confirmModal.bank) || 0,
            customer_gstin: confirmModal.customer_gstin.trim() || null,
            upi_reference: confirmModal.upi_reference.trim() || null,
            customer_due_date: confirmModal.customer_due_date || null,
            tally_notes: confirmModal.tally_notes.trim() || null,
          }),
        }
      );
    },
    onSuccess: (res) => {
      invalidateAllFinancials();
      const refNo = confirmModal?.inv.external_order_id ?? '';
      setConfirmModal(null);
      setNotice({
        ok: true,
        text: `${refNo} confirmed & posted to Cashbook, Daybook, Ledger & Follow-ups!${
          res.calcyPush?.pushed ? ' (Synced to Calcy)' : ''
        }`,
      });
    },
    onError: (err) =>
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Failed to confirm to Tally' }),
  });

  const unconfirmMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/accounts/invoices/${id}/unconfirm-tally`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAllFinancials();
      setNotice({
        ok: true,
        text: 'Invoice moved back to Pending Tally and removed from Cashbook, Daybook & Ledger.',
      });
    },
    onError: (err) =>
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Failed to unconfirm' }),
  });

  const openConfirmModal = (inv: InvoiceRow) => {
    const s = inv.payment_split ?? {};
    const hasSplit = Number(s.cash ?? 0) + Number(s.upi ?? 0) + Number(s.bank ?? 0) > 0;
    const cash = hasSplit ? Number(s.cash ?? 0) : Number(inv.amount_collected_by_salesperson ?? 0);
    const upi = hasSplit ? Number(s.upi ?? 0) : Number(inv.customer_amount_paid_direct ?? 0);
    const bank = hasSplit ? Number(s.bank ?? 0) : 0;
    setConfirmModal({
      inv,
      confirmed_date: String(inv.confirmed_at || '').slice(0, 10),
      voucher_type: (inv.voucher_type ?? 'sales') === 'purchase' ? 'purchase' : 'sales',
      total_order_amount: String(Number(inv.total_order_amount ?? 0)),
      discount_amount: String(Number(inv.discount_amount ?? 0)),
      cash: String(cash),
      upi: String(upi),
      bank: String(bank),
      customer_gstin: inv.customer_gstin ?? '',
      upi_reference: inv.upi_reference ?? '',
      customer_due_date: inv.customer_due_date ?? '',
      tally_notes: inv.tally_notes ?? inv.accounts_decision_notes ?? '',
    });
  };

  const exportTallyXml = async () => {
    const headers = new Headers();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) headers.set('Authorization', `Bearer ${data.session.access_token}`);
    }
    const base = getApiBase();
    const res = await fetch(`${base}/accounts/export-tally-xml?from=${from}&to=${to}&mode=daybook`, { headers });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hindustan-daily-invoices-${from}-to-${to}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = query.data?.data?.summary;
  const invoices = query.data?.data?.invoices ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Daily Invoices Register
          </h1>
          <p className="text-sm text-stoneMuted">
            Every sales &amp; purchase invoice synced live from Calcy with Cash / UPI / Bank / Due split.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-walnut px-3 py-2 text-xs font-medium text-white hover:bg-walnut/90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
            Sync Calcy
          </button>
          <button
            type="button"
            onClick={() => void exportTallyXml()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <Download className="h-3.5 w-3.5" />
            Tally XML
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2 text-xs ${
            notice.ok
              ? 'border-moss/30 bg-moss/10 text-moss'
              : 'border-crimson/30 bg-crimson/10 text-crimson'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-2 opacity-80 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Date & Quick Presets */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-border)] bg-surface p-3 text-xs print:hidden">
        <Calendar className="h-4 w-4 text-walnut" />
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
        />
        <span className="text-stoneMuted">to</span>
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
        />
        <button
          type="button"
          onClick={() => {
            setFrom(isoDate(0));
            setTo(isoDate(0));
          }}
          className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            setFrom(isoDate(-1));
            setTo(isoDate(-1));
          }}
          className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
        >
          Yesterday
        </button>
        <button
          type="button"
          onClick={() => {
            const t = isoDate(0);
            setFrom(`${t.slice(0, 7)}-01`);
            setTo(t);
          }}
          className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
        >
          This Month
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select
            value={voucher}
            onChange={(e) => setVoucher(e.target.value as 'all' | 'sales' | 'purchase')}
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
          >
            <option value="all">All Vouchers</option>
            <option value="sales">Sales Only</option>
            <option value="purchase">Purchase Only</option>
          </select>
          <select
            value={b2b}
            onChange={(e) => setB2b(e.target.value as 'all' | 'b2b' | 'b2c')}
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
          >
            <option value="all">B2B + B2C</option>
            <option value="b2b">B2B (GST)</option>
            <option value="b2c">B2C</option>
          </select>
          <div className="relative">
            <Search className="absolute left-2.5 top-1.5 h-3.5 w-3.5 text-stoneMuted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Invoice / Party / GST..."
              className="rounded border border-[var(--color-border)] bg-ivory py-1 pl-7 pr-2.5 text-charcoal focus:border-walnut focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Invoices</div>
          <div className="mt-0.5 text-lg font-semibold text-charcoal tabular-nums">
            {summary?.count ?? 0}
          </div>
          <div className="text-[10px] text-stoneMuted">
            {summary?.b2bCount ?? 0} B2B • {summary?.b2cCount ?? 0} B2C
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Sales</div>
          <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
            {formatINR(summary?.salesTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Purchase</div>
          <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
            {formatINR(summary?.purchaseTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">GST Total</div>
          <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
            {formatINR(summary?.gstTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Cash</div>
          <div className="mt-0.5 text-sm font-semibold text-walnut tabular-nums">
            {formatINR(summary?.cashTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">UPI / Bank</div>
          <div className="mt-0.5 text-sm font-semibold text-moss tabular-nums">
            {formatINR((summary?.upiTotal ?? 0) + (summary?.bankTotal ?? 0))}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Credit Due</div>
          <div className="mt-0.5 text-sm font-semibold text-crimson tabular-nums">
            {formatINR(summary?.dueTotal ?? 0)}
          </div>
        </div>
      </div>

      {/* Tally Approval Gate Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
          <button
            type="button"
            onClick={() => setTallyStatus('all')}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              tallyStatus === 'all' ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            All ({(summary?.pendingCount ?? 0) + (summary?.confirmedCount ?? 0)})
          </button>
          <button
            type="button"
            onClick={() => setTallyStatus('pending')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              tallyStatus === 'pending'
                ? 'bg-sandstone/25 text-sandstone'
                : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Pending Tally ({summary?.pendingCount ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTallyStatus('confirmed')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              tallyStatus === 'confirmed'
                ? 'bg-moss/25 text-moss'
                : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            In Tally ({summary?.confirmedCount ?? 0})
          </button>
        </div>
        <span className="text-[11px] text-stoneMuted">
          Invoices from Calcy stay <strong>Pending Tally</strong> until Accountant clicks <strong>Confirm to Tally</strong>.
        </span>
      </div>

      {/* Split View: Left = Enquiries Only | Right = Confirmed Only */}
      {(() => {
        const enquiryInvoices = invoices.filter((inv) => inv.invoice_status !== 'confirmed');
        const confirmedInvoices = invoices.filter((inv) => inv.invoice_status === 'confirmed');
        const enquiryTotal = enquiryInvoices.reduce((s, r) => s + Number(r.total_order_amount ?? 0), 0);
        const confirmedTotal = confirmedInvoices.reduce((s, r) => s + Number(r.total_order_amount ?? 0), 0);

        const renderPanel = (
          title: string,
          subtitle: string,
          list: InvoiceRow[],
          totalValue: number,
          tone: 'enquiry' | 'confirmed'
        ) => {
          const isEnq = tone === 'enquiry';
          return (
            <div
              className={`flex flex-col overflow-hidden rounded-xl border bg-surface ${
                isEnq ? 'border-sandstone/35' : 'border-moss/35'
              }`}
            >
              {/* Panel Header */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] px-4 py-3 ${
                  isEnq ? 'bg-sandstone/10' : 'bg-moss/10'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isEnq ? 'bg-sandstone/25 text-sandstone' : 'bg-moss/25 text-moss'
                    }`}
                  >
                    {title} ({list.length})
                  </span>
                  <span className="text-[11px] text-stoneMuted">{subtitle}</span>
                </div>
                <div className="text-xs font-bold text-charcoal tabular-nums">
                  {formatINR(totalValue)}
                </div>
              </div>

              {/* Compact Responsive Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-border)] bg-ivory/50 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                    <tr>
                      <th className="px-3 py-2">Invoice &amp; Party</th>
                      <th className="px-2 py-2 text-right">Amount</th>
                      <th className="px-2 py-2 text-right">Paid</th>
                      <th className="px-2 py-2 text-right">Due</th>
                      <th className="px-3 py-2 text-right print:hidden">Tally / Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {list.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-stoneMuted">
                          <FileText className="mx-auto mb-1.5 h-5 w-5 opacity-40" />
                          No {isEnq ? 'enquiries' : 'confirmed invoices'} for{' '}
                          {from === to ? from : `${from} to ${to}`}.
                        </td>
                      </tr>
                    ) : (
                      list.map((inv) => {
                        const s = inv.payment_split ?? {};
                        const hasSplit =
                          Number(s.cash ?? 0) + Number(s.upi ?? 0) + Number(s.bank ?? 0) > 0;
                        const cash = hasSplit
                          ? Number(s.cash ?? 0)
                          : Number(inv.amount_collected_by_salesperson ?? 0);
                        const upiBank = hasSplit
                          ? Number(s.upi ?? 0) + Number(s.bank ?? 0)
                          : Number(inv.customer_amount_paid_direct ?? 0);
                        const paidTotal = cash + upiBank;
                        const due = Math.max(0, Number(inv.total_order_amount ?? 0) - paidTotal);
                        const isTallyDone = inv.tally_confirmed === true;

                        return (
                          <tr
                            key={inv.id}
                            onClick={() => navigate(`/accounts/invoices/${inv.id}`)}
                            className="cursor-pointer align-top hover:bg-walnut/10"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-walnut whitespace-nowrap">
                                  {inv.external_order_id}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                    (inv.voucher_type ?? 'sales') === 'purchase'
                                      ? 'bg-sandstone/20 text-sandstone'
                                      : 'bg-moss/15 text-moss'
                                  }`}
                                >
                                  {inv.voucher_type ?? 'sales'}
                                </span>
                                <span className="text-[10px] text-stoneMuted tabular-nums">
                                  {String(inv.confirmed_at).slice(0, 10)}
                                </span>
                              </div>
                              <div className="mt-0.5 font-medium text-charcoal">
                                {inv.customer_name}
                              </div>
                              <div className="max-w-[230px] truncate text-[10px] text-stoneMuted">
                                {inv.salesperson_name}
                                {inv.customer_phone && inv.customer_phone !== 'N/A'
                                  ? ` • ${inv.customer_phone}`
                                  : ''}
                                {inv.order_summary ? ` • ${inv.order_summary}` : ''}
                              </div>
                              {inv.customer_gstin && (
                                <div className="mt-0.5 text-[10px] text-moss">
                                  GST: {inv.customer_gstin}
                                </div>
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-right font-semibold text-charcoal tabular-nums whitespace-nowrap">
                              {formatINR(inv.total_order_amount)}
                            </td>

                            <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">
                              {paidTotal > 0 ? (
                                <div>
                                  {cash > 0 && (
                                    <div className="text-[11px] font-medium text-walnut">
                                      C: {formatINR(cash)}
                                    </div>
                                  )}
                                  {upiBank > 0 && (
                                    <div className="text-[11px] font-medium text-moss">
                                      U: {formatINR(upiBank)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-stoneMuted">—</span>
                              )}
                            </td>

                            <td
                              className={`px-2 py-2.5 text-right font-medium tabular-nums whitespace-nowrap ${
                                due > 0 ? 'text-crimson' : 'text-moss'
                              }`}
                            >
                              {due > 0 ? formatINR(due) : 'Paid'}
                            </td>

                            <td
                              className="px-3 py-2.5 text-right print:hidden"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex flex-col items-end gap-1">
                                <div className="inline-flex items-center gap-1">
                                  {!isTallyDone ? (
                                    <button
                                      type="button"
                                      onClick={() => openConfirmModal(inv)}
                                      className="inline-flex items-center gap-1 rounded bg-moss px-2 py-1 text-[10px] font-semibold text-white hover:bg-moss/90 whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Confirm
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openConfirmModal(inv)}
                                        title="Edit invoice & payment in Tally"
                                        className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] px-2 py-1 text-[10px] font-medium text-charcoal hover:bg-ivory"
                                      >
                                        <Edit3 className="h-3 w-3 text-walnut" />
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (
                                            window.confirm(
                                              `Remove ${inv.external_order_id} from Cashbook, Daybook & Ledger?`
                                            )
                                          ) {
                                            unconfirmMutation.mutate(inv.id);
                                          }
                                        }}
                                        title="Undo Tally confirmation"
                                        className="inline-flex items-center rounded border border-[var(--color-border)] p-1 text-stoneMuted hover:text-crimson"
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                      </button>
                                    </>
                                  )}
                                  {inv.invoice_url && (
                                    <a
                                      href={inv.invoice_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Open in Calcy"
                                      className="inline-flex items-center rounded border border-[var(--color-border)] p-1 text-walnut hover:bg-ivory"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>
                                {isTallyDone ? (
                                  <span className="text-[9px] font-semibold text-moss">
                                    ✓ In Tally
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-medium text-sandstone">
                                    Pending Tally
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        };

        return (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {renderPanel(
              'Enquiries',
              'Unconfirmed quotes from Calcy',
              enquiryInvoices,
              enquiryTotal,
              'enquiry'
            )}
            {renderPanel(
              'Confirmed',
              'Confirmed bills from Calcy',
              confirmedInvoices,
              confirmedTotal,
              'confirmed'
            )}
          </div>
        );
      })()}

      {/* Confirm & Edit to Tally Modal */}
      {confirmModal && (() => {
        const total = Math.max(0, Number(confirmModal.total_order_amount) || 0);
        const cash = Math.max(0, Number(confirmModal.cash) || 0);
        const upi = Math.max(0, Number(confirmModal.upi) || 0);
        const bank = Math.max(0, Number(confirmModal.bank) || 0);
        const paid = cash + upi + bank;
        const due = Math.max(0, total - paid);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
              <div className="flex items-start justify-between border-b border-[var(--color-border)] pb-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-walnut">
                    {confirmModal.inv.tally_confirmed ? 'Edit Posted Tally Entry' : 'Review & Confirm to Tally'}
                  </div>
                  <h2 className="mt-0.5 text-base font-semibold text-charcoal">
                    {confirmModal.inv.external_order_id} — {confirmModal.inv.customer_name}
                  </h2>
                  <p className="text-[11px] text-stoneMuted">
                    {confirmModal.inv.order_summary || '—'} • Staff: {confirmModal.inv.salesperson_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="text-stoneMuted hover:text-charcoal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">Voucher Date</label>
                    <input
                      type="date"
                      value={confirmModal.confirmed_date}
                      onChange={(e) => setConfirmModal({ ...confirmModal, confirmed_date: e.target.value })}
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">Voucher Type</label>
                    <select
                      value={confirmModal.voucher_type}
                      onChange={(e) =>
                        setConfirmModal({
                          ...confirmModal,
                          voucher_type: e.target.value as 'sales' | 'purchase',
                        })
                      }
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                    >
                      <option value="sales">Sales</option>
                      <option value="purchase">Purchase</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">Invoice Total / Price (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={confirmModal.total_order_amount}
                      onChange={(e) =>
                        setConfirmModal({ ...confirmModal, total_order_amount: e.target.value })
                      }
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 font-semibold text-charcoal tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={confirmModal.discount_amount}
                      onChange={(e) =>
                        setConfirmModal({ ...confirmModal, discount_amount: e.target.value })
                      }
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--color-border)] bg-ivory/40 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-charcoal">Payment Received (Cash / UPI / Bank)</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmModal({ ...confirmModal, cash: String(total), upi: '0', bank: '0' })}
                        className="rounded border border-[var(--color-border)] bg-surface px-2 py-0.5 text-[10px] hover:border-walnut"
                      >
                        Full Cash
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmModal({ ...confirmModal, cash: '0', upi: String(total), bank: '0' })}
                        className="rounded border border-[var(--color-border)] bg-surface px-2 py-0.5 text-[10px] hover:border-walnut"
                      >
                        Full UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmModal({ ...confirmModal, cash: '0', upi: '0', bank: String(total) })}
                        className="rounded border border-[var(--color-border)] bg-surface px-2 py-0.5 text-[10px] hover:border-walnut"
                      >
                        Full Bank
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmModal({ ...confirmModal, cash: '0', upi: '0', bank: '0' })}
                        className="rounded border border-[var(--color-border)] bg-surface px-2 py-0.5 text-[10px] text-stoneMuted hover:text-charcoal"
                      >
                        Credit
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] text-stoneMuted">Cash (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={confirmModal.cash}
                        onChange={(e) => setConfirmModal({ ...confirmModal, cash: e.target.value })}
                        className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-stoneMuted">UPI (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={confirmModal.upi}
                        onChange={(e) => setConfirmModal({ ...confirmModal, upi: e.target.value })}
                        className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-stoneMuted">Bank (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={confirmModal.bank}
                        onChange={(e) => setConfirmModal({ ...confirmModal, bank: e.target.value })}
                        className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex justify-between text-[11px] pt-1 tabular-nums">
                    <span className="text-stoneMuted">
                      Total Paid: <strong className="text-moss">{formatINR(paid)}</strong>
                    </span>
                    <span className="text-stoneMuted">
                      Balance Due: <strong className={due > 0 ? 'text-crimson' : 'text-moss'}>{formatINR(due)}</strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">GSTIN</label>
                    <input
                      value={confirmModal.customer_gstin}
                      onChange={(e) => setConfirmModal({ ...confirmModal, customer_gstin: e.target.value.toUpperCase() })}
                      placeholder="Optional"
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">UTR / Ref #</label>
                    <input
                      value={confirmModal.upi_reference}
                      onChange={(e) => setConfirmModal({ ...confirmModal, upi_reference: e.target.value })}
                      placeholder="Optional"
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">Due Date</label>
                    <input
                      type="date"
                      value={confirmModal.customer_due_date}
                      onChange={(e) => setConfirmModal({ ...confirmModal, customer_due_date: e.target.value })}
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-charcoal">Accountant / Tally Note</label>
                  <input
                    value={confirmModal.tally_notes}
                    onChange={(e) => setConfirmModal({ ...confirmModal, tally_notes: e.target.value })}
                    placeholder="Verified bill, received via PhonePe..."
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      const id = confirmModal.inv.id;
                      setConfirmModal(null);
                      navigate(`/accounts/invoices/${id}`);
                    }}
                    className="text-[11px] font-medium text-walnut hover:underline"
                  >
                    Open Full Measurements Page →
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmModal(null)}
                      className="rounded border border-[var(--color-border)] px-3 py-1.5 text-stoneMuted"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={confirmTallyMutation.isPending}
                      onClick={() => confirmTallyMutation.mutate()}
                      className="inline-flex items-center gap-1.5 rounded bg-moss px-4 py-1.5 font-semibold text-white hover:bg-moss/90 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {confirmTallyMutation.isPending
                        ? 'Posting...'
                        : confirmModal.inv.tally_confirmed
                          ? 'Save & Update Tally'
                          : 'Confirm & Post to Tally'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
