import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Download,
  Plus,
  Printer,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '@/services/api';
import { supabase } from '@/services/supabase';

interface CashbookEntry {
  id: string;
  date: string;
  voucherNo: string;
  voucherType: 'receipt' | 'payment' | 'contra' | 'journal';
  account: 'cash' | 'upi' | 'bank';
  counterAccount?: string | null;
  particulars: string;
  category: string;
  narration: string;
  referenceNumber: string | null;
  debit: number;
  credit: number;
  source: string;
  editable: boolean;
  collectionId?: string | null;
  runningBalance?: number;
}

interface CreditInvoiceRow {
  id: string;
  date: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  voucher_type: string;
  invoice_status: string;
  payment_method: string;
  total: number;
  cashPaid: number;
  directPaid: number;
  paid: number;
  due: number;
  invoice_url: string | null;
}

interface CashbookResponse {
  data: {
    account: 'cash' | 'upi' | 'bank' | 'all';
    from: string;
    to: string;
    openingBalance: number;
    totalReceipts: number;
    totalPayments: number;
    closingBalance: number;
    openingRows: Array<{ account: string; as_of_date: string; opening_amount: number; notes?: string | null }>;
    entries: CashbookEntry[];
    creditInvoices?: CreditInvoiceRow[];
    creditSummary?: {
      count: number;
      totalBillValue: number;
      totalAdvancePaid: number;
      totalCreditDue: number;
    };
  };
}

function isoDate(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

function fmtDrCr(val: number): string {
  if (Math.abs(val) < 0.01) return '₹0.00';
  return `${formatINR(Math.abs(val))} ${val >= 0 ? 'Dr' : 'Cr'}`;
}

export function CashbookPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const today = isoDate(0);
  const [account, setAccount] = useState<'cash' | 'upi' | 'bank' | 'all'>('all');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [openVoucher, setOpenVoucher] = useState(false);
  const [openOpening, setOpenOpening] = useState(false);
  const [openImport, setOpenImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [vchForm, setVchForm] = useState({
    voucher_date: today,
    voucher_type: 'receipt' as 'receipt' | 'payment' | 'contra' | 'journal',
    account: 'cash' as 'cash' | 'upi' | 'bank',
    to_account: 'bank' as 'cash' | 'upi' | 'bank',
    party_name: '',
    party_phone: '',
    category: 'Customer Receipt',
    amount: 0,
    reference_number: '',
    narration: '',
  });

  const [openingMode, setOpeningMode] = useState<'fresh' | 'carry'>('fresh');
  const [openingForm, setOpeningForm] = useState({
    account: 'cash' as 'cash' | 'upi' | 'bank',
    as_of_date: today,
    opening_amount: 0,
    notes: '',
  });

  // Tally-style keyboard shortcuts: F4 Contra, F5 Payment, F6 Receipt, F7 Journal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F4') {
        e.preventDefault();
        setVchForm((f) => ({ ...f, voucher_type: 'contra', category: 'Contra Transfer' }));
        setOpenVoucher(true);
      } else if (e.key === 'F5') {
        e.preventDefault();
        setVchForm((f) => ({ ...f, voucher_type: 'payment', category: 'Supplier Payment' }));
        setOpenVoucher(true);
      } else if (e.key === 'F6') {
        e.preventDefault();
        setVchForm((f) => ({ ...f, voucher_type: 'receipt', category: 'Customer Receipt' }));
        setOpenVoucher(true);
      } else if (e.key === 'F7') {
        e.preventDefault();
        setVchForm((f) => ({ ...f, voucher_type: 'journal', category: 'Adjustment' }));
        setOpenVoucher(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const query = useQuery({
    queryKey: ['accounts-cashbook', account, from, to],
    queryFn: () =>
      apiFetch<CashbookResponse>(`/accounts/cashbook?account=${account}&from=${from}&to=${to}`),
  });

  const createVoucherMutation = useMutation({
    mutationFn: () => apiFetch('/accounts/vouchers', { method: 'POST', body: JSON.stringify(vchForm) }),
    onSuccess: () => {
      setOpenVoucher(false);
      setVchForm((f) => ({ ...f, party_name: '', party_phone: '', amount: 0, reference_number: '', narration: '' }));
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
      qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
      qc.invalidateQueries({ queryKey: ['accounts-ledger'] });
      setNotice('Voucher posted to Cashbook & Daybook.');
    },
    onError: (err) => setNotice(err instanceof Error ? err.message : 'Failed to post voucher'),
  });

  const deleteVoucherMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/accounts/vouchers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
      qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
      setNotice('Manual voucher deleted.');
    },
  });

  const saveOpeningMutation = useMutation({
    mutationFn: () =>
      apiFetch('/accounts/opening-balances', {
        method: 'PUT',
        body: JSON.stringify({
          ...openingForm,
          as_of_date: openingMode === 'fresh' ? from : openingForm.as_of_date,
        }),
      }),
    onSuccess: () => {
      setOpenOpening(false);
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
      const usedDate = openingMode === 'fresh' ? from : openingForm.as_of_date;
      setNotice(
        openingMode === 'fresh'
          ? `Opening balance for ${openingForm.account.toUpperCase()} set to start fresh at ${formatINR(openingForm.opening_amount)} from ${usedDate}.`
          : `Opening balance for ${openingForm.account.toUpperCase()} set to carry forward from ${usedDate}.`
      );
    },
  });

  const importMutation = useMutation({
    mutationFn: (rows: Array<Record<string, unknown>>) =>
      apiFetch<{ data: { imported: number } }>('/accounts/tally-import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      }),
    onSuccess: (res) => {
      setOpenImport(false);
      setImportText('');
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
      qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
      setNotice(`Imported ${res.data.imported} Tally vouchers.`);
    },
    onError: (err) => setNotice(err instanceof Error ? err.message : 'Import failed'),
  });

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: Array<Record<string, unknown>> = [];
    for (const line of lines) {
      if (line.toLowerCase().startsWith('date,')) continue;
      const [date, typeRaw, accRaw, partyName, amountRaw, narration, ref] = line
        .split(',')
        .map((c) => c.trim().replace(/^"|"$/g, ''));
      const amount = Number(amountRaw);
      if (!date || !Number.isFinite(amount) || amount <= 0) continue;
      const voucherType = ['receipt', 'payment', 'contra', 'journal'].includes((typeRaw ?? '').toLowerCase())
        ? (typeRaw ?? '').toLowerCase()
        : 'receipt';
      const acc = ['cash', 'upi', 'bank'].includes((accRaw ?? '').toLowerCase())
        ? (accRaw ?? '').toLowerCase()
        : 'cash';
      parsed.push({
        date,
        voucherType,
        account: acc,
        partyName: partyName || 'Tally Entry',
        amount,
        narration: narration || '',
        referenceNumber: ref || null,
      });
    }
    if (parsed.length === 0) {
      setNotice('No valid CSV rows found. Format: date,type,account,party,amount,narration,ref');
      return;
    }
    importMutation.mutate(parsed);
  };

  const exportTallyXml = async () => {
    const headers = new Headers();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) headers.set('Authorization', `Bearer ${data.session.access_token}`);
    }
    const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';
    const res = await fetch(
      `${base}/accounts/export-tally-xml?from=${from}&to=${to}&mode=cashbook&account=${account}`,
      { headers }
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hindustan-cashbook-${account}-${from}-to-${to}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const data = query.data?.data;
  const entries = data?.entries ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Cash &amp; Bank Book (Tally Mode)
          </h1>
          <p className="text-sm text-stoneMuted">
            Shortcuts: <strong>F4</strong> Contra • <strong>F5</strong> Payment • <strong>F6</strong> Receipt • <strong>F7</strong> Journal
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <button
            type="button"
            onClick={() => {
              setVchForm((f) => ({ ...f, voucher_type: 'receipt', account: account === 'all' ? 'cash' : account, category: 'Customer Receipt' }));
              setOpenVoucher(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-moss px-3 py-2 text-xs font-medium text-white hover:bg-moss/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Receipt (F6)
          </button>
          <button
            type="button"
            onClick={() => {
              setVchForm((f) => ({ ...f, voucher_type: 'payment', account: account === 'all' ? 'cash' : account, category: 'Supplier Payment' }));
              setOpenVoucher(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-walnut px-3 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Payment (F5)
          </button>
          <button
            type="button"
            onClick={() => {
              setVchForm((f) => ({ ...f, voucher_type: 'contra', account: 'cash', to_account: 'bank', category: 'Contra Transfer' }));
              setOpenVoucher(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Contra (F4)
          </button>
          <button
            type="button"
            onClick={() => {
              const targetAcc = account === 'all' ? 'cash' : account;
              const existing = (query.data?.data?.openingRows ?? []).find(
                (o) => o.account === targetAcc
              );
              const isCarry = Boolean(existing && existing.as_of_date < from);
              setOpeningMode(isCarry ? 'carry' : 'fresh');
              setOpeningForm({
                account: targetAcc,
                as_of_date: existing?.as_of_date || from,
                opening_amount: Number(existing?.opening_amount ?? 0),
                notes: existing?.notes ?? '',
              });
              setOpenOpening(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-2 text-xs text-charcoal hover:bg-ivory"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Opening Bal
          </button>
          <button
            type="button"
            onClick={() => setOpenImport(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-2 text-xs text-charcoal hover:bg-ivory"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Tally
          </button>
          <button
            type="button"
            onClick={() => void exportTallyXml()}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-2 text-xs text-charcoal hover:bg-ivory"
          >
            <Download className="h-3.5 w-3.5" />
            Tally XML
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-2 text-xs text-charcoal hover:bg-ivory"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-moss/30 bg-moss/10 px-4 py-2 text-xs text-moss">
          {notice}
        </div>
      )}

      {/* Account Switcher & Date Range */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-surface p-3 text-xs print:hidden">
        <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-ivory/40 p-1">
          {(
            [
              { id: 'all', label: 'All (Cash + UPI + Bank)' },
              { id: 'cash', label: 'Cash in Hand' },
              { id: 'upi', label: 'UPI Book' },
              { id: 'bank', label: 'Bank Book' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAccount(tab.id)}
              className={`rounded-md px-3 py-1 font-medium ${
                account === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              setFrom(today);
              setTo(today);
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
              setFrom(`${today.slice(0, 7)}-01`);
              setTo(today);
            }}
            className="rounded border border-[var(--color-border)] px-2.5 py-1 hover:bg-ivory"
          >
            This Month
          </button>
        </div>
      </div>

      {/* Tally 4-KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-stoneMuted">Opening Balance</div>
          <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
            {fmtDrCr(data?.openingBalance ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-moss">Total Receipts (Dr / In)</div>
          <div className="mt-1 text-xl font-semibold text-moss tabular-nums">
            {formatINR(data?.totalReceipts ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-crimson">Total Payments (Cr / Out)</div>
          <div className="mt-1 text-xl font-semibold text-crimson tabular-nums">
            {formatINR(data?.totalPayments ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-walnut/40 bg-walnut/10 p-4">
          <div className="text-xs font-medium text-walnut">Closing Balance</div>
          <div className="mt-1 text-xl font-bold text-charcoal tabular-nums">
            {fmtDrCr(data?.closingBalance ?? 0)}
          </div>
        </div>
      </div>

      {/* Columnar Tally Cashbook Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Particulars</th>
              <th className="px-3 py-2.5">Vch Type</th>
              <th className="px-3 py-2.5">Vch No.</th>
              <th className="px-3 py-2.5 text-right">Receipts (Dr)</th>
              <th className="px-3 py-2.5 text-right">Payments (Cr)</th>
              <th className="px-3 py-2.5 text-right">Balance</th>
              <th className="px-3 py-2.5 text-right print:hidden">Act</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            <tr className="bg-white/5 font-semibold">
              <td className="px-3 py-2.5">{from}</td>
              <td className="px-3 py-2.5" colSpan={5}>
                Opening Balance ({account === 'all' ? 'ALL: CASH + UPI + BANK' : account.toUpperCase()})
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {fmtDrCr(data?.openingBalance ?? 0)}
              </td>
              <td className="print:hidden" />
            </tr>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-stoneMuted">
                  No receipts or payments in this period yet. Press <strong>F6</strong> to record a Receipt or <strong>F5</strong> for Payment.
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr
                  key={e.id}
                  onClick={() => e.collectionId && navigate(`/accounts/invoices/${e.collectionId}`)}
                  className={e.collectionId ? 'cursor-pointer hover:bg-walnut/10' : 'hover:bg-ivory/40'}
                >
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">{e.date}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-charcoal">{e.particulars}</div>
                    <div className="max-w-xs truncate text-[10px] text-stoneMuted">
                      {e.narration || e.category}
                      {e.referenceNumber ? ` • Ref: ${e.referenceNumber}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="capitalize text-charcoal">{e.voucherType}</span>
                    <span
                      className={`ml-1.5 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                        e.account === 'upi'
                          ? 'bg-moss/15 text-moss'
                          : e.account === 'bank'
                            ? 'bg-walnut/20 text-walnut'
                            : 'bg-sandstone/20 text-sandstone'
                      }`}
                    >
                      {e.account}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-medium text-walnut">{e.voucherNo}</td>
                  <td className="px-3 py-2 text-right font-medium text-moss tabular-nums">
                    {e.debit > 0 ? formatINR(e.debit) : ''}
                  </td>
                  <td className="px-3 py-2 text-right font-medium text-crimson tabular-nums">
                    {e.credit > 0 ? formatINR(e.credit) : ''}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {fmtDrCr(e.runningBalance ?? 0)}
                  </td>
                  <td className="px-3 py-2 text-right print:hidden">
                    {e.editable ? (
                      <button
                        type="button"
                        onClick={() => deleteVoucherMutation.mutate(e.id)}
                        title="Delete manual voucher"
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
              <td className="px-3 py-3" colSpan={4}>
                Closing Balance
              </td>
              <td className="px-3 py-3 text-right text-moss tabular-nums">
                {formatINR(data?.totalReceipts ?? 0)}
              </td>
              <td className="px-3 py-3 text-right text-crimson tabular-nums">
                {formatINR(data?.totalPayments ?? 0)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {fmtDrCr(data?.closingBalance ?? 0)}
              </td>
              <td className="print:hidden" />
            </tr>
          </tbody>
        </table>
      </div>

      {/* Daily Credit & Partial-Paid Invoices Created in Calcy */}
      <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] bg-ivory/40 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-charcoal">
              Credit &amp; Partial-Paid Invoices ({data?.creditSummary?.count ?? 0})
            </h2>
            <p className="text-[11px] text-stoneMuted">
              Every invoice created in {from === to ? from : `${from} to ${to}`} where full amount is not yet paid (shown separately so your Cash Closing Balance stays exact).
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs tabular-nums">
            <span className="text-stoneMuted">
              Bill Total: <strong className="text-charcoal">{formatINR(data?.creditSummary?.totalBillValue ?? 0)}</strong>
            </span>
            <span className="text-stoneMuted">
              Advance Paid: <strong className="text-moss">{formatINR(data?.creditSummary?.totalAdvancePaid ?? 0)}</strong>
            </span>
            <span className="text-stoneMuted">
              Credit Due: <strong className="text-crimson">{formatINR(data?.creditSummary?.totalCreditDue ?? 0)}</strong>
            </span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/30 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Invoice #</th>
                <th className="px-3 py-2">Party</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Bill Total</th>
                <th className="px-3 py-2 text-right">Cash Paid</th>
                <th className="px-3 py-2 text-right">UPI / Bank</th>
                <th className="px-3 py-2 text-right">Credit Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {(data?.creditInvoices ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-stoneMuted">
                    No credit or partial-paid invoices created in this period.
                  </td>
                </tr>
              ) : (
                (data?.creditInvoices ?? []).map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => navigate(`/accounts/invoices/${inv.id}`)}
                    className="cursor-pointer hover:bg-walnut/10"
                  >
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{inv.date}</td>
                    <td className="px-3 py-2 font-semibold text-walnut">{inv.external_order_id}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-charcoal">{inv.customer_name}</div>
                      <div className="text-[10px] text-stoneMuted tabular-nums">{inv.customer_phone}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          inv.paid > 0 ? 'bg-sandstone/20 text-sandstone' : 'bg-crimson/15 text-crimson'
                        }`}
                      >
                        {inv.paid > 0 ? 'Advance' : 'Full Credit'}
                      </span>
                      <span className="ml-1 text-[9px] uppercase text-stoneMuted">
                        {inv.voucher_type}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-charcoal tabular-nums">
                      {formatINR(inv.total)}
                    </td>
                    <td className="px-3 py-2 text-right text-walnut tabular-nums">
                      {inv.cashPaid > 0 ? formatINR(inv.cashPaid) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-moss tabular-nums">
                      {inv.directPaid > 0 ? formatINR(inv.directPaid) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-crimson tabular-nums">
                      {formatINR(inv.due)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Voucher Modal (F4 / F5 / F6 / F7) */}
      {openVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold capitalize text-charcoal">
                New {vchForm.voucher_type} Voucher
              </h2>
              <button onClick={() => setOpenVoucher(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createVoucherMutation.mutate();
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Voucher Type</label>
                  <select
                    value={vchForm.voucher_type}
                    onChange={(e) =>
                      setVchForm({ ...vchForm, voucher_type: e.target.value as 'receipt' | 'payment' | 'contra' | 'journal' })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="receipt">Receipt (F6)</option>
                    <option value="payment">Payment (F5)</option>
                    <option value="contra">Contra Transfer (F4)</option>
                    <option value="journal">Journal (F7)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Date</label>
                  <input
                    type="date"
                    required
                    value={vchForm.voucher_date}
                    onChange={(e) => setVchForm({ ...vchForm, voucher_date: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">
                    {vchForm.voucher_type === 'contra' ? 'From Account' : 'Account'}
                  </label>
                  <select
                    value={vchForm.account}
                    onChange={(e) => setVchForm({ ...vchForm, account: e.target.value as 'cash' | 'upi' | 'bank' })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="cash">Cash in Hand</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Account</option>
                  </select>
                </div>
                {vchForm.voucher_type === 'contra' ? (
                  <div>
                    <label className="mb-1 block font-medium">To Account</label>
                    <select
                      value={vchForm.to_account}
                      onChange={(e) => setVchForm({ ...vchForm, to_account: e.target.value as 'cash' | 'upi' | 'bank' })}
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                    >
                      <option value="bank">Bank Account</option>
                      <option value="cash">Cash in Hand</option>
                      <option value="upi">UPI</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block font-medium">Amount (₹)</label>
                    <input
                      type="number"
                      required
                      min={0.01}
                      step="0.01"
                      value={vchForm.amount || ''}
                      onChange={(e) => setVchForm({ ...vchForm, amount: Number(e.target.value) })}
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                    />
                  </div>
                )}
              </div>
              {vchForm.voucher_type === 'contra' && (
                <div>
                  <label className="mb-1 block font-medium">Transfer Amount (₹)</label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="0.01"
                    value={vchForm.amount || ''}
                    onChange={(e) => setVchForm({ ...vchForm, amount: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              )}
              {vchForm.voucher_type !== 'contra' && (
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={vchForm.party_name}
                    onChange={(e) => setVchForm({ ...vchForm, party_name: e.target.value })}
                    placeholder="Party / Payee name"
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                  <input
                    value={vchForm.category}
                    onChange={(e) => setVchForm({ ...vchForm, category: e.target.value })}
                    placeholder="Category (e.g. Labour, Diesel)"
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              )}
              <input
                value={vchForm.reference_number}
                onChange={(e) => setVchForm({ ...vchForm, reference_number: e.target.value })}
                placeholder="UTR / Cheque / Receipt # (optional)"
                className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
              />
              <textarea
                rows={2}
                value={vchForm.narration}
                onChange={(e) => setVchForm({ ...vchForm, narration: e.target.value })}
                placeholder="Narration..."
                className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
              />
              <button
                type="submit"
                disabled={createVoucherMutation.isPending}
                className="w-full rounded-lg bg-walnut py-2 font-medium text-white hover:bg-walnut/90"
              >
                {createVoucherMutation.isPending ? 'Posting...' : 'Save Voucher'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Opening Balance Modal */}
      {openOpening && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Set Opening Balance</h2>
              <button onClick={() => setOpenOpening(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveOpeningMutation.mutate();
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block font-medium text-charcoal">Account</label>
                <select
                  value={openingForm.account}
                  onChange={(e) => {
                    const nextAcc = e.target.value as 'cash' | 'upi' | 'bank';
                    const existing = (query.data?.data?.openingRows ?? []).find(
                      (o) => o.account === nextAcc
                    );
                    setOpeningForm({
                      account: nextAcc,
                      as_of_date: existing?.as_of_date || (openingMode === 'fresh' ? from : `${today.slice(0, 4)}-04-01`),
                      opening_amount: Number(existing?.opening_amount ?? 0),
                      notes: existing?.notes ?? '',
                    });
                  }}
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                >
                  <option value="cash">Cash in Hand</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank Account</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-charcoal">Starting Mode</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOpeningMode('fresh');
                      setOpeningForm((f) => ({ ...f, as_of_date: from }));
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                      openingMode === 'fresh'
                        ? 'border-walnut bg-walnut/20 text-walnut'
                        : 'border-[var(--color-border)] bg-ivory text-stoneMuted hover:text-charcoal'
                    }`}
                  >
                    Start Fresh ({from})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpeningMode('carry');
                      setOpeningForm((f) => ({
                        ...f,
                        as_of_date: f.as_of_date >= from ? `${today.slice(0, 4)}-04-01` : f.as_of_date,
                      }));
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                      openingMode === 'carry'
                        ? 'border-walnut bg-walnut/20 text-walnut'
                        : 'border-[var(--color-border)] bg-ivory text-stoneMuted hover:text-charcoal'
                    }`}
                  >
                    Carry Previous Days
                  </button>
                </div>
              </div>

              {openingMode === 'carry' && (
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Carry Forward From Date</label>
                  <input
                    type="date"
                    required
                    value={openingForm.as_of_date}
                    onChange={(e) => setOpeningForm({ ...openingForm, as_of_date: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-charcoal">
                  Opening Balance Amount (₹)
                </label>
                <input
                  type="number"
                  required
                  step="0.01"
                  value={openingForm.opening_amount}
                  onChange={(e) => setOpeningForm({ ...openingForm, opening_amount: Number(e.target.value) })}
                  placeholder="Opening Balance ₹ (positive = Dr)"
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 font-semibold text-charcoal tabular-nums"
                />
              </div>

              <div className="rounded-lg border border-[var(--color-border)] bg-ivory/50 px-3 py-2 text-[11px] text-stoneMuted">
                {openingMode === 'fresh' ? (
                  <>
                    Starts <strong className="text-charcoal">{openingForm.account.toUpperCase()}</strong> on{' '}
                    <strong className="text-charcoal">{from}</strong> at exactly{' '}
                    <strong className="text-moss">{formatINR(openingForm.opening_amount || 0)}</strong>.
                    Entries before {from} will not be added.
                  </>
                ) : (
                  <>
                    Starts at <strong className="text-charcoal">{formatINR(openingForm.opening_amount || 0)}</strong> on{' '}
                    <strong className="text-charcoal">{openingForm.as_of_date}</strong> and adds all entries from
                    previous days up to {from}.
                  </>
                )}
              </div>

              <button
                type="submit"
                disabled={saveOpeningMutation.isPending}
                className="w-full rounded-lg bg-walnut py-2 font-medium text-white hover:bg-walnut/90"
              >
                {saveOpeningMutation.isPending ? 'Saving...' : 'Save Opening Balance'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tally CSV Import Modal */}
      {openImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Import Tally CSV Entries</h2>
              <button onClick={() => setOpenImport(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-stoneMuted">
              Paste CSV rows exported from Tally in this order:
              <br />
              <code>date,type(receipt|payment|contra|journal),account(cash|upi|bank),party,amount,narration,ref</code>
            </p>
            <form onSubmit={handleImportSubmit} className="mt-3 space-y-3 text-xs">
              <textarea
                rows={7}
                required
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'2026-12-28,receipt,cash,Ramesh,15000,Old balance,RCP-101\n2026-12-28,payment,bank,Transport Co,4500,Freight,UTR123'}
                className="w-full rounded border border-[var(--color-border)] bg-ivory p-2.5 font-mono text-[11px] text-charcoal"
              />
              <button
                type="submit"
                disabled={importMutation.isPending}
                className="w-full rounded-lg bg-walnut py-2 font-medium text-white hover:bg-walnut/90"
              >
                {importMutation.isPending ? 'Importing...' : 'Import Vouchers'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
