import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  ImagePlus,
  MapPin,
  MessageCircle,
  Printer,
  Save,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AssignTaskButton } from '@/components/AssignTaskButton';
import type { FullInvoiceRecord } from '@/components/InvoiceDetailModal';
import {
  ProformaInvoicePreviewModal,
  type ProformaPreviewItem,
} from '@/components/ProformaInvoicePreviewModal';
import { apiFetch } from '@/services/api';

interface InvoiceAttachment {
  id: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  public_url: string;
  created_at: string;
}

export function InvoiceDetailPage() {
  const { invoiceId = '' } = useParams<{ invoiceId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showProforma, setShowProforma] = useState(false);
  const [showReconciliation, setShowReconciliation] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [payForm, setPayForm] = useState({
    payment_mode: 'credit' as 'full' | 'advance' | 'credit',
    payment_method: 'cash' as 'cash' | 'upi' | 'bank' | 'split',
    cash: 0,
    upi: 0,
    bank: 0,
    total_order_amount: 0,
    discount_amount: 0,
    is_confirmed: true,
    upi_reference: '',
    customer_due_date: '',
    payment_note: '',
  });

  const query = useQuery({
    queryKey: ['account-invoice-detail', invoiceId],
    queryFn: () => apiFetch<{ data: FullInvoiceRecord }>(`/accounts/invoices/${invoiceId}`),
    enabled: Boolean(invoiceId),
  });

  const attachmentsQuery = useQuery({
    queryKey: ['invoice-attachments', invoiceId],
    queryFn: () =>
      apiFetch<{ data: InvoiceAttachment[] }>(`/accounts/invoices/${invoiceId}/attachments`),
    enabled: Boolean(invoiceId),
  });

  const savePaymentMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ data: FullInvoiceRecord; calcyPush?: { pushed: boolean; error?: string } }>(
        `/accounts/invoices/${invoiceId}/update-payment`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            payment_mode: payForm.payment_mode,
            payment_method: payForm.payment_method,
            payment_split: {
              cash: payForm.cash,
              upi: payForm.upi,
              bank: payForm.bank,
            },
            total_order_amount: payForm.total_order_amount,
            discount_amount: payForm.discount_amount,
            is_confirmed: payForm.is_confirmed,
            upi_reference: payForm.upi_reference || null,
            customer_due_date: payForm.customer_due_date || null,
            payment_note: payForm.payment_note || null,
          }),
        }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['account-invoice-detail', invoiceId] });
      qc.invalidateQueries({ queryKey: ['party-full-profile'] });
      qc.invalidateQueries({ queryKey: ['accounts-ledger'] });
      qc.invalidateQueries({ queryKey: ['accounts-ledger-detail'] });
      qc.invalidateQueries({ queryKey: ['accounts-daily-invoices'] });
      qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
      qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
      qc.invalidateQueries({ queryKey: ['accounts-followups'] });
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setEditing(false);
      const push = res.calcyPush;
      setNotice({
        ok: true,
        text: push?.pushed
          ? 'Saved & synced live back to Hindustan Calcy!'
          : `Saved in CRM.${push?.error ? ` Calcy sync note: ${push.error}` : ''}`,
      });
    },
    onError: (err) => {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save payment update',
      });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (payload: { file_name: string; mime_type: string; data_base64: string }) =>
      apiFetch(`/accounts/invoices/${invoiceId}/attachments`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoice-attachments', invoiceId] });
      setNotice({ ok: true, text: 'Image / receipt uploaded and attached to this invoice.' });
    },
    onError: (err) => {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Upload failed',
      });
    },
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attId: string) =>
      apiFetch(`/accounts/invoices/${invoiceId}/attachments/${attId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoice-attachments', invoiceId] });
    },
  });

  const invoice = query.data?.data;
  const attachments = attachmentsQuery.data?.data ?? [];

  const openEditor = () => {
    if (!invoice) return;
    const total = Number(invoice.total_order_amount ?? 0);
    const s = invoice.payment_split ?? {};
    const hasSplit = Number(s.cash ?? 0) + Number(s.upi ?? 0) + Number(s.bank ?? 0) > 0;
    const cash = hasSplit ? Number(s.cash ?? 0) : Number(invoice.amount_collected_by_salesperson ?? 0);
    const upi = hasSplit ? Number(s.upi ?? 0) : Number(invoice.customer_amount_paid_direct ?? 0);
    const bank = hasSplit ? Number(s.bank ?? 0) : 0;
    const totalPaid = cash + upi + bank;

    const rawMethod = String(invoice.payment_method ?? invoice.payment_mode ?? '').toLowerCase();
    const method: 'cash' | 'upi' | 'bank' | 'split' =
      rawMethod === 'split'
        ? 'split'
        : rawMethod === 'upi'
          ? 'upi'
          : rawMethod === 'bank'
            ? 'bank'
            : [cash > 0, upi > 0, bank > 0].filter(Boolean).length > 1
              ? 'split'
              : 'cash';

    const mode: 'full' | 'advance' | 'credit' =
      totalPaid <= 0 ? 'credit' : total > 0 && totalPaid >= total ? 'full' : 'advance';

    setPayForm({
      payment_mode: mode,
      payment_method: method,
      cash,
      upi,
      bank,
      total_order_amount: total,
      discount_amount: Number(invoice.discount_amount ?? 0),
      is_confirmed: (invoice.invoice_status ?? 'confirmed') === 'confirmed',
      upi_reference: String((invoice as { upi_reference?: string | null }).upi_reference ?? ''),
      customer_due_date: String(invoice.customer_due_date ?? ''),
      payment_note: String(
        (invoice as { accounts_decision_notes?: string | null }).accounts_decision_notes ?? ''
      ),
    });
    setEditing(true);
    setNotice(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setNotice({ ok: false, text: 'File must be smaller than 10 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      uploadMutation.mutate({
        file_name: file.name,
        mime_type: file.type || 'image/jpeg',
        data_base64: dataUrl,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  if (query.isLoading) {
    return (
      <div className="rounded-xl border border-[var(--color-border)] bg-surface p-12 text-center text-xs text-stoneMuted">
        Loading invoice details &amp; measurements...
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-1.5 text-xs text-charcoal"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
          Invoice not found.
        </div>
      </div>
    );
  }

  const items = Array.isArray(invoice.invoice_items_json) ? invoice.invoice_items_json : [];
  const metaProforma = (items[0]?._proforma ?? {}) as {
    consignee?: Record<string, string>;
    destination?: string;
    motorVehicleNo?: string;
  };

  const total = Number(invoice.total_order_amount ?? 0);
  const split = invoice.payment_split ?? {};
  const hasSplit = Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0) > 0;
  const cash = hasSplit ? Number(split.cash ?? 0) : Number(invoice.amount_collected_by_salesperson ?? 0);
  const upi = hasSplit ? Number(split.upi ?? 0) : Number(invoice.customer_amount_paid_direct ?? 0);
  const bank = hasSplit ? Number(split.bank ?? 0) : 0;
  const totalPaid =
    Number(invoice.amount_collected_by_salesperson ?? 0) +
    Number(invoice.customer_amount_paid_direct ?? 0);
  const due = Math.max(0, total - totalPaid);

  const splitSum = payForm.cash + payForm.upi + payForm.bank;
  const splitDiff = Math.round((payForm.total_order_amount - splitSum) * 100) / 100;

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

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-ivory"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <AssignTaskButton
            linkedType="invoice"
            linkedId={invoice.id}
            linkedLabel={`Invoice ${invoice.external_order_id}`}
            linkedUrl={`/accounts/invoices/${invoice.id}`}
            defaultTitle={`Follow up ${invoice.external_order_id} (${invoice.customer_name})`}
          />
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex items-center gap-1 rounded-lg bg-moss px-3 py-1.5 text-xs font-medium text-white hover:bg-moss/90"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Update Price / Payment
          </button>
          {Number(invoice.gst_amount ?? 0) > 0 && Number(invoice.gst_percent ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setShowReconciliation(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-sandstone/40 bg-sandstone/10 px-3 py-1.5 text-xs font-medium text-sandstone hover:bg-sandstone/20 print:hidden"
            >
              <FileText className="h-3.5 w-3.5" />
              Open Breakdown
            </button>
          )}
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
              className="inline-flex items-center gap-1 rounded-lg border border-moss/40 bg-moss/10 px-3 py-1.5 text-xs font-medium text-moss"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${
            notice.ok
              ? 'border-moss/30 bg-moss/10 text-moss'
              : 'border-crimson/30 bg-crimson/10 text-crimson'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Invoice Header */}
      <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
              isPurchase ? 'bg-sandstone/20 text-sandstone' : 'bg-moss/15 text-moss'
            }`}
          >
            {isPurchase ? 'Purchase Bill' : 'Sales Invoice'}
          </span>
          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-charcoal">
            {invoice.sheet_mode === 'measurement'
              ? 'Measurement Sheet'
              : invoice.invoice_status === 'confirmed'
                ? 'Confirmed'
                : 'Enquiry'}
          </span>
          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-stoneMuted">
            {invoice.log_type === 'round' ? 'Round Logs' : 'Sawn / Cut Timber'}
          </span>
          {invoice.customer_type && (
            <span className="rounded bg-walnut/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-walnut">
              {invoice.customer_type}
            </span>
          )}
          {invoice.payment_method && (
            <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-charcoal">
              Method: {invoice.payment_method}
            </span>
          )}
          {invoice.is_imported && (
            <span className="rounded bg-walnut/20 px-2 py-0.5 text-[10px] font-semibold text-walnut">
              Imported
            </span>
          )}
        </div>
        <h1 className="mt-2 text-2xl font-bold text-charcoal">{invoice.external_order_id}</h1>
        <p className="mt-0.5 text-xs text-stoneMuted">
          Date: {String(invoice.confirmed_at).slice(0, 10)} • Staff:{' '}
          <span className="text-charcoal">{invoice.salesperson_name || 'Unassigned'}</span>
          {invoice.execution_status ? ` • Status: ${invoice.execution_status.replace('_', ' ')}` : ''}
        </p>
      </div>

      {/* Inline Calcy-Matched Payment & Price Editor */}
      {editing && (
        <div className="rounded-xl border border-moss/40 bg-surface p-5 shadow-lg space-y-4 text-xs print:hidden">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-charcoal">
                Update Quotation Price &amp; Payment (Synced with Calcy)
              </h2>
              <p className="text-[11px] text-stoneMuted">
                Uses Calcy&apos;s exact variables: <code>paymentMode</code>, <code>paymentMethod</code>, <code>paymentSplit (Cash / UPI / Bank)</code>, <code>discount</code>, and <code>isConfirmed</code>.
              </p>
            </div>
            <button onClick={() => setEditing(false)} className="text-stoneMuted hover:text-charcoal">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-charcoal">Quotation / Grand Total (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={payForm.total_order_amount}
                onChange={(e) => setPayForm({ ...payForm, total_order_amount: Number(e.target.value) })}
                className="w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-charcoal">Discount (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={payForm.discount_amount}
                onChange={(e) => setPayForm({ ...payForm, discount_amount: Number(e.target.value) })}
                className="w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-charcoal">Order Status</label>
              <div className="inline-flex w-full rounded border border-[var(--color-border)] bg-ivory p-0.5">
                <button
                  type="button"
                  onClick={() => setPayForm({ ...payForm, is_confirmed: false })}
                  className={`flex-1 rounded py-1 font-medium ${!payForm.is_confirmed ? 'bg-sandstone text-black' : 'text-stoneMuted'}`}
                >
                  Enquiry
                </button>
                <button
                  type="button"
                  onClick={() => setPayForm({ ...payForm, is_confirmed: true })}
                  className={`flex-1 rounded py-1 font-medium ${payForm.is_confirmed ? 'bg-moss text-white' : 'text-stoneMuted'}`}
                >
                  Confirmed
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-charcoal">Quick Payment Status</label>
              <div className="inline-flex w-full rounded border border-[var(--color-border)] bg-ivory p-0.5">
                {(['full', 'advance', 'credit'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      setPayForm((f) => ({
                        ...f,
                        payment_mode: m,
                        ...(m === 'credit'
                          ? { cash: 0, upi: 0, bank: 0 }
                          : m === 'full' && f.payment_method !== 'split'
                            ? {
                                cash: f.payment_method === 'cash' ? f.total_order_amount : 0,
                                upi: f.payment_method === 'upi' ? f.total_order_amount : 0,
                                bank: f.payment_method === 'bank' ? f.total_order_amount : 0,
                              }
                            : {}),
                      }))
                    }
                    className={`flex-1 rounded py-1.5 font-medium capitalize ${
                      payForm.payment_mode === m ? 'bg-walnut text-white' : 'text-stoneMuted'
                    }`}
                  >
                    {m === 'full' ? 'Full Paid' : m === 'advance' ? 'Advance' : 'Credit'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-charcoal">Paid By</label>
              <div className="inline-flex w-full rounded border border-[var(--color-border)] bg-ivory p-0.5">
                {(['cash', 'upi', 'bank', 'split'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() =>
                      setPayForm((f) => {
                        const nextMode = f.payment_mode === 'credit' ? 'advance' : f.payment_mode;
                        return {
                          ...f,
                          payment_mode: nextMode,
                          payment_method: method,
                          ...(nextMode === 'full' && method !== 'split'
                            ? {
                                cash: method === 'cash' ? f.total_order_amount : 0,
                                upi: method === 'upi' ? f.total_order_amount : 0,
                                bank: method === 'bank' ? f.total_order_amount : 0,
                              }
                            : {}),
                        };
                      })
                    }
                    className={`flex-1 rounded py-1.5 font-medium uppercase ${
                      payForm.payment_method === method ? 'bg-walnut text-white' : 'text-stoneMuted'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Always-visible Cash / UPI / Bank Amount Inputs */}
          <div className="rounded-lg border border-walnut/40 bg-ivory/40 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-charcoal">
                Enter Amount Paid (Cash / UPI / Bank)
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  Math.abs(splitDiff) < 0.01
                    ? 'bg-moss/20 text-moss'
                    : splitDiff > 0
                      ? 'bg-sandstone/20 text-sandstone'
                      : 'bg-crimson/20 text-crimson'
                }`}
              >
                {Math.abs(splitDiff) < 0.01
                  ? 'Full Paid ✓'
                  : splitDiff > 0
                    ? `Balance Due: ${formatINR(splitDiff)}`
                    : `Excess: ${formatINR(Math.abs(splitDiff))}`}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(['cash', 'upi', 'bank'] as const).map((field) => (
                <div key={field}>
                  <label className="mb-1 flex items-center justify-between text-stoneMuted">
                    <span className="uppercase font-medium">{field} Paid (₹)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPayForm((f) => ({
                          ...f,
                          payment_mode: 'full',
                          payment_method: field,
                          cash: field === 'cash' ? f.total_order_amount : 0,
                          upi: field === 'upi' ? f.total_order_amount : 0,
                          bank: field === 'bank' ? f.total_order_amount : 0,
                        }))
                      }
                      className="text-[10px] font-medium text-moss hover:underline"
                    >
                      Fill Full
                    </button>
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={payForm[field] === 0 ? '' : payForm[field]}
                    placeholder="0"
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setPayForm((f) => {
                        const next = { ...f, [field]: val };
                        const sum = Math.round((next.cash + next.upi + next.bank) * 100) / 100;
                        const activeCount = [next.cash > 0, next.upi > 0, next.bank > 0].filter(Boolean).length;
                        const nextMethod: 'cash' | 'upi' | 'bank' | 'split' =
                          activeCount > 1
                            ? 'split'
                            : next.upi > 0
                              ? 'upi'
                              : next.bank > 0
                                ? 'bank'
                                : 'cash';
                        const nextMode: 'full' | 'advance' | 'credit' =
                          sum <= 0
                            ? 'credit'
                            : next.total_order_amount > 0 && sum >= next.total_order_amount
                              ? 'full'
                              : 'advance';
                        return { ...next, payment_method: nextMethod, payment_mode: nextMode };
                      });
                    }}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-3 py-2 text-sm font-medium text-charcoal tabular-nums focus:border-walnut focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stoneMuted tabular-nums">
              <span>
                Total Paid: <strong className="text-moss">{formatINR(splitSum)}</strong>
              </span>
              <span>
                Mode: <strong className="uppercase text-charcoal">{payForm.payment_mode}</strong> • Method:{' '}
                <strong className="uppercase text-charcoal">{payForm.payment_method}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              value={payForm.upi_reference}
              onChange={(e) => setPayForm({ ...payForm, upi_reference: e.target.value })}
              placeholder="UTR / Cheque / Ref # (optional)"
              className="rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal"
            />
            <input
              type="date"
              value={payForm.customer_due_date}
              onChange={(e) => setPayForm({ ...payForm, customer_due_date: e.target.value })}
              className="rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal"
            />
            <input
              value={payForm.payment_note}
              onChange={(e) => setPayForm({ ...payForm, payment_note: e.target.value })}
              placeholder="Payment note (auto-generated if blank)"
              className="rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-charcoal hover:bg-ivory"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savePaymentMutation.isPending}
              onClick={() => savePaymentMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-moss px-4 py-2 font-medium text-white hover:bg-moss/90 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {savePaymentMutation.isPending ? 'Saving...' : 'Save & Sync to Calcy'}
            </button>
          </div>
        </div>
      )}

      {/* Bill To / Ship To / Dispatch */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-walnut">
            Bill To / Party
          </div>
          <div className="text-sm font-semibold text-charcoal">{invoice.customer_name}</div>
          <div className="mt-0.5 text-stoneMuted tabular-nums">{invoice.customer_phone}</div>
          {invoice.customer_gstin && (
            <div className="mt-1.5 inline-block rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss tabular-nums">
              GSTIN: {invoice.customer_gstin}
            </div>
          )}
          {invoice.customer_address && (
            <div className="mt-1.5 text-[11px] text-charcoal/85">{invoice.customer_address}</div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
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

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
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
      <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] bg-ivory/60 px-4 py-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-charcoal">
            <FileText className="h-4 w-4 text-walnut" />
            Complete Line-by-Line Measurements ({items.length} rows)
          </div>
          <div className="flex flex-wrap gap-4 text-[11px] font-medium text-stoneMuted tabular-nums">
            {computedPieces > 0 && (
              <span>
                Total Pieces: <strong className="text-charcoal">{computedPieces}</strong>
              </span>
            )}
            {computedCft > 0 && (
              <span>
                Total CFT: <strong className="text-charcoal">{computedCft.toFixed(4)}</strong>
              </span>
            )}
            {computedSqft > 0 && (
              <span>
                Total SQFT: <strong className="text-charcoal">{computedSqft.toFixed(2)}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/40 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-2.5">#</th>
                <th className="px-4 py-2.5">Species / Item</th>
                <th className="px-4 py-2.5">Grade / Slab</th>
                <th className="px-4 py-2.5">Measurements (L × W × T / Girth)</th>
                <th className="px-4 py-2.5 text-right">Pcs</th>
                <th className="px-4 py-2.5 text-right">CFT</th>
                <th className="px-4 py-2.5 text-right">Qty / Unit</th>
                <th className="px-4 py-2.5 text-right">Rate</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-stoneMuted">
                    {invoice.order_summary || 'No detailed measurement rows found.'}
                  </td>
                </tr>
              ) : (
                items.map((it, idx) => {
                  const qty = Number(it.qty ?? 0);
                  const qtyStr = Number.isInteger(qty) ? String(qty) : qty.toFixed(3);
                  return (
                    <tr key={idx} className="hover:bg-ivory/30">
                      <td className="px-4 py-2.5 text-stoneMuted tabular-nums">{idx + 1}</td>
                      <td className="px-4 py-2.5 font-medium text-charcoal">
                        {it.name || it.sku || 'Timber Item'}
                      </td>
                      <td className="px-4 py-2.5 text-stoneMuted">{it.grade || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-charcoal">
                        {it.cut_to_size || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {it.pieces != null && Number(it.pieces) > 0 ? it.pieces : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {it.cft != null && Number(it.cft) > 0 ? Number(it.cft).toFixed(4) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                        {qtyStr} {it.unit ?? ''}
                      </td>
                      <td className="px-4 py-2.5 text-right text-stoneMuted tabular-nums">
                        {it.rate ? formatINR(Number(it.rate) / 100) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-charcoal tabular-nums">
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

      {/* Payment Breakdown & Bill Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5 space-y-2 tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-walnut">
              Payment Breakdown (Cash / UPI / Bank)
            </span>
            <button
              type="button"
              onClick={openEditor}
              className="text-[11px] font-medium text-moss hover:underline print:hidden"
            >
              Edit
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-lg border border-[var(--color-border)] bg-ivory/30 p-3 text-center">
              <div className="text-[10px] text-stoneMuted">Cash</div>
              <div className="text-sm font-semibold text-walnut">{formatINR(cash)}</div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-ivory/30 p-3 text-center">
              <div className="text-[10px] text-stoneMuted">UPI</div>
              <div className="text-sm font-semibold text-moss">{formatINR(upi)}</div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-ivory/30 p-3 text-center">
              <div className="text-[10px] text-stoneMuted">Bank</div>
              <div className="text-sm font-semibold text-moss">{formatINR(bank)}</div>
            </div>
          </div>
          <div className="flex justify-between pt-2">
            <span className="text-stoneMuted">Total Paid</span>
            <strong className="text-moss">{formatINR(totalPaid)}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-stoneMuted">Balance Due</span>
            <strong className={due > 0 ? 'text-crimson' : 'text-moss'}>
              {due > 0 ? formatINR(due) : 'Paid in Full'}
            </strong>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5 space-y-1.5 tabular-nums">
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
              <span className="text-stoneMuted">GST ({Number(invoice.gst_percent ?? 0)}%)</span>
              <span>+ {formatINR(Number(invoice.gst_amount ?? 0))}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-[var(--color-border)] pt-2 text-base font-bold text-charcoal">
            <span>Grand Total</span>
            <span>{formatINR(total)}</span>
          </div>
        </div>
      </div>

      {/* Internal GST & Subtotal Reconciliation Modal (read-only, non-printable) */}
      {showReconciliation && (() => {
        const gstAmount = Number(invoice.gst_amount ?? 0);
        const gstPercent = Number(invoice.gst_percent ?? 0);
        if (gstAmount <= 0 || gstPercent <= 0) return null;

        const chargesSum = chargeEntries.reduce((s, [, v]) => s + Number(v || 0), 0);
        const discountAmt = Number(invoice.discount_amount ?? 0);
        const preGstSubtotal =
          (itemsSubtotal > 0 ? itemsSubtotal : Math.max(0, total - gstAmount)) +
          chargesSum -
          discountAmt;
        const impliedTaxableBase = gstAmount / (gstPercent / 100);
        const taxedPortionTotal = impliedTaxableBase + gstAmount;
        const remainingDiff = preGstSubtotal - impliedTaxableBase;
        const reconciledTotal = taxedPortionTotal + remainingDiff;
        const matchesFull = Math.abs(remainingDiff) <= 1;

        const renderDetailsBlock = () => (
          <>
            <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface/60">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[9px] font-semibold uppercase tracking-wider text-stoneMuted">
                  <tr>
                    <th className="px-2.5 py-2">Wood / Item</th>
                    <th className="px-2 py-2">Size / Measure</th>
                    <th className="px-2 py-2 text-right">Pcs</th>
                    <th className="px-2 py-2 text-right">Qty / CFT</th>
                    <th className="px-2 py-2 text-right">Rate</th>
                    <th className="px-2.5 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-stoneMuted">
                        {invoice.order_summary || 'No detailed wood rows found.'}
                      </td>
                    </tr>
                  ) : (
                    items.map((it, idx) => {
                      const qty = Number(it.qty ?? 0);
                      const qtyStr = Number.isInteger(qty) ? String(qty) : qty.toFixed(3);
                      return (
                        <tr key={idx}>
                          <td className="px-2.5 py-1.5 font-medium text-charcoal">
                            {it.name || it.sku || 'Timber Item'}
                            {it.grade ? (
                              <span className="ml-1 text-[10px] text-stoneMuted">({it.grade})</span>
                            ) : null}
                          </td>
                          <td className="px-2 py-1.5 font-mono text-[10px] text-stoneMuted">
                            {it.cut_to_size || '—'}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {it.pieces != null && Number(it.pieces) > 0 ? it.pieces : '—'}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {it.cft != null && Number(it.cft) > 0
                              ? `${Number(it.cft).toFixed(3)} cft`
                              : `${qtyStr} ${it.unit ?? ''}`}
                          </td>
                          <td className="px-2 py-1.5 text-right text-stoneMuted tabular-nums">
                            {it.rate ? formatINR(Number(it.rate) / 100) : '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-medium text-charcoal tabular-nums">
                            {it.amount ? formatINR(Number(it.amount) / 100) : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="space-y-1 rounded-lg border border-[var(--color-border)] bg-surface/40 px-3 py-2 text-[11px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-stoneMuted">Items Subtotal</span>
                <span className="text-charcoal">{formatINR(itemsSubtotal > 0 ? itemsSubtotal : total)}</span>
              </div>
              {chargeEntries.map(([label, val]) => (
                <div key={label} className="flex justify-between">
                  <span className="text-stoneMuted">{label}</span>
                  <span className="text-charcoal">+ {formatINR(val)}</span>
                </div>
              ))}
              {discountAmt > 0 && (
                <div className="flex justify-between text-moss">
                  <span>Actual Invoice Discount</span>
                  <span>− {formatINR(discountAmt)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[var(--color-border)] pt-1 font-medium text-charcoal">
                <span>Pre-GST Subtotal</span>
                <span>{formatINR(preGstSubtotal)}</span>
              </div>
            </div>
          </>
        );

        return (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 print:hidden">
            <div className="my-4 w-full max-w-6xl rounded-xl border border-[var(--color-border)] bg-surface shadow-2xl">
              {/* Modal Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] px-5 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-charcoal">
                      Internal Reconciliation Breakdown — {invoice.external_order_id}
                    </h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        matchesFull
                          ? 'bg-moss/15 text-moss'
                          : 'bg-sandstone/20 text-sandstone'
                      }`}
                    >
                      {matchesFull ? 'Matches Full Subtotal' : 'Partial GST Base — Verify'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-stoneMuted">
                    {invoice.customer_name} • {String(invoice.confirmed_at || '').slice(0, 10)} • Read-only internal calculation check (not a tax invoice or printable bill).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReconciliation(false)}
                  className="rounded-lg border border-[var(--color-border)] p-1.5 text-stoneMuted hover:text-charcoal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 2-Partition Side-by-Side Comparison */}
              <div className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-2">
                {/* LEFT PARTITION: Taxable & GST Calculation */}
                <div className="flex flex-col space-y-3 rounded-xl border border-walnut/40 bg-ivory/35 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-walnut">
                      Part A — Taxable &amp; GST Base
                    </span>
                    <span className="text-[10px] text-stoneMuted">Reference items</span>
                  </div>

                  {renderDetailsBlock()}

                  <div className="mt-auto space-y-1.5 rounded-lg border border-walnut/30 bg-walnut/10 p-3 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-stoneMuted">
                        Implied Taxable Base (GST ÷ {gstPercent}%)
                      </span>
                      <span className="font-semibold text-charcoal">
                        {formatINR(impliedTaxableBase)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stoneMuted">GST Amount ({gstPercent}%)</span>
                      <span className="font-semibold text-moss">+ {formatINR(gstAmount)}</span>
                    </div>
                    <div className="flex justify-between border-t border-walnut/30 pt-1.5 text-sm font-bold text-charcoal">
                      <span>Taxable + GST Total</span>
                      <span>{formatINR(taxedPortionTotal)}</span>
                    </div>
                  </div>
                </div>

                {/* RIGHT PARTITION: Remaining Difference vs Full Subtotal */}
                <div className="flex flex-col space-y-3 rounded-xl border border-sandstone/40 bg-ivory/35 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-sandstone">
                      Part B — Difference vs Full Subtotal
                    </span>
                    <span className="text-[10px] text-stoneMuted">Reference items</span>
                  </div>

                  {renderDetailsBlock()}

                  <div className="mt-auto space-y-1.5 rounded-lg border border-sandstone/30 bg-sandstone/10 p-3 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-stoneMuted">Pre-GST Subtotal</span>
                      <span className="font-semibold text-charcoal">
                        {formatINR(preGstSubtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stoneMuted">Less: Implied Taxable Base</span>
                      <span className="font-medium text-stoneMuted">
                        − {formatINR(impliedTaxableBase)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-sandstone/30 pt-1.5 text-sm font-bold text-charcoal">
                      <span>Remaining Difference (Verify)</span>
                      <span className={matchesFull ? 'text-moss' : 'text-sandstone'}>
                        {formatINR(remainingDiff)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Verification Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] bg-ivory/40 px-5 py-3 text-xs tabular-nums">
                <span className="text-stoneMuted">
                  Reconciliation Check:{' '}
                  <strong className="text-charcoal">{formatINR(taxedPortionTotal)}</strong> (Part A) +{' '}
                  <strong className="text-charcoal">{formatINR(remainingDiff)}</strong> (Part B)
                </span>
                <span className="text-sm font-bold text-charcoal">
                  = {formatINR(reconciledTotal)}{' '}
                  <span className="text-xs font-normal text-stoneMuted">
                    (Actual Grand Total: {formatINR(total)})
                  </span>
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Image & Receipt Attachments */}
      <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-charcoal">
              Images &amp; Payment Receipts ({attachments.length})
            </h3>
            <p className="text-[11px] text-stoneMuted">
              Attach UPI screenshots, bank slips, lorry receipts, timber photos, or PDFs.
            </p>
          </div>
          <div className="print:hidden">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90 disabled:opacity-60"
            >
              <ImagePlus className="h-4 w-4" />
              {uploadMutation.isPending ? 'Uploading...' : 'Add Image / File'}
            </button>
          </div>
        </div>

        {attachments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--color-border)] py-8 text-center text-stoneMuted">
            No images or receipts attached yet. Click <strong>Add Image / File</strong> to upload.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {attachments.map((att) => {
              const isImg = att.mime_type.startsWith('image/');
              return (
                <div
                  key={att.id}
                  className="group relative overflow-hidden rounded-lg border border-[var(--color-border)] bg-ivory/30"
                >
                  <a href={att.public_url} target="_blank" rel="noreferrer" className="block">
                    {isImg ? (
                      <img
                        src={att.public_url}
                        alt={att.file_name}
                        className="h-32 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-32 items-center justify-center text-walnut">
                        <FileText className="h-10 w-10" />
                      </div>
                    )}
                  </a>
                  <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
                    <span className="truncate text-[10px] font-medium text-charcoal" title={att.file_name}>
                      {att.file_name}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteAttachmentMutation.mutate(att.id)}
                      className="rounded p-0.5 text-crimson hover:bg-crimson/10 print:hidden"
                      title="Delete attachment"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(invoice.notes || invoice.alterations) && (
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 text-xs">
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

      {showProforma && (
        <ProformaInvoicePreviewModal item={proformaItem} onClose={() => setShowProforma(false)} />
      )}
    </div>
  );
}
