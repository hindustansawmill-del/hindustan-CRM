import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Building2,
  Download,
  ExternalLink,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PartyOpeningBalanceModal,
  type PartyOpeningInfo,
} from '@/components/PartyOpeningBalanceModal';
import { apiFetch } from '@/services/api';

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
  netBalance: number;
  invoiceCount: number;
  lastDate: string | null;
}

interface LedgerLine {
  id: string;
  date: string;
  particulars: string;
  voucherType: string;
  voucherNo: string;
  debit: number;
  credit: number;
  runningBalance: number;
  invoiceUrl?: string | null;
  narration?: string;
}

interface LedgerDetailResponse {
  data: {
    party: {
      partyKey: string;
      name: string;
      phone: string;
      gstin: string | null;
      address: string | null;
    };
    openingBalance: number;
    openingInfo?: PartyOpeningInfo | null;
    totalDebit: number;
    totalCredit: number;
    closingBalance: number;
    entries: LedgerLine[];
  };
}

function fmtDrCr(amount: number): string {
  if (Math.abs(amount) < 0.01) return '₹0.00';
  return `${formatINR(Math.abs(amount))} ${amount >= 0 ? 'Dr' : 'Cr'}`;
}

export function LedgerPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'dr' | 'cr' | 'b2b' | 'settled'>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [openVoucher, setOpenVoucher] = useState(false);
  const [openOpeningModal, setOpenOpeningModal] = useState(false);
  const [vchForm, setVchForm] = useState({
    voucher_date: new Date().toISOString().slice(0, 10),
    voucher_type: 'receipt' as 'receipt' | 'payment',
    account: 'cash' as 'cash' | 'upi' | 'bank',
    amount: 0,
    reference_number: '',
    narration: '',
  });

  const listQuery = useQuery({
    queryKey: ['accounts-ledger', search, balanceFilter],
    queryFn: () =>
      apiFetch<{
        data: {
          totals: { totalReceivableDr: number; totalPayableCr: number; partyCount: number };
          parties: PartySummary[];
        };
      }>(
        `/accounts/ledger?balance=${balanceFilter}${
          search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ''
        }`
      ),
  });

  const parties = listQuery.data?.data?.parties ?? [];
  const totals = listQuery.data?.data?.totals;
  const activeKey = useMemo(
    () => selectedKey || parties[0]?.partyKey || null,
    [selectedKey, parties]
  );

  const detailQuery = useQuery({
    queryKey: ['accounts-ledger-detail', activeKey, from, to],
    queryFn: () =>
      apiFetch<LedgerDetailResponse>(
        `/accounts/ledger/${encodeURIComponent(activeKey!)}?from=${from}&to=${to}`
      ),
    enabled: Boolean(activeKey),
  });

  const detail = detailQuery.data?.data;

  const openInvoiceFromLedger = (line: LedgerLine) => {
    if (!line.id.startsWith('inv-') && !line.id.startsWith('pay-')) return;
    const colId = line.id.replace(/^(inv|pay)-/, '');
    navigate(`/accounts/invoices/${colId}`);
  };

  const voucherMutation = useMutation({
    mutationFn: () =>
      apiFetch('/accounts/vouchers', {
        method: 'POST',
        body: JSON.stringify({
          ...vchForm,
          party_name: detail?.party.name ?? '',
          party_phone: detail?.party.phone !== 'N/A' ? detail?.party.phone : null,
          category: vchForm.voucher_type === 'receipt' ? 'Customer Receipt' : 'Party Payment',
        }),
      }),
    onSuccess: () => {
      setOpenVoucher(false);
      setVchForm((f) => ({ ...f, amount: 0, reference_number: '', narration: '' }));
      qc.invalidateQueries({ queryKey: ['accounts-ledger'] });
      qc.invalidateQueries({ queryKey: ['accounts-ledger-detail', activeKey] });
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
      qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
    },
  });

  const exportCsv = () => {
    if (!detail) return;
    const rows = [
      ['Date', 'Particulars', 'Vch Type', 'Vch No.', 'Debit (Dr)', 'Credit (Cr)', 'Running Balance'],
      ['', 'Opening Balance', '', '', '', '', fmtDrCr(detail.openingBalance)],
      ...detail.entries.map((e) => [
        e.date,
        e.particulars,
        e.voucherType,
        e.voucherNo,
        e.debit > 0 ? e.debit.toFixed(2) : '',
        e.credit > 0 ? e.credit.toFixed(2) : '',
        fmtDrCr(e.runningBalance),
      ]),
      ['', 'Closing Balance', '', '', detail.totalDebit.toFixed(2), detail.totalCredit.toFixed(2), fmtDrCr(detail.closingBalance)],
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledger-${detail.party.name.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Party Ledger (Customer Profiles)
          </h1>
          <p className="text-sm text-stoneMuted">
            Tally-style Dr/Cr running account statement for every customer &amp; supplier.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs tabular-nums">
          <div className="rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2">
            <span className="text-stoneMuted">Total Receivable: </span>
            <strong className="text-crimson">{formatINR(totals?.totalReceivableDr ?? 0)} Dr</strong>
          </div>
          <div className="rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2">
            <span className="text-stoneMuted">Total Payable: </span>
            <strong className="text-moss">{formatINR(totals?.totalPayableCr ?? 0)} Cr</strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Directory */}
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 lg:col-span-4 print:hidden">
          <div className="relative mb-2.5">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stoneMuted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, or GSTIN..."
              className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 py-1.5 pl-8 pr-3 text-xs text-charcoal focus:border-walnut focus:outline-none"
            />
          </div>

          <div className="mb-3 flex flex-wrap gap-1 text-[10px]">
            {(['all', 'dr', 'cr', 'b2b', 'settled'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setBalanceFilter(f)}
                className={`rounded px-2 py-1 font-medium uppercase ${
                  balanceFilter === f ? 'bg-walnut text-white' : 'bg-white/5 text-stoneMuted hover:text-charcoal'
                }`}
              >
                {f === 'dr' ? 'Due (Dr)' : f === 'cr' ? 'Payable (Cr)' : f}
              </button>
            ))}
          </div>

          <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
            {parties.map((p) => (
              <button
                key={p.partyKey}
                type="button"
                onClick={() => setSelectedKey(p.partyKey)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  p.partyKey === activeKey
                    ? 'border-walnut bg-walnut/20'
                    : 'border-transparent hover:bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-charcoal">{p.name}</span>
                  <span
                    className={`shrink-0 text-[11px] font-semibold tabular-nums ${
                      p.netBalance > 0.01
                        ? 'text-crimson'
                        : p.netBalance < -0.01
                          ? 'text-moss'
                          : 'text-stoneMuted'
                    }`}
                  >
                    {fmtDrCr(p.netBalance)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[10px] text-stoneMuted">
                  <span>
                    {p.phone} {p.customerType === 'b2b' ? '• B2B' : ''}
                  </span>
                  <span>{p.invoiceCount} vch</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Tally Ledger Statement */}
        <div className="space-y-4 lg:col-span-8">
          {!detail ? (
            <div className="rounded-xl border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
              <BookOpen className="mx-auto mb-2 h-6 w-6 opacity-50" />
              Select a party on the left to view their Tally-style Ledger Statement.
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-charcoal">{detail.party.name}</h2>
                  <div className="mt-0.5 text-xs text-stoneMuted">
                    {detail.party.phone}
                    {detail.party.gstin ? ` • GSTIN: ${detail.party.gstin}` : ''}
                    {detail.party.address ? ` • ${detail.party.address}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                  <button
                    type="button"
                    onClick={() => activeKey && navigate(`/accounts/ledger/${encodeURIComponent(activeKey)}`)}
                    className="inline-flex items-center gap-1 rounded-lg bg-walnut px-3 py-1.5 text-xs font-medium text-white hover:bg-walnut/90"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenOpeningModal(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-walnut/40 bg-walnut/10 px-2.5 py-1.5 text-xs font-medium text-walnut hover:bg-walnut/20"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Opening Bal
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenVoucher(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-moss px-2.5 py-1.5 text-xs font-medium text-white hover:bg-moss/90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Receipt / Payment
                  </button>
                  {detail.party.phone && detail.party.phone !== 'N/A' && (
                    <a
                      href={`https://wa.me/${detail.party.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                        `Hello ${detail.party.name}, your current ledger balance with Hindustan Saw Mill is ${fmtDrCr(detail.closingBalance)}.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-moss/40 bg-moss/10 px-2.5 py-1.5 text-xs font-medium text-moss"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WA
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-xs text-charcoal hover:bg-ivory"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-xs text-charcoal hover:bg-ivory"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs print:hidden">
                <span className="text-stoneMuted">Period:</span>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="rounded border border-[var(--color-border)] bg-ivory px-2 py-1 text-charcoal"
                />
                <span className="text-stoneMuted">to</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="rounded border border-[var(--color-border)] bg-ivory px-2 py-1 text-charcoal"
                />
                {(from || to) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFrom('');
                      setTo('');
                    }}
                    className="text-walnut hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--color-border)]">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                    <tr>
                      <th className="px-2.5 py-2 whitespace-nowrap">Date</th>
                      <th className="px-2.5 py-2">Particulars</th>
                      <th className="px-2 py-2 whitespace-nowrap">Type</th>
                      <th className="px-2 py-2 whitespace-nowrap">Vch No.</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Debit (Dr)</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Credit (Cr)</th>
                      <th className="px-2.5 py-2 text-right whitespace-nowrap">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    <tr className="bg-white/5 font-medium">
                      <td className="px-2.5 py-2">—</td>
                      <td className="px-2.5 py-2" colSpan={5}>
                        Opening Balance
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                        {fmtDrCr(detail.openingBalance)}
                      </td>
                    </tr>
                    {detail.entries.map((e) => {
                      const isInvoiceRow = e.id.startsWith('inv-') || e.id.startsWith('pay-');
                      return (
                        <tr
                          key={e.id}
                          onClick={() => isInvoiceRow && void openInvoiceFromLedger(e)}
                          className={isInvoiceRow ? 'cursor-pointer hover:bg-walnut/10' : 'hover:bg-ivory/40'}
                        >
                          <td className="px-2.5 py-2 tabular-nums whitespace-nowrap">{e.date}</td>
                          <td className="px-2.5 py-2">
                            <div className="font-medium text-charcoal">{e.particulars}</div>
                            {e.narration && (
                              <div className="max-w-[190px] truncate text-[10px] text-stoneMuted">
                                {e.narration}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-stoneMuted whitespace-nowrap">{e.voucherType}</td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 font-medium text-walnut">
                              {e.voucherNo}
                              {e.invoiceUrl && (
                                <a
                                  href={e.invoiceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(ev) => ev.stopPropagation()}
                                >
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                            {e.debit > 0 ? formatINR(e.debit) : ''}
                          </td>
                          <td className="px-2 py-2 text-right text-moss tabular-nums whitespace-nowrap">
                            {e.credit > 0 ? formatINR(e.credit) : ''}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                            {fmtDrCr(e.runningBalance)}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-ivory/60 font-semibold text-charcoal">
                      <td className="px-2.5 py-2.5" colSpan={4}>
                        Closing Balance
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">
                        {formatINR(detail.totalDebit)}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">
                        {formatINR(detail.totalCredit)}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap ${
                          detail.closingBalance > 0
                            ? 'text-crimson'
                            : detail.closingBalance < 0
                              ? 'text-moss'
                              : 'text-charcoal'
                        }`}
                      >
                        {fmtDrCr(detail.closingBalance)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add Receipt / Payment against Party */}
      {openVoucher && detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">
                Entry for {detail.party.name}
              </h2>
              <button onClick={() => setOpenVoucher(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                voucherMutation.mutate();
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Voucher Type</label>
                  <select
                    value={vchForm.voucher_type}
                    onChange={(e) => setVchForm({ ...vchForm, voucher_type: e.target.value as 'receipt' | 'payment' })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="receipt">Receipt (F6) — Money In</option>
                    <option value="payment">Payment (F5) — Money Out</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Account</label>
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
              </div>
              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="mb-1 block font-medium">Amount (₹)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={vchForm.amount || ''}
                    onChange={(e) => setVchForm({ ...vchForm, amount: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>
              <input
                value={vchForm.reference_number}
                onChange={(e) => setVchForm({ ...vchForm, reference_number: e.target.value })}
                placeholder="Ref / UTR / Cheque # (optional)"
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
                disabled={voucherMutation.isPending}
                className="w-full rounded-lg bg-walnut py-2 font-medium text-white hover:bg-walnut/90"
              >
                {voucherMutation.isPending ? 'Saving...' : 'Post Voucher'}
              </button>
            </form>
          </div>
        </div>
      )}
      {openOpeningModal && detail && activeKey && (
        <PartyOpeningBalanceModal
          partyKey={activeKey}
          partyName={detail.party.name}
          existing={detail.openingInfo}
          onClose={() => setOpenOpeningModal(false)}
        />
      )}
    </div>
  );
}
