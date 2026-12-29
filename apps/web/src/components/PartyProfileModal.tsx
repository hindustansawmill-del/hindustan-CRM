import { formatINR } from '@hindustan-erp/ui';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  ExternalLink,
  Eye,
  FileText,
  MapPin,
  MessageCircle,
  Phone,
  Receipt,
  Truck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  InvoiceDetailModal,
  type FullInvoiceRecord,
} from '@/components/InvoiceDetailModal';
import { apiFetch } from '@/services/api';

interface PartyProfileResponse {
  data: {
    profile: {
      partyKey: string;
      name: string;
      altNames: string[];
      companyName: string | null;
      phone: string;
      gstin: string | null;
      customerType: 'b2b' | 'b2c';
      addresses: string[];
      creditLimit: number;
      creditTermsDays: number;
      species: string[];
      vehicles: string[];
    };
    summary: {
      salesTotal: number;
      purchaseTotal: number;
      totalPaid: number;
      cashTotal: number;
      upiTotal: number;
      bankTotal: number;
      totalDebit: number;
      totalCredit: number;
      netBalance: number;
      confirmedCount: number;
      unconfirmedCount: number;
      measurementCount: number;
      overdueCount: number;
      overdueAmount: number;
      totalPieces: number;
      totalCft: number;
      totalSqft: number;
      totalInvoices: number;
    };
    invoices: FullInvoiceRecord[];
    transactions: Array<{
      id: string;
      date: string;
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
    }>;
    followUps: Array<{
      id: string;
      channel: string;
      notes: string;
      created_at: string;
    }>;
    whatsappLogs: Array<{
      id: string;
      message_type: string;
      rendered_body: string;
      status: string;
      sent_at: string;
    }>;
  };
}

function fmtDrCr(val: number): string {
  if (Math.abs(val) < 0.01) return '₹0.00';
  return `${formatINR(Math.abs(val))} ${val >= 0 ? 'Dr' : 'Cr'}`;
}

export function PartyProfileModal({
  partyKey,
  onClose,
}: {
  partyKey: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'invoices' | 'transactions' | 'details'>('invoices');
  const [invFilter, setInvFilter] = useState<'all' | 'sales' | 'purchase' | 'enquiries' | 'measurement'>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<FullInvoiceRecord | null>(null);

  const query = useQuery({
    queryKey: ['party-full-profile', partyKey],
    queryFn: () =>
      apiFetch<PartyProfileResponse>(`/accounts/ledger/${encodeURIComponent(partyKey)}/profile`),
  });

  const data = query.data?.data;
  const profile = data?.profile;
  const summary = data?.summary;
  const allInvoices = data?.invoices ?? [];

  const filteredInvoices = allInvoices.filter((inv) => {
    const vType = inv.voucher_type ?? 'sales';
    const sMode = inv.sheet_mode ?? 'billing';
    const status = inv.invoice_status ?? 'confirmed';
    if (invFilter === 'measurement') return sMode === 'measurement';
    if (invFilter === 'purchase') return vType === 'purchase';
    if (invFilter === 'enquiries') return sMode === 'billing' && status !== 'confirmed';
    if (invFilter === 'sales') return vType === 'sales' && sMode === 'billing' && status === 'confirmed';
    return true;
  });

  return (
    <>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-5 backdrop-blur-sm">
        <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-surface shadow-2xl">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] bg-ivory/40 px-5 py-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Building2 className="h-5 w-5 text-walnut" />
                <h2 className="text-xl font-bold text-charcoal">
                  {profile?.name ?? 'Loading Profile...'}
                </h2>
                {profile && (
                  <span className="rounded bg-walnut/20 px-2 py-0.5 text-[10px] font-bold uppercase text-walnut">
                    {profile.customerType}
                  </span>
                )}
                {profile?.gstin && (
                  <span className="rounded bg-moss/15 px-2 py-0.5 text-[10px] font-semibold text-moss tabular-nums">
                    GSTIN: {profile.gstin}
                  </span>
                )}
              </div>
              {profile && (
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-stoneMuted">
                  <span className="tabular-nums">{profile.phone}</span>
                  {profile.addresses[0] && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {profile.addresses[0]}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {profile?.phone && profile.phone !== 'N/A' && (
                <>
                  <a
                    href={`tel:${profile.phone}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-1.5 text-xs font-medium text-charcoal hover:bg-ivory"
                  >
                    <Phone className="h-3.5 w-3.5 text-walnut" />
                    Call
                  </a>
                  <a
                    href={`https://wa.me/${profile.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                      `Hello ${profile.name}, your ledger balance with Hindustan Saw Mill is ${fmtDrCr(summary?.netBalance ?? 0)}.`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-moss/40 bg-moss/10 px-2.5 py-1.5 text-xs font-medium text-moss"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-stoneMuted hover:bg-white/10 hover:text-charcoal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {query.isLoading || !summary || !profile ? (
              <div className="py-12 text-center text-xs text-stoneMuted">
                Loading complete company profile...
              </div>
            ) : (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3">
                    <div className="text-[10px] text-stoneMuted">Net Balance</div>
                    <div
                      className={`mt-0.5 text-sm font-bold tabular-nums ${
                        summary.netBalance > 0
                          ? 'text-crimson'
                          : summary.netBalance < 0
                            ? 'text-moss'
                            : 'text-charcoal'
                      }`}
                    >
                      {fmtDrCr(summary.netBalance)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3">
                    <div className="text-[10px] text-stoneMuted">Sales Billed</div>
                    <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
                      {formatINR(summary.salesTotal)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3">
                    <div className="text-[10px] text-stoneMuted">Purchases</div>
                    <div className="mt-0.5 text-sm font-semibold text-sandstone tabular-nums">
                      {formatINR(summary.purchaseTotal)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3">
                    <div className="text-[10px] text-stoneMuted">Total Paid</div>
                    <div className="mt-0.5 text-sm font-semibold text-moss tabular-nums">
                      {formatINR(summary.totalPaid)}
                    </div>
                    <div className="truncate text-[9px] text-stoneMuted tabular-nums">
                      C:{Math.round(summary.cashTotal)} U:{Math.round(summary.upiTotal)} B:{Math.round(summary.bankTotal)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3">
                    <div className="text-[10px] text-stoneMuted">Total Volume</div>
                    <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
                      {summary.totalCft.toFixed(2)} CFT
                    </div>
                    <div className="text-[9px] text-stoneMuted tabular-nums">
                      {summary.totalPieces} pcs
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3">
                    <div className="text-[10px] text-stoneMuted">Sheets / Credit</div>
                    <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
                      {summary.totalInvoices} total
                    </div>
                    <div className="text-[9px] text-stoneMuted tabular-nums">
                      Limit: {formatINR(profile.creditLimit)}
                    </div>
                  </div>
                </div>

                {/* Profile Tabs */}
                <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-ivory/30 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setTab('invoices')}
                    className={`rounded-md px-3.5 py-1.5 font-medium ${
                      tab === 'invoices' ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
                    }`}
                  >
                    <FileText className="mr-1.5 inline h-3.5 w-3.5" />
                    Invoices &amp; Measurements ({allInvoices.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('transactions')}
                    className={`rounded-md px-3.5 py-1.5 font-medium ${
                      tab === 'transactions' ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
                    }`}
                  >
                    <Receipt className="mr-1.5 inline h-3.5 w-3.5" />
                    Transactions &amp; Payments ({data.transactions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('details')}
                    className={`rounded-md px-3.5 py-1.5 font-medium ${
                      tab === 'details' ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
                    }`}
                  >
                    Company Details &amp; Follow-ups ({data.followUps.length + data.whatsappLogs.length})
                  </button>
                </div>

                {/* Tab 1: All Invoices (click any for complete measurements!) */}
                {tab === 'invoices' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {(['all', 'sales', 'purchase', 'enquiries', 'measurement'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setInvFilter(f)}
                          className={`rounded px-2.5 py-1 font-medium capitalize ${
                            invFilter === f ? 'bg-walnut text-white' : 'bg-white/5 text-stoneMuted hover:text-charcoal'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-[var(--color-border)]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                          <tr>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Invoice #</th>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Items / Volume</th>
                            <th className="px-3 py-2 text-right">Total</th>
                            <th className="px-3 py-2 text-right">Paid</th>
                            <th className="px-3 py-2 text-right">Due</th>
                            <th className="px-3 py-2 text-right">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--color-border)]">
                          {filteredInvoices.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-8 text-center text-stoneMuted">
                                No invoices in this category.
                              </td>
                            </tr>
                          ) : (
                            filteredInvoices.map((inv) => {
                              const amt = Number(inv.total_order_amount ?? 0);
                              const paid =
                                Number(inv.amount_collected_by_salesperson ?? 0) +
                                Number(inv.customer_amount_paid_direct ?? 0);
                              const due = Math.max(0, amt - paid);
                              const itemCount = Array.isArray(inv.invoice_items_json)
                                ? inv.invoice_items_json.length
                                : 0;
                              return (
                                <tr
                                  key={inv.id}
                                  onClick={() => setSelectedInvoice(inv)}
                                  className="cursor-pointer hover:bg-walnut/10"
                                >
                                  <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                                    {String(inv.confirmed_at).slice(0, 10)}
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <div className="flex items-center gap-1.5 font-semibold text-walnut">
                                      {inv.external_order_id}
                                      {inv.invoice_url && (
                                        <a
                                          href={inv.invoice_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-stoneMuted">
                                      {inv.salesperson_name}
                                      {inv.vehicle_no ? ` • ${inv.vehicle_no}` : ''}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                        (inv.voucher_type ?? 'sales') === 'purchase'
                                          ? 'bg-sandstone/20 text-sandstone'
                                          : 'bg-moss/15 text-moss'
                                      }`}
                                    >
                                      {inv.sheet_mode === 'measurement'
                                        ? 'Measure'
                                        : inv.voucher_type ?? 'sales'}
                                    </span>
                                    <div className="mt-0.5 text-[9px] uppercase text-stoneMuted">
                                      {inv.invoice_status === 'confirmed' ? 'Confirmed' : 'Enquiry'}
                                    </div>
                                  </td>
                                  <td className="max-w-xs px-3 py-2.5">
                                    <div className="truncate text-charcoal">
                                      {inv.order_summary || '—'}
                                    </div>
                                    <div className="text-[10px] text-stoneMuted tabular-nums">
                                      {itemCount} rows
                                      {Number(inv.total_cft ?? 0) > 0
                                        ? ` • ${Number(inv.total_cft).toFixed(2)} CFT`
                                        : ''}
                                      {Number(inv.total_pieces ?? 0) > 0
                                        ? ` • ${inv.total_pieces} pcs`
                                        : ''}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-semibold text-charcoal tabular-nums">
                                    {formatINR(amt)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right text-moss tabular-nums">
                                    {paid > 0 ? formatINR(paid) : '—'}
                                  </td>
                                  <td
                                    className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                                      due > 0 ? 'text-crimson' : 'text-moss'
                                    }`}
                                  >
                                    {due > 0 ? formatINR(due) : 'Paid'}
                                  </td>
                                  <td className="px-3 py-2.5 text-right">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedInvoice(inv);
                                      }}
                                      className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[10px] font-medium text-white hover:bg-walnut/90"
                                    >
                                      <Eye className="h-3 w-3" />
                                      Measurements
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Tab 2: All Transactions & Payments */}
                {tab === 'transactions' && (
                  <div className="overflow-x-auto rounded-xl border border-[var(--color-border)]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Vch No.</th>
                          <th className="px-3 py-2">Mode</th>
                          <th className="px-3 py-2">Particulars</th>
                          <th className="px-3 py-2 text-right">Debit (Dr)</th>
                          <th className="px-3 py-2 text-right">Credit (Cr)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {data.transactions.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-stoneMuted">
                              No transactions recorded yet.
                            </td>
                          </tr>
                        ) : (
                          data.transactions.map((tx) => {
                            const linked = tx.invoiceId
                              ? allInvoices.find((i) => i.id === tx.invoiceId) ?? null
                              : null;
                            return (
                              <tr
                                key={tx.id}
                                onClick={() => linked && setSelectedInvoice(linked)}
                                className={linked ? 'cursor-pointer hover:bg-walnut/10' : 'hover:bg-ivory/30'}
                              >
                                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{tx.date}</td>
                                <td className="px-3 py-2 font-medium text-charcoal">{tx.type}</td>
                                <td className="px-3 py-2 font-medium text-walnut">{tx.voucherNo}</td>
                                <td className="px-3 py-2 text-[10px] uppercase text-stoneMuted">{tx.mode}</td>
                                <td className="px-3 py-2">
                                  <div className="text-charcoal">{tx.particulars}</div>
                                  {tx.narration && (
                                    <div className="max-w-xs truncate text-[10px] text-stoneMuted">
                                      {tx.narration}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {tx.debit > 0 ? formatINR(tx.debit) : ''}
                                </td>
                                <td className="px-3 py-2 text-right text-moss tabular-nums">
                                  {tx.credit > 0 ? formatINR(tx.credit) : ''}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Tab 3: Company Details, Species, Vehicles, Follow-ups & WA Logs */}
                {tab === 'details' && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-ivory/30 p-4 text-xs">
                      <h3 className="font-semibold text-charcoal">Company Info</h3>
                      <div>
                        <div className="text-stoneMuted">Alternate Names Seen on Sheets</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {profile.altNames.map((n) => (
                            <span key={n} className="rounded bg-white/10 px-2 py-0.5 text-charcoal">
                              {n}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-stoneMuted">Addresses</div>
                        {profile.addresses.length > 0 ? (
                          <ul className="mt-1 space-y-1 text-charcoal">
                            {profile.addresses.map((a) => (
                              <li key={a}>• {a}</li>
                            ))}
                          </ul>
                        ) : (
                          <div className="mt-0.5 text-stoneMuted">—</div>
                        )}
                      </div>
                      <div>
                        <div className="text-stoneMuted">Wood Species Traded</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {profile.species.length > 0 ? (
                            profile.species.map((s) => (
                              <span key={s} className="rounded bg-walnut/20 px-2 py-0.5 text-walnut">
                                {s}
                              </span>
                            ))
                          ) : (
                            <span className="text-stoneMuted">—</span>
                          )}
                        </div>
                      </div>
                      {profile.vehicles.length > 0 && (
                        <div>
                          <div className="flex items-center gap-1 text-stoneMuted">
                            <Truck className="h-3.5 w-3.5" /> Vehicles Used
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {profile.vehicles.map((v) => (
                              <span key={v} className="rounded bg-white/10 px-2 py-0.5 text-charcoal">
                                {v}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-ivory/30 p-4 text-xs">
                      <h3 className="font-semibold text-charcoal">
                        Follow-ups &amp; WhatsApp History
                      </h3>
                      {data.followUps.length === 0 && data.whatsappLogs.length === 0 ? (
                        <div className="text-stoneMuted">No follow-ups or WhatsApp logs yet.</div>
                      ) : (
                        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                          {data.followUps.map((f) => (
                            <div key={f.id} className="rounded border border-[var(--color-border)] bg-surface p-2.5">
                              <div className="flex justify-between text-[10px] text-stoneMuted">
                                <span className="font-semibold uppercase text-walnut">{f.channel}</span>
                                <span>{new Date(f.created_at).toLocaleString('en-IN')}</span>
                              </div>
                              <div className="mt-1 text-charcoal">{f.notes}</div>
                            </div>
                          ))}
                          {data.whatsappLogs.map((w) => (
                            <div key={w.id} className="rounded border border-moss/25 bg-surface p-2.5">
                              <div className="flex justify-between text-[10px] text-stoneMuted">
                                <span className="font-semibold uppercase text-moss">WhatsApp ({w.status})</span>
                                <span>{new Date(w.sent_at).toLocaleString('en-IN')}</span>
                              </div>
                              <div className="mt-1 text-charcoal">{w.rendered_body}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {selectedInvoice && (
        <InvoiceDetailModal
          invoice={selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </>
  );
}
