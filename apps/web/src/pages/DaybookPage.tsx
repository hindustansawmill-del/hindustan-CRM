import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Download,
  ExternalLink,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/services/api';
import { supabase } from '@/services/supabase';

interface DaybookEntry {
  id: string;
  date: string;
  voucherNo: string;
  voucherType: 'sales' | 'purchase' | 'receipt' | 'payment' | 'contra' | 'journal';
  partyName: string;
  accountLabel: string;
  narration: string;
  debit: number;
  credit: number;
  referenceNumber: string | null;
  source: string;
  editable: boolean;
  invoiceUrl?: string | null;
}

interface DaybookResponse {
  data: {
    from: string;
    to: string;
    totals: {
      count: number;
      totalDebit: number;
      totalCredit: number;
      salesTotal: number;
      purchaseTotal: number;
      receiptTotal: number;
      paymentTotal: number;
    };
    entries: DaybookEntry[];
  };
}

function isoDate(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function DaybookPage() {
  const qc = useQueryClient();
  const [from, setFrom] = useState(isoDate(0));
  const [to, setTo] = useState(isoDate(0));
  const [typeFilter, setTypeFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['accounts-daybook', from, to, typeFilter, accountFilter, search],
    queryFn: () =>
      apiFetch<DaybookResponse>(
        `/accounts/daybook?from=${from}&to=${to}&type=${typeFilter}&account=${accountFilter}${
          search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ''
        }`
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/accounts/vouchers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
    },
  });

  const exportTallyXml = async () => {
    const headers = new Headers();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) headers.set('Authorization', `Bearer ${data.session.access_token}`);
    }
    const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';
    const res = await fetch(
      `${base}/accounts/export-tally-xml?from=${from}&to=${to}&mode=daybook&account=${accountFilter}`,
      { headers }
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hindustan-daybook-${from}-to-${to}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totals = query.data?.data?.totals;
  const entries = query.data?.data?.entries ?? [];

  const badgeClass = (t: DaybookEntry['voucherType']) => {
    if (t === 'sales') return 'bg-moss/15 text-moss';
    if (t === 'purchase') return 'bg-sandstone/20 text-sandstone';
    if (t === 'receipt') return 'bg-emerald-500/15 text-emerald-400';
    if (t === 'payment') return 'bg-crimson/15 text-crimson';
    if (t === 'contra') return 'bg-walnut/20 text-walnut';
    return 'bg-white/10 text-charcoal';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Daybook (Tally Register)
          </h1>
          <p className="text-sm text-stoneMuted">
            Chronological register of all Sales, Purchases, Receipts, Payments, Contra &amp; Journal vouchers.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void exportTallyXml()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <Download className="h-3.5 w-3.5" />
            Export Tally XML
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

      {/* Filters */}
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
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
          >
            <option value="all">All Types</option>
            <option value="sales">Sales</option>
            <option value="purchase">Purchase</option>
            <option value="receipt">Receipt</option>
            <option value="payment">Payment</option>
            <option value="contra">Contra</option>
            <option value="journal">Journal</option>
          </select>
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
          >
            <option value="all">All Accounts</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="bank">Bank</option>
          </select>
          <div className="relative">
            <Search className="absolute left-2.5 top-1.5 h-3.5 w-3.5 text-stoneMuted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Party / Vch #..."
              className="rounded border border-[var(--color-border)] bg-ivory py-1 pl-7 pr-2.5 text-charcoal focus:border-walnut focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Vouchers</div>
          <div className="mt-0.5 text-lg font-semibold text-charcoal tabular-nums">
            {totals?.count ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Sales</div>
          <div className="mt-0.5 text-sm font-semibold text-moss tabular-nums">
            {formatINR(totals?.salesTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Purchase</div>
          <div className="mt-0.5 text-sm font-semibold text-sandstone tabular-nums">
            {formatINR(totals?.purchaseTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Receipts</div>
          <div className="mt-0.5 text-sm font-semibold text-moss tabular-nums">
            {formatINR(totals?.receiptTotal ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-3">
          <div className="text-[11px] text-stoneMuted">Payments</div>
          <div className="mt-0.5 text-sm font-semibold text-crimson tabular-nums">
            {formatINR(totals?.paymentTotal ?? 0)}
          </div>
        </div>
      </div>

      {/* Daybook Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Particulars / Party</th>
              <th className="px-3 py-2.5">Vch Type</th>
              <th className="px-3 py-2.5">Account</th>
              <th className="px-3 py-2.5">Vch No.</th>
              <th className="px-3 py-2.5 text-right">Debit (Dr)</th>
              <th className="px-3 py-2.5 text-right">Credit (Cr)</th>
              <th className="px-3 py-2.5 text-right print:hidden">Act</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-stoneMuted">
                  No vouchers recorded for {from === to ? from : `${from} to ${to}`}. Try clicking &ldquo;This Month&rdquo;.
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="hover:bg-ivory/40">
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">{e.date}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-charcoal">{e.partyName}</div>
                    <div className="max-w-xs truncate text-[10px] text-stoneMuted">{e.narration}</div>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeClass(e.voucherType)}`}>
                      {e.voucherType}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-stoneMuted">{e.accountLabel}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1 font-medium text-walnut">
                      {e.voucherNo}
                      {e.invoiceUrl && (
                        <a href={e.invoiceUrl} target="_blank" rel="noreferrer">
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">
                    {e.debit > 0 ? formatINR(e.debit) : ''}
                  </td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">
                    {e.credit > 0 ? formatINR(e.credit) : ''}
                  </td>
                  <td className="px-3 py-2 text-right print:hidden">
                    {e.editable ? (
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(e.id)}
                        className="rounded p-1 text-crimson hover:bg-crimson/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="text-[9px] uppercase text-stoneMuted">{e.source}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
            <tr className="bg-ivory/60 font-bold text-charcoal">
              <td className="px-3 py-2.5" colSpan={5}>
                Day Totals ({totals?.count ?? 0} vouchers)
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {formatINR(totals?.totalDebit ?? 0)}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {formatINR(totals?.totalCredit ?? 0)}
              </td>
              <td className="print:hidden" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
