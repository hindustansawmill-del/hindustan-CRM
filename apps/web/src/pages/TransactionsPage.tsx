import { formatINR } from '@hindustan-erp/ui';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Download,
  ExternalLink,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '@/services/api';

interface TransactionRow {
  id: string;
  date: string;
  timestamp: string;
  voucherNo: string;
  voucherType: 'receipt' | 'payment' | 'contra' | 'journal';
  account: 'cash' | 'upi' | 'bank';
  partyName: string;
  category: string;
  narration: string;
  referenceNumber: string | null;
  source: string;
  collectionId: string | null;
  invoiceUrl: string | null;
  linkPath: string;
  debit: number; // Money Out (paid)
  credit: number; // Money In (received)
  runningBalance: number;
}

interface TransactionsResponse {
  data: {
    availableYears: string[];
    totals: {
      count: number;
      openingBalance: number;
      totalDebit: number;
      totalCredit: number;
      netFlow: number;
      closingBalance: number;
      cashNet: number;
      upiNet: number;
      bankNet: number;
    };
    transactions: TransactionRow[];
  };
}

function isoDate(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

function prevMonthStr(): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function TransactionsPage() {
  const navigate = useNavigate();
  const today = isoDate(0);
  const currentMonth = today.slice(0, 7);
  const currentYear = today.slice(0, 4);

  const [mode, setMode] = useState<'all' | 'date' | 'month' | 'year' | 'range'>('month');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(currentYear);
  const [from, setFrom] = useState(`${currentMonth}-01`);
  const [to, setTo] = useState(today);

  const [account, setAccount] = useState<'all' | 'cash' | 'upi' | 'bank'>('all');
  const [type, setType] = useState<'all' | 'receipt' | 'payment' | 'contra' | 'journal'>('all');
  const [direction, setDirection] = useState<'all' | 'credit' | 'debit'>('all');
  const [search, setSearch] = useState('');

  const params = new URLSearchParams({
    mode,
    account,
    type,
    direction,
  });
  if (mode === 'date' && date) params.set('date', date);
  if (mode === 'month' && month) params.set('month', month);
  if (mode === 'year' && year) params.set('year', year);
  if (mode === 'range') {
    if (from) params.set('from', from);
    if (to) params.set('to', to);
  }
  if (search.trim()) params.set('q', search.trim());

  const query = useQuery({
    queryKey: ['accounts-transactions', params.toString()],
    queryFn: () => apiFetch<TransactionsResponse>(`/accounts/transactions?${params.toString()}`),
    staleTime: 0,
  });

  const rows = query.data?.data?.transactions ?? [];
  const totals = query.data?.data?.totals;
  const years = query.data?.data?.availableYears ?? [currentYear];

  const resetFilters = () => {
    setMode('month');
    setDate(today);
    setMonth(currentMonth);
    setYear(currentYear);
    setFrom(`${currentMonth}-01`);
    setTo(today);
    setAccount('all');
    setType('all');
    setDirection('all');
    setSearch('');
  };

  const handleExportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Date', 'Party / Payment Info', 'Mode', 'Type', 'Voucher No', 'Ref', 'Debit (Out)', 'Credit (In)', 'Balance'];
    const lines = [
      headers.map(esc).join(','),
      ...rows.map((r) =>
        [
          r.date,
          `${r.partyName}${r.narration ? ` - ${r.narration}` : ''}`,
          r.account.toUpperCase(),
          r.voucherType.toUpperCase(),
          r.voucherNo,
          r.referenceNumber ?? '',
          r.debit > 0 ? r.debit.toFixed(2) : '',
          r.credit > 0 ? r.credit.toFixed(2) : '',
          r.runningBalance.toFixed(2),
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hindustan-transactions-${mode}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const modeBadge = (acc: 'cash' | 'upi' | 'bank') => {
    if (acc === 'upi') return 'bg-moss/15 text-moss';
    if (acc === 'bank') return 'bg-walnut/20 text-walnut';
    return 'bg-sandstone/20 text-sandstone';
  };

  const periodLabel =
    mode === 'all'
      ? 'All Time'
      : mode === 'date'
        ? date
        : mode === 'month'
          ? month
          : mode === 'year'
            ? year
            : `${from} to ${to}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">Transactions</h1>
          <p className="text-sm text-stoneMuted">
            All Tally-confirmed payments &amp; receipts in bank-statement format. Click any payment info row to open its full invoice or voucher.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-stoneMuted hover:text-charcoal"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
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
      <div className="space-y-3 rounded-xl border border-[var(--color-border)] bg-surface p-3.5 text-xs print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="h-4 w-4 text-walnut" />
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-ivory/40 p-1">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'date', label: 'Date' },
                { id: 'month', label: 'Month' },
                { id: 'year', label: 'Year' },
                { id: 'range', label: 'Range' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  mode === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {mode === 'date' && (
            <>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
              />
              <button
                type="button"
                onClick={() => setDate(today)}
                className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setDate(isoDate(-1))}
                className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
              >
                Yesterday
              </button>
            </>
          )}

          {mode === 'month' && (
            <>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
              />
              <button
                type="button"
                onClick={() => setMonth(currentMonth)}
                className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => setMonth(prevMonthStr())}
                className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
              >
                Last Month
              </button>
            </>
          )}

          {mode === 'year' && (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-charcoal"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          {mode === 'range' && (
            <>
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
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-2.5">
          <select
            value={account}
            onChange={(e) => setAccount(e.target.value as 'all' | 'cash' | 'upi' | 'bank')}
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
          >
            <option value="all">All Modes (Cash / UPI / Bank)</option>
            <option value="cash">Cash Only</option>
            <option value="upi">UPI Only</option>
            <option value="bank">Bank Only</option>
          </select>

          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'all' | 'credit' | 'debit')}
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
          >
            <option value="all">Credit &amp; Debit (All)</option>
            <option value="credit">Credit Only (Money In)</option>
            <option value="debit">Debit Only (Money Out)</option>
          </select>

          <select
            value={type}
            onChange={(e) =>
              setType(e.target.value as 'all' | 'receipt' | 'payment' | 'contra' | 'journal')
            }
            className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
          >
            <option value="all">All Types</option>
            <option value="receipt">Receipt</option>
            <option value="payment">Payment</option>
            <option value="contra">Contra</option>
            <option value="journal">Journal</option>
          </select>

          <div className="relative ml-auto min-w-[210px] flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-stoneMuted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search party, invoice #, ref..."
              className="w-full rounded border border-[var(--color-border)] bg-ivory py-1.5 pl-8 pr-2.5 text-charcoal focus:border-walnut focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-stoneMuted">Transactions ({periodLabel})</div>
          <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
            {totals?.count ?? 0}
          </div>
          <div className="mt-0.5 text-[10px] text-stoneMuted tabular-nums">
            Opening: {formatINR(totals?.openingBalance ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center gap-1 text-xs text-crimson">
            <ArrowUpRight className="h-3.5 w-3.5" />
            Total Debit (Out)
          </div>
          <div className="mt-1 text-xl font-semibold text-crimson tabular-nums">
            {formatINR(totals?.totalDebit ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center gap-1 text-xs text-moss">
            <ArrowDownLeft className="h-3.5 w-3.5" />
            Total Credit (In)
          </div>
          <div className="mt-1 text-xl font-semibold text-moss tabular-nums">
            {formatINR(totals?.totalCredit ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-walnut/40 bg-walnut/10 p-4">
          <div className="text-xs font-medium text-walnut">Closing Balance</div>
          <div
            className={`mt-1 text-xl font-bold tabular-nums ${
              (totals?.closingBalance ?? 0) >= 0 ? 'text-moss' : 'text-crimson'
            }`}
          >
            {formatINR(Math.abs(totals?.closingBalance ?? 0))}{' '}
            <span className="text-xs font-semibold">
              {(totals?.closingBalance ?? 0) >= 0 ? 'Cr' : 'Dr'}
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-stoneMuted tabular-nums">
            Cash {formatINR(totals?.cashNet ?? 0)} • UPI {formatINR(totals?.upiNet ?? 0)} • Bank{' '}
            {formatINR(totals?.bankNet ?? 0)}
          </div>
        </div>
      </div>

      {/* Clean 5-Column Transactions Table (Date | Payment Info | Debit | Credit | Balance) */}
      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="w-32 px-4 py-3">Date</th>
              <th className="px-4 py-3">Payment Info</th>
              <th className="w-36 px-4 py-3 text-right">Debit (Out)</th>
              <th className="w-36 px-4 py-3 text-right">Credit (In)</th>
              <th className="w-40 px-4 py-3 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {query.isLoading ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-stoneMuted">
                  Loading transactions...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-stoneMuted">
                  No transactions found for <strong>{periodLabel}</strong>. Try switching to{' '}
                  <strong>All Time</strong> or another filter.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="transition-colors hover:bg-walnut/5">
                  <td className="px-4 py-3 align-top tabular-nums whitespace-nowrap text-stoneMuted">
                    <div className="font-medium text-charcoal">{r.date}</div>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => navigate(r.linkPath)}
                      className="group inline-flex flex-wrap items-center gap-1.5 text-left"
                    >
                      <span className="font-semibold text-walnut group-hover:underline">
                        {r.partyName}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${modeBadge(r.account)}`}
                      >
                        {r.account}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-medium uppercase text-stoneMuted">
                        {r.voucherType}
                      </span>
                      <span className="text-[11px] font-medium text-stoneMuted group-hover:text-charcoal">
                        {r.voucherNo}
                      </span>
                      <ExternalLink className="h-3 w-3 text-walnut opacity-60 transition-opacity group-hover:opacity-100" />
                    </button>
                    <div className="mt-0.5 text-[11px] text-stoneMuted">
                      {r.narration || r.category}
                      {r.referenceNumber ? ` • Ref: ${r.referenceNumber}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right align-top font-semibold text-crimson tabular-nums whitespace-nowrap">
                    {r.debit > 0 ? `− ${formatINR(r.debit)}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right align-top font-semibold text-moss tabular-nums whitespace-nowrap">
                    {r.credit > 0 ? `+ ${formatINR(r.credit)}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right align-top font-semibold text-charcoal tabular-nums whitespace-nowrap">
                    {formatINR(Math.abs(r.runningBalance))}{' '}
                    <span className="text-[10px] font-medium text-stoneMuted">
                      {r.runningBalance >= 0 ? 'Cr' : 'Dr'}
                    </span>
                  </td>
                </tr>
              ))
            )}
            <tr className="bg-ivory/60 font-bold text-charcoal">
              <td className="px-4 py-3" colSpan={2}>
                Closing Balance ({totals?.count ?? 0} transactions)
                <span className="ml-2 text-[10px] font-normal text-stoneMuted tabular-nums">
                  Opening: {formatINR(totals?.openingBalance ?? 0)}
                </span>
              </td>
              <td className="px-4 py-3 text-right text-crimson tabular-nums whitespace-nowrap">
                {formatINR(totals?.totalDebit ?? 0)}
              </td>
              <td className="px-4 py-3 text-right text-moss tabular-nums whitespace-nowrap">
                {formatINR(totals?.totalCredit ?? 0)}
              </td>
              <td className="px-4 py-3 text-right text-charcoal tabular-nums whitespace-nowrap">
                {formatINR(Math.abs(totals?.closingBalance ?? 0))}{' '}
                <span className="text-[10px] font-semibold text-stoneMuted">
                  {(totals?.closingBalance ?? 0) >= 0 ? 'Cr' : 'Dr'}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
