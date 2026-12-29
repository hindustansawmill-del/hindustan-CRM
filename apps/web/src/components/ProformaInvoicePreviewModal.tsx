import { formatINR } from '@hindustan-erp/ui';
import { Printer, X } from 'lucide-react';

interface ProformaMeta {
  invoiceNo?: string;
  eWayBillNo?: string;
  invoiceDate?: string;
  paymentTerms?: string;
  destination?: string;
  buyerOrderNo?: string;
  buyerOrderDate?: string;
  motorVehicleNo?: string;
  termsOfDelivery?: string;
  consignee?: {
    name?: string;
    address?: string;
    phone?: string;
    gstin?: string;
    state?: string;
    stateCode?: string;
  };
  buyer?: {
    name?: string;
    address?: string;
    phone?: string;
    gstin?: string;
    state?: string;
    stateCode?: string;
  };
  discountAmount?: number;
  advanceAmount?: number;
}

export interface ProformaPreviewItem {
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  customer_gstin?: string | null;
  customer_address: string | null;
  salesperson_name: string;
  total_order_amount: number;
  amount_collected_by_salesperson: number;
  customer_amount_paid_direct: number;
  payment_mode?: string;
  confirmed_at: string;
  invoice_status?: 'confirmed' | 'unconfirmed';
  invoice_items_json: Array<{
    sku?: string;
    name?: string;
    qty?: number;
    pieces?: number | null;
    cft?: number | null;
    unit?: string;
    rate?: number;
    grade?: string | null;
    cut_to_size?: string | null;
    amount?: number;
    _proforma?: ProformaMeta;
  }>;
}

export function ProformaInvoicePreviewModal({
  item,
  onClose,
}: {
  item: ProformaPreviewItem;
  onClose: () => void;
}) {
  const items = Array.isArray(item.invoice_items_json) ? item.invoice_items_json : [];
  const meta: ProformaMeta = items[0]?._proforma ?? {};

  const total = Number(item.total_order_amount ?? 0);
  const advance =
    Number(item.amount_collected_by_salesperson ?? 0) +
    Number(item.customer_amount_paid_direct ?? 0);
  const remaining = Math.max(0, total - advance);
  const totalPieces = items.reduce((acc, it) => acc + Number(it.pieces ?? 0), 0);
  const totalCft = items.reduce((acc, it) => acc + Number(it.cft ?? 0), 0);

  const formattedDate = new Date(
    meta.invoiceDate || item.confirmed_at || Date.now()
  ).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });

  const consignee = meta.consignee ?? {
    name: item.customer_name,
    address: item.customer_address || '',
    phone: item.customer_phone,
    gstin: item.customer_gstin || '',
    state: 'KARNATAKA',
    stateCode: '29',
  };

  const buyer = meta.buyer ?? {
    name: item.customer_name,
    address: item.customer_address || '',
    phone: item.customer_phone,
    gstin: item.customer_gstin || '',
    state: 'Karnataka',
    stateCode: '29',
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white text-black shadow-2xl">
        {/* Toolbar */}
        <div className="flex items-center justify-between border-b border-gray-200 bg-gray-100 px-4 py-2.5 print:hidden">
          <div className="text-xs font-semibold text-gray-700">
            Proforma Invoice Preview — {meta.invoiceNo || item.external_order_id}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded bg-[#355C7D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2a4a65]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-gray-600 hover:bg-gray-200 hover:text-black"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="overflow-y-auto p-6 text-[11px] leading-snug text-black">
          <div className="border-2 border-black">
            {/* Title */}
            <div className="relative border-b border-black py-1.5 text-center text-sm font-bold tracking-wide">
              PROFORMA INVOICE
              <span className="absolute right-2 top-1.5 border border-black px-2 py-0.5 text-[10px] font-bold uppercase">
                {(item.invoice_status ?? 'confirmed') === 'confirmed' ? 'SALES' : 'DRAFT'}
              </span>
            </div>

            {/* Company & Meta Grid */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-6 border-r border-black p-2.5">
                <div className="text-xs font-bold uppercase">
                  HINDUSTAN SAW MILLS AND WOOD INDUSTRIES
                </div>
                <div className="mt-0.5 text-[10px] text-gray-800">
                  #99/C INDUSTRIAL SUBURB 2ND STAGE
                </div>
                <div className="text-[10px] text-gray-800">
                  VISHVESHWARA NAGAR, MYSORE - 570008
                </div>
                <div className="text-[10px] text-gray-800">
                  ACCOUNTS: 7996222901 | hindustansawmill@gmail.com
                </div>
                <div className="mt-0.5 text-[10px] font-semibold">
                  GSTIN: 29APYPK6256P1ZL
                </div>
                <div className="text-[10px]">State: Karnataka, Code: 29</div>
              </div>
              <div className="col-span-6 grid grid-cols-2">
                <div className="border-b border-r border-black p-1.5">
                  <div className="text-[9px] text-gray-600">Invoice No.</div>
                  <div className="font-bold">{meta.invoiceNo || item.external_order_id}</div>
                </div>
                <div className="grid grid-cols-2 border-b border-black">
                  <div className="border-r border-black p-1.5">
                    <div className="text-[9px] text-gray-600">e-Way Bill No.</div>
                    <div className="font-semibold">{meta.eWayBillNo || ''}</div>
                  </div>
                  <div className="p-1.5">
                    <div className="text-[9px] text-gray-600">Dated</div>
                    <div className="font-bold">{formattedDate}</div>
                  </div>
                </div>
                <div className="border-b border-r border-black p-1.5">
                  <div className="text-[9px] text-gray-600">Mode/Terms of Payment</div>
                  <div className="font-bold uppercase">
                    {meta.paymentTerms || item.payment_mode || 'IMMEDIATE PAYMENT'}
                  </div>
                </div>
                <div className="border-b border-black p-1.5">
                  <div className="text-[9px] text-gray-600">Destination</div>
                  <div className="font-bold uppercase">{meta.destination || 'KARNATAKA'}</div>
                </div>
                <div className="border-b border-r border-black p-1.5">
                  <div className="text-[9px] text-gray-600">Buyer&apos;s Order No.</div>
                  <div className="font-semibold">{meta.buyerOrderNo || ''}</div>
                </div>
                <div className="border-b border-black p-1.5">
                  <div className="text-[9px] text-gray-600">Motor Vehicle No.</div>
                  <div className="font-semibold">{meta.motorVehicleNo || ''}</div>
                </div>
                <div className="col-span-2 p-1.5">
                  <div className="text-[9px] text-gray-600">Terms of Delivery</div>
                  <div className="whitespace-pre-line font-bold text-[10px]">
                    {meta.termsOfDelivery || 'TRANSPORTATION EXTRA\nAPPLICABLE GST EXTRA'}
                  </div>
                </div>
              </div>
            </div>

            {/* Consignee & Buyer */}
            <div className="grid grid-cols-2 border-b border-black">
              <div className="border-r border-black p-2.5">
                <div className="text-[10px] font-semibold text-gray-600">Consignee (Ship to)</div>
                <div className="font-bold">{consignee.name}</div>
                {consignee.address && <div>{consignee.address}</div>}
                <div>Contact No. : {consignee.phone}</div>
                <div>GSTIN/UIN : {consignee.gstin || ''}</div>
                <div>
                  State Name : {consignee.state || 'KARNATAKA'}, Code : {consignee.stateCode || '29'}
                </div>
              </div>
              <div className="p-2.5">
                <div className="text-[10px] font-semibold text-gray-600">Buyer (Bill to)</div>
                <div className="font-bold">{buyer.name}</div>
                {buyer.address && <div>{buyer.address}</div>}
                <div>Contact No. : {buyer.phone}</div>
                <div>GSTIN/UIN : {buyer.gstin || ''}</div>
                <div>
                  State Name : {buyer.state || 'Karnataka'}, Code : {buyer.stateCode || '29'}
                </div>
              </div>
            </div>

            {/* Measurement Table */}
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-black bg-gray-100 text-[10px] font-bold">
                  <th className="w-10 border-r border-black px-2 py-1.5 text-center">Sl No.</th>
                  <th className="border-r border-black px-2 py-1.5">Description of Goods</th>
                  <th className="w-24 border-r border-black px-2 py-1.5 text-right">
                    Quantity (PCS)
                  </th>
                  <th className="w-24 border-r border-black px-2 py-1.5 text-right">
                    Alt. Quantity (CFT)
                  </th>
                  <th className="w-24 border-r border-black px-2 py-1.5 text-right">Qty / Unit</th>
                  <th className="w-20 border-r border-black px-2 py-1.5 text-right">Rate</th>
                  <th className="w-12 border-r border-black px-2 py-1.5 text-center">per</th>
                  <th className="w-28 px-2 py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-gray-500">
                      No itemized rows synced for this invoice.
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => {
                    const qtyNum = Number(it.qty ?? 0);
                    const qtyDisplay = Number.isInteger(qtyNum)
                      ? String(qtyNum)
                      : qtyNum.toFixed(2);
                    return (
                      <tr key={idx} className="border-b border-gray-300">
                        <td className="border-r border-black px-2 py-1.5 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border-r border-black px-2 py-1.5">
                          <div className="font-bold uppercase">
                            {it.name || it.sku || 'TIMBER'}
                          </div>
                          {(it.cut_to_size || it.grade) && (
                            <div className="font-semibold text-[10px] text-gray-800">
                              {[it.cut_to_size, it.grade].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </td>
                        <td className="border-r border-black px-2 py-1.5 text-right tabular-nums">
                          {it.pieces ?? '—'}
                        </td>
                        <td className="border-r border-black px-2 py-1.5 text-right tabular-nums">
                          {it.cft ? Number(it.cft).toFixed(2) : ''}
                        </td>
                        <td className="border-r border-black px-2 py-1.5 text-right font-semibold tabular-nums">
                          {qtyDisplay} {(it.unit || '').toUpperCase()}
                        </td>
                        <td className="border-r border-black px-2 py-1.5 text-right tabular-nums">
                          {it.rate ? (Number(it.rate) / 100).toFixed(2) : '—'}
                        </td>
                        <td className="border-r border-black px-2 py-1.5 text-center uppercase">
                          {it.unit || '—'}
                        </td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                          {it.amount ? formatINR(Number(it.amount) / 100) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-black bg-blue-50/70 font-bold">
                  <td colSpan={2} className="border-r border-black px-2 py-1.5 text-right">
                    TOTAL MATERIALS
                  </td>
                  <td className="border-r border-black px-2 py-1.5 text-right tabular-nums">
                    {totalPieces > 0 ? `${totalPieces} PCS` : '—'}
                  </td>
                  <td className="border-r border-black px-2 py-1.5 text-right tabular-nums">
                    {totalCft > 0 ? `${totalCft.toFixed(2)} CFT` : ''}
                  </td>
                  <td colSpan={3} className="border-r border-black px-2 py-1.5" />
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(total)}</td>
                </tr>
                <tr className="border-t border-black font-bold text-green-700">
                  <td colSpan={7} className="border-r border-black px-2 py-1.5 text-right">
                    LESS: ADVANCE / COLLECTED
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">- {formatINR(advance)}</td>
                </tr>
                <tr className="border-t border-black bg-gray-100 text-xs font-bold">
                  <td colSpan={7} className="border-r border-black px-2 py-2 text-right">
                    AMOUNT TO BE PAID (REMAINING AMOUNT)
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatINR(remaining)}</td>
                </tr>
              </tfoot>
            </table>

            {/* Footer */}
            <div className="grid grid-cols-12 border-t border-black text-[10px]">
              <div className="col-span-5 border-r border-black p-2.5">
                <div className="font-bold">Company&apos;s Bank Details</div>
                <div>A/c Holder&apos;s Name: HINDUSTAN SAW MILLS AND WOOD INDUSTRIES 2024-25</div>
                <div>Bank Name: ICICI BANK</div>
              </div>
              <div className="col-span-3 border-r border-black p-2.5 text-center">
                <div className="font-semibold">Customer&apos;s Seal and Signature</div>
              </div>
              <div className="col-span-4 p-2.5 text-right">
                <div className="font-bold">
                  for HINDUSTAN SAW MILLS AND WOOD INDUSTRIES
                </div>
                <div className="mt-8 text-[9px] text-gray-600">Authorised Signatory</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
