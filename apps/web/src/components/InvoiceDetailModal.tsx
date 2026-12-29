import { formatINR } from '@hindustan-erp/ui';
import {
  ExternalLink,
  FileCheck2,
  FileText,
  MapPin,
  MessageCircle,
  Printer,
  Truck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  ProformaInvoicePreviewModal,
  type ProformaPreviewItem,
} from '@/components/ProformaInvoicePreviewModal';

export interface FullInvoiceRecord {
  id: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  customer_gstin?: string | null;
  customer_company?: string | null;
  customer_address?: string | null;
  customer_type?: 'b2b' | 'b2c' | null;
  salesperson_name: string;
  salesperson_phone?: string | null;
  voucher_type?: 'sales' | 'purchase' | null;
  sheet_mode?: 'billing' | 'measurement' | null;
  log_type?: 'cut' | 'round' | null;
  invoice_status?: 'confirmed' | 'unconfirmed' | null;
  order_summary?: string | null;
  total_order_amount: number;
  amount_collected_by_salesperson: number;
  amount_handed_over?: number;
  balance_due_from_salesperson?: number;
  customer_amount_paid_direct: number;
  payment_method?: string | null;
  payment_mode?: string | null;
  payment_split?: { cash?: number; upi?: number; bank?: number } | null;
  discount_amount?: number;
  gst_percent?: number;
  gst_amount?: number;
  charges_total?: number;
  additional_charges?: Record<string, any> | null;
  ship_to?: {
    name?: string;
    phone?: string;
    address?: string;
    gstin?: string;
    district?: string;
    state?: string;
    stateCode?: string;
  } | null;
  is_imported?: boolean;
  vehicle_no?: string | null;
  boe_no?: string | null;
  container_no?: string | null;
  destination?: string | null;
  permit_meta?: { passNumber?: string; depot?: string; date?: string } | null;
  total_pieces?: number;
  total_cft?: number;
  total_sqft?: number;
  customer_due_date?: string | null;
  customer_required_date?: string | null;
  alterations?: string | null;
  execution_status?: string | null;
  dispatched_at?: string | null;
  confirmed_at: string;
  notes?: string | null;
  invoice_url?: string | null;
  invoice_items_json?: Array<{
    sku?: string;
    name?: string;
    qty?: number;
    pieces?: number | null;
    cft?: number | null;
    sqft?: number | null;
    unit?: string;
    rate?: number;
    grade?: string | null;
    cut_to_size?: string | null;
    amount?: number;
    _proforma?: Record<string, any>;
  }> | null;
}

export function InvoiceDetailModal({
  invoice,
  onClose,
}: {
  invoice: FullInvoiceRecord;
  onClose: () => void;
}) {
  const [showProforma, setShowProforma] = useState(false);

  const items = Array.isArray(invoice.invoice_items_json) ? invoice.invoice_items_json : [];
  const metaProforma = (items[0]?._proforma ?? {}) as {
    consignee?: Record<string, string>;
    buyer?: Record<string, string>;
    destination?: string;
    motorVehicleNo?: string;
    paymentTerms?: string;
    termsOfDelivery?: string;
  };

  const total = Number(invoice.total_order_amount ?? 0);
  const split = invoice.payment_split ?? {};
  const hasSplit = Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0) > 0;
  const cash = hasSplit ? Number(split.cash ?? 0) : Number(invoice.amount_collected_by_salesperson ?? 0);
  const upi = hasSplit ? Number(split.upi ?? 0) : Number(invoice.customer_amount_paid_direct ?? 0);
  const bank = hasSplit ? Number(split.bank ?? 0) : 0;
  const totalPaid = Number(invoice.amount_collected_by_salesperson ?? 0) + Number(invoice.customer_amount_paid_direct ?? 0);
  const due = Math.max(0, total - totalPaid);

  const itemsSubtotal = items.reduce((s, it) => s + Number(it.amount ?? 0) / 100, 0);
  const computedPieces =
    Number(invoice.total_pieces ?? 0) ||
    items.reduce((s, it) => s + Number(it.pieces ?? 0), 0);
  const computedCft =
    Number(invoice.total_cft ?? 0) ||
    items.reduce((s, it) => s + Number(it.cft ?? 0), 0);
  const computedSqft = Number(invoice.total_sqft ?? 0);

  const chargesObj = invoice.additional_charges ?? {};
  const chargeEntries = [
    ['Plaining & Milling', Number(chargesObj.planing ?? 0)],
    ['Sawing', Number(chargesObj.sawing ?? 0)],
    ['Carpentry', Number(chargesObj.carpentry ?? 0)],
    ['Transportation', Number(chargesObj.transportation ?? 0)],
    [String(chargesObj.otherLabel || 'Other Charges'), Number(chargesObj.other ?? 0)],
  ].filter(([, val]) => Number(val) > 0) as Array<[string, number]>;

  const shipTo =
    invoice.ship_to && (invoice.ship_to.name || invoice.ship_to.address || invoice.ship_to.gstin)
      ? invoice.ship_to
      : metaProforma.consignee;

  const isPurchase = (invoice.voucher_type ?? 'sales') === 'purchase';
  const waText = `Hello ${invoice.customer_name}, invoice details for ${invoice.external_order_id} (${formatINR(total)}).${due > 0 ? ` Balance due: ${formatINR(due)}.` : ' Status: Paid.'}${invoice.invoice_url ? ` View Invoice: ${invoice.invoice_url}` : ''}`;

  const proformaItem: ProformaPreviewItem = {
    external_order_id: invoice.external_order_id,
    customer_name: invoice.customer_name,
    customer_phone: invoice.customer_phone,
    customer_gstin: invoice.customer_gstin ?? null,
    customer_address: invoice.customer_address ?? null,
    salesperson_name: invoice.salesperson_name,
    total_order_amount: total,
    amount_collected_by_salesperson: Number(invoice.amount_collected_by_salesperson ?? 0),
    customer_amount_paid_direct: Number(invoice.customer_amount_paid_direct ?? 0),
    payment_mode: invoice.payment_method ?? invoice.payment_mode ?? 'cash',
    confirmed_at: invoice.confirmed_at,
    invoice_status: invoice.invoice_status ?? 'confirmed',
    invoice_items_json: items,
  };

  if (showProforma) {
    return (
      <ProformaInvoicePreviewModal
        item={proformaItem}
        onClose={() => setShowProforma(false)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] bg-ivory/40 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isPurchase ? 'bg-sandstone/20 text-sandstone' : 'bg-moss/15 text-moss'
                }`}
              >
                {isPurchase ? 'Purchase Bill' : 'Sales Invoice'}
              </span>
              <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-charcoal">
                {invoice.sheet_mode === 'measurement' ? 'Measurement Sheet' : invoice.invoice_status === 'confirmed' ? 'Confirmed' : 'Enquiry'}
              </span>
              <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-stoneMuted">
                {invoice.log_type === 'round' ? 'Round Logs' : 'Sawn / Cut Timber'}
              </span>
              {invoice.customer_type && (
                <span className="rounded bg-walnut/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-walnut">
                  {invoice.customer_type}
                </span>
              )}
              {invoice.is_imported && (
                <span className="rounded bg-walnut/20 px-2 py-0.5 text-[10px] font-semibold text-walnut">
                  Imported
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-xl font-bold text-charcoal">
              {invoice.external_order_id}
            </h2>
            <p className="text-xs text-stoneMuted">
              Date: {String(invoice.confirmed_at).slice(0, 10)} • Staff:{' '}
              <span className="text-charcoal">{invoice.salesperson_name || 'Unassigned'}</span>
              {invoice.execution_status ? ` • Status: ${invoice.execution_status.replace('_', ' ')}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {invoice.invoice_url && (
              <a
                href={invoice.invoice_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-walnut px-3 py-1.5 text-xs font-medium text-white hover:bg-walnut/90"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in Calcy
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowProforma(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-ivory"
            >
              <Printer className="h-3.5 w-3.5" />
              Proforma / Print
            </button>
            {invoice.customer_phone && invoice.customer_phone !== 'N/A' && (
              <a
                href={`https://wa.me/${invoice.customer_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(waText)}`}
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
              onClick={onClose}
              className="rounded-lg p-1.5 text-stoneMuted hover:bg-white/10 hover:text-charcoal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Bill To / Ship To / Transport */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3.5">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-walnut">
                Bill To / Party
              </div>
              <div className="text-sm font-semibold text-charcoal">{invoice.customer_name}</div>
              <div className="mt-0.5 text-stoneMuted tabular-nums">{invoice.customer_phone}</div>
              {invoice.customer_gstin && (
                <div className="mt-1 inline-block rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss tabular-nums">
                  GSTIN: {invoice.customer_gstin}
                </div>
              )}
              {invoice.customer_address && (
                <div className="mt-1.5 text-[11px] text-charcoal/85">{invoice.customer_address}</div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3.5">
              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-walnut">
                <MapPin className="h-3 w-3" />
                Ship To / Consignee
              </div>
              {shipTo?.name || shipTo?.address ? (
                <>
                  <div className="text-sm font-semibold text-charcoal">
                    {shipTo.name || invoice.customer_name}
                  </div>
                  {shipTo.phone && <div className="text-stoneMuted tabular-nums">{shipTo.phone}</div>}
                  {shipTo.gstin && (
                    <div className="mt-1 inline-block rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss">
                      GSTIN: {shipTo.gstin}
                    </div>
                  )}
                  <div className="mt-1 text-[11px] text-charcoal/85">
                    {[shipTo.address, shipTo.district, shipTo.state].filter(Boolean).join(', ')}
                  </div>
                </>
              ) : (
                <div className="text-stoneMuted">Same as Bill To</div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3.5">
              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-walnut">
                <Truck className="h-3 w-3" />
                Dispatch / Permit / BOE
              </div>
              <div className="space-y-1 text-[11px]">
                <div>
                  <span className="text-stoneMuted">Vehicle: </span>
                  <strong className="text-charcoal">
                    {invoice.vehicle_no || metaProforma.motorVehicleNo || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-stoneMuted">Destination: </span>
                  <strong className="text-charcoal">
                    {invoice.destination || metaProforma.destination || '—'}
                  </strong>
                </div>
                {invoice.boe_no && (
                  <div>
                    <span className="text-stoneMuted">BOE No: </span>
                    <strong className="text-charcoal">{invoice.boe_no}</strong>
                  </div>
                )}
                {invoice.container_no && (
                  <div>
                    <span className="text-stoneMuted">Container: </span>
                    <strong className="text-charcoal">{invoice.container_no}</strong>
                  </div>
                )}
                {invoice.permit_meta?.passNumber && (
                  <div className="inline-flex items-center gap-1 rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss">
                    <FileCheck2 className="h-3 w-3" />
                    Form 29 Pass: {invoice.permit_meta.passNumber}
                  </div>
                )}
                {invoice.customer_due_date && (
                  <div>
                    <span className="text-stoneMuted">Due Date: </span>
                    <strong className="text-crimson">{invoice.customer_due_date}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Complete Measurements Table */}
          <div className="overflow-hidden rounded-xl border border-[var(--color-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] bg-ivory/60 px-4 py-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-charcoal">
                <FileText className="h-4 w-4 text-walnut" />
                Complete Line-by-Line Measurements ({items.length} rows)
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] font-medium text-stoneMuted tabular-nums">
                {computedPieces > 0 && (
                  <span>
                    Pieces: <strong className="text-charcoal">{computedPieces}</strong>
                  </span>
                )}
                {computedCft > 0 && (
                  <span>
                    CFT: <strong className="text-charcoal">{computedCft.toFixed(4)}</strong>
                  </span>
                )}
                {computedSqft > 0 && (
                  <span>
                    SQFT: <strong className="text-charcoal">{computedSqft.toFixed(2)}</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--color-border)] bg-ivory/40 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Species / Item</th>
                    <th className="px-3 py-2">Grade / Slab</th>
                    <th className="px-3 py-2">Measurements (L × W × T / Girth)</th>
                    <th className="px-3 py-2 text-right">Pcs</th>
                    <th className="px-3 py-2 text-right">CFT</th>
                    <th className="px-3 py-2 text-right">Qty / Unit</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-6 text-center text-stoneMuted">
                        {invoice.order_summary || 'No detailed measurement rows found.'}
                      </td>
                    </tr>
                  ) : (
                    items.map((it, idx) => {
                      const qty = Number(it.qty ?? 0);
                      const qtyStr = Number.isInteger(qty) ? String(qty) : qty.toFixed(3);
                      return (
                        <tr key={idx} className="hover:bg-ivory/30">
                          <td className="px-3 py-2 text-stoneMuted tabular-nums">{idx + 1}</td>
                          <td className="px-3 py-2 font-medium text-charcoal">
                            {it.name || it.sku || 'Timber Item'}
                          </td>
                          <td className="px-3 py-2 text-stoneMuted">{it.grade || '—'}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-charcoal">
                            {it.cut_to_size || '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {it.pieces != null && Number(it.pieces) > 0 ? it.pieces : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {it.cft != null && Number(it.cft) > 0 ? Number(it.cft).toFixed(4) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                            {qtyStr} {it.unit ?? ''}
                          </td>
                          <td className="px-3 py-2 text-right text-stoneMuted tabular-nums">
                            {it.rate ? formatINR(Number(it.rate) / 100) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-charcoal tabular-nums">
                            {it.amount ? formatINR(Number(it.amount) / 100) : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals, Charges & Payment Breakdown */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-4 space-y-2 tabular-nums">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-walnut">
                Payment Breakdown (Cash / UPI / Bank)
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-lg border border-[var(--color-border)] bg-surface p-2.5 text-center">
                  <div className="text-[10px] text-stoneMuted">Cash</div>
                  <div className="text-sm font-semibold text-walnut">{formatINR(cash)}</div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-surface p-2.5 text-center">
                  <div className="text-[10px] text-stoneMuted">UPI</div>
                  <div className="text-sm font-semibold text-moss">{formatINR(upi)}</div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-surface p-2.5 text-center">
                  <div className="text-[10px] text-stoneMuted">Bank</div>
                  <div className="text-sm font-semibold text-moss">{formatINR(bank)}</div>
                </div>
              </div>
              <div className="flex justify-between pt-2 text-xs">
                <span className="text-stoneMuted">Total Paid</span>
                <strong className="text-moss">{formatINR(totalPaid)}</strong>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-stoneMuted">Balance Due</span>
                <strong className={due > 0 ? 'text-crimson' : 'text-moss'}>
                  {due > 0 ? formatINR(due) : 'Paid in Full'}
                </strong>
              </div>
              {Number(invoice.balance_due_from_salesperson ?? 0) > 0 && (
                <div className="flex justify-between border-t border-[var(--color-border)] pt-2 text-xs">
                  <span className="text-stoneMuted">Cash Pending w/ Staff</span>
                  <strong className="text-crimson">
                    {formatINR(Number(invoice.balance_due_from_salesperson ?? 0))}
                  </strong>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-4 space-y-1.5 tabular-nums">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-walnut">
                Bill Summary
              </div>
              <div className="flex justify-between">
                <span className="text-stoneMuted">Items Subtotal</span>
                <span>{formatINR(itemsSubtotal > 0 ? itemsSubtotal : total)}</span>
              </div>
              {chargeEntries.map(([label, val]) => (
                <div key={label} className="flex justify-between">
                  <span className="text-stoneMuted">{label}</span>
                  <span>+ {formatINR(val)}</span>
                </div>
              ))}
              {Number(invoice.discount_amount ?? 0) > 0 && (
                <div className="flex justify-between text-moss">
                  <span>Discount</span>
                  <span>− {formatINR(Number(invoice.discount_amount ?? 0))}</span>
                </div>
              )}
              {Number(invoice.gst_amount ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-stoneMuted">
                    GST ({Number(invoice.gst_percent ?? 0)}%)
                  </span>
                  <span>+ {formatINR(Number(invoice.gst_amount ?? 0))}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[var(--color-border)] pt-2 text-sm font-bold text-charcoal">
                <span>Grand Total</span>
                <span>{formatINR(total)}</span>
              </div>
            </div>
          </div>

          {(invoice.notes || invoice.alterations) && (
            <div className="rounded-xl border border-[var(--color-border)] bg-ivory/30 p-3.5 text-xs">
              {invoice.alterations && (
                <div className="mb-1">
                  <strong className="text-sandstone">Alterations: </strong>
                  <span>{invoice.alterations}</span>
                </div>
              )}
              {invoice.notes && (
                <div>
                  <strong className="text-stoneMuted">Notes: </strong>
                  <span>{invoice.notes}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
