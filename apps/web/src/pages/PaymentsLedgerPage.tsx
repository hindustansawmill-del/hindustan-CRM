import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface PaymentRecord {
  id: string;
  payment_direction: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  reference_number: string | null;
  notes: string | null;
  is_reversed: boolean;
  customers: { name: string } | null;
  suppliers: { name: string } | null;
  customer_orders: { order_number: string } | null;
}

interface FinanceSummary {
  data: {
    cashBook: { inflow: number; outflow: number; netCashFlow: number };
    bankBook: { inflow: number; outflow: number; netBankFlow: number };
    operationalSummary: {
      totalApprovedExpenses: number;
      totalCustomerInflows: number;
      netOperationalCashFlow: number;
      note: string;
    };
    outstandingOrders: Array<{
      id: string;
      order_number: string;
      total_order_value: number;
      advance_received: number;
      outstanding_amount: number;
      customers: { name: string } | null;
    }>;
  };
}

export function PaymentsLedgerPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [tab, setTab] = useState<'payments' | 'books' | 'outstandings'>('payments');
  const [openCreate, setOpenCreate] = useState(false);

  const [form, setForm] = useState({
    branch_id: '',
    payment_direction: 'inflow_customer',
    customer_id: '',
    customer_order_id: '',
    amount: 10000,
    payment_method: 'upi',
    reference_number: '',
    notes: '',
  });

  const paymentsQuery = useQuery({
    queryKey: ['payments', branchId],
    queryFn: () =>
      apiFetch<{ data: PaymentRecord[] }>(
        `/finance/payments${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const summaryQuery = useQuery({
    queryKey: ['finance-summary', branchId],
    queryFn: () =>
      apiFetch<FinanceSummary>(
        `/finance/summary${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/crm/customers'),
    enabled: openCreate,
  });

  const ordersQuery = useQuery({
    queryKey: ['customer-orders'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; order_number: string }> }>('/orders'),
    enabled: openCreate,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/finance/payments', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
      qc.invalidateQueries({ queryKey: ['customer-orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpenCreate(false);
    },
  });

  const reverseMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/finance/payments/${id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Compensating reversal entry' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
    },
  });

  const payments = paymentsQuery.data?.data ?? [];
  const summary = summaryQuery.data?.data;
  const customers = customersQuery.data?.data ?? [];
  const orders = ordersQuery.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      branch_id: form.branch_id,
      payment_direction: form.payment_direction,
      customer_id:
        form.payment_direction === 'inflow_customer'
          ? form.customer_id || customers[0]?.id
          : undefined,
      customer_order_id:
        form.payment_direction === 'inflow_customer'
          ? form.customer_order_id || orders[0]?.id
          : undefined,
      amount: form.amount,
      payment_method: form.payment_method,
      reference_number: form.reference_number || undefined,
      notes: form.notes || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Payments, Cash & Bank Books
          </h1>
          <p className="text-sm text-stoneMuted">
            Customer advances, supplier payouts, cash/bank books, and compensating reversals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
            <button
              onClick={() => setTab('payments')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'payments' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Payments
            </button>
            <button
              onClick={() => setTab('books')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'books' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Cash & Bank Book
            </button>
            <button
              onClick={() => setTab('outstandings')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'outstandings' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Outstandings
            </button>
          </div>

          <button
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Payment
          </button>
        </div>
      </div>

      {tab === 'payments' && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Direction</th>
                <th className="px-4 py-3">Party / Order</th>
                <th className="px-4 py-3">Method & Ref</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Audit Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {payments.map((p) => (
                <tr key={p.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 text-stoneMuted tabular-nums">{p.payment_date}</td>
                  <td className="px-4 py-3 capitalize">
                    {p.payment_direction.replace('_', ' ')}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-charcoal">
                      {p.customers?.name ?? p.suppliers?.name ?? '—'}
                    </div>
                    <div className="text-[11px] text-stoneMuted">
                      {p.customer_orders?.order_number ?? p.notes ?? ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="capitalize">{p.payment_method.replace('_', ' ')}</span>
                    {p.reference_number ? ` • ${p.reference_number}` : ''}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-semibold tabular-nums ${
                      p.payment_direction === 'inflow_customer' ? 'text-moss' : 'text-crimson'
                    }`}
                  >
                    {formatINR(p.amount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {p.is_reversed ? (
                      <span className="text-[11px] text-stoneMuted">Reversed</span>
                    ) : (
                      <button
                        onClick={() => reverseMutation.mutate(p.id)}
                        className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] px-2 py-1 text-[11px] text-stoneMuted hover:bg-ivory hover:text-crimson"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reverse
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'books' && summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5">
              <div className="text-xs font-semibold uppercase text-stoneMuted">Cash Book</div>
              <div className="mt-2 text-xl font-semibold text-charcoal tabular-nums">
                Net: {formatINR(summary.cashBook.netCashFlow)}
              </div>
              <div className="mt-2 space-y-1 text-xs text-stoneMuted tabular-nums">
                <div>Inflow: {formatINR(summary.cashBook.inflow)}</div>
                <div>Outflow: {formatINR(summary.cashBook.outflow)}</div>
              </div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5">
              <div className="text-xs font-semibold uppercase text-stoneMuted">
                Bank / UPI / Cheque Book
              </div>
              <div className="mt-2 text-xl font-semibold text-charcoal tabular-nums">
                Net: {formatINR(summary.bankBook.netBankFlow)}
              </div>
              <div className="mt-2 space-y-1 text-xs text-stoneMuted tabular-nums">
                <div>Inflow: {formatINR(summary.bankBook.inflow)}</div>
                <div>Outflow: {formatINR(summary.bankBook.outflow)}</div>
              </div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5">
              <div className="text-xs font-semibold uppercase text-stoneMuted">
                Operational Cash Flow
              </div>
              <div className="mt-2 text-xl font-semibold text-moss tabular-nums">
                {formatINR(summary.operationalSummary.netOperationalCashFlow)}
              </div>
              <p className="mt-2 text-[11px] text-stoneMuted">
                {summary.operationalSummary.note}
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === 'outstandings' && summary && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3 text-right">Order Value</th>
                <th className="px-4 py-3 text-right">Received</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {summary.outstandingOrders.map((o) => (
                <tr key={o.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-walnut">{o.order_number}</td>
                  <td className="px-4 py-3 text-charcoal">{o.customers?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatINR(o.total_order_value)}
                  </td>
                  <td className="px-4 py-3 text-right text-moss tabular-nums">
                    {formatINR(o.advance_received)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-crimson tabular-nums">
                    {formatINR(o.outstanding_amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">Record Payment</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Direction</label>
                  <select
                    value={form.payment_direction}
                    onChange={(e) => setForm({ ...form, payment_direction: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="inflow_customer">Customer Receipt</option>
                    <option value="outflow_supplier">Supplier Payout</option>
                    <option value="refund">Customer Refund</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Method</label>
                  <select
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
              </div>
              {form.payment_direction === 'inflow_customer' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium">Customer</label>
                    <select
                      value={form.customer_id || customers[0]?.id || ''}
                      onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
                      className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Order</label>
                    <select
                      value={form.customer_order_id || orders[0]?.id || ''}
                      onChange={(e) => setForm({ ...form, customer_order_id: e.target.value })}
                      className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                    >
                      {orders.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.order_number}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">UTR / Cheque / Ref</label>
                  <input
                    value={form.reference_number}
                    onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenCreate(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Post Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
