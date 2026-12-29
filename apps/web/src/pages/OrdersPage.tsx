import React, { useState } from 'react';
import { formatCFT, formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, Printer, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface CustomerOrder {
  id: string;
  order_number: string;
  order_date: string;
  status: string;
  total_volume_cft: number;
  total_order_value: number;
  advance_received: number;
  outstanding_amount: number;
  delivery_address: string | null;
  customers: { name: string; company_name: string | null; phone: string } | null;
}

export function OrdersPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [openCreate, setOpenCreate] = useState(false);
  const [reserveOrder, setReserveOrder] = useState<CustomerOrder | null>(null);

  const [orderForm, setOrderForm] = useState({
    branch_id: '',
    customer_id: '',
    species_id: '',
    dimensions_spec: '8ft x 6in x 2in Planks',
    quantity_pieces: 30,
    required_volume_cft: 20,
    agreed_rate_per_cft: 4600,
    advance_received: 25000,
    delivery_address: 'Mysuru City',
  });

  const [reserveForm, setReserveForm] = useState({
    finished_timber_id: '',
    reserved_volume_cft: 10,
  });

  const ordersQuery = useQuery({
    queryKey: ['customer-orders', branchId],
    queryFn: () =>
      apiFetch<{ data: CustomerOrder[] }>(
        `/orders${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/crm/customers'),
    enabled: openCreate,
  });

  const speciesQuery = useQuery({
    queryKey: ['species'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/organization/species'),
    enabled: openCreate,
  });

  const finishedQuery = useQuery({
    queryKey: ['processed-timber', 'available'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; product_code: string; volume_cft: number }> }>(
        '/inventory/processed?status=available'
      ),
    enabled: Boolean(reserveOrder),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/orders', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpenCreate(false);
    },
  });

  const reserveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/orders/${id}/reserve`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-orders'] });
      qc.invalidateQueries({ queryKey: ['processed-timber'] });
      setReserveOrder(null);
    },
  });

  const orders = ordersQuery.data?.data ?? [];
  const customers = customersQuery.data?.data ?? [];
  const species = speciesQuery.data?.data ?? [];
  const finishedStock = finishedQuery.data?.data ?? [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      branch_id: orderForm.branch_id,
      customer_id: orderForm.customer_id || customers[0]?.id,
      advance_received: orderForm.advance_received,
      delivery_address: orderForm.delivery_address,
      items: [
        {
          species_id: orderForm.species_id || species[0]?.id,
          dimensions_spec: orderForm.dimensions_spec,
          quantity_pieces: orderForm.quantity_pieces,
          required_volume_cft: orderForm.required_volume_cft,
          agreed_rate_per_cft: orderForm.agreed_rate_per_cft,
        },
      ],
    });
  };

  const handleReserve = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reserveOrder) return;
    reserveMutation.mutate({
      id: reserveOrder.id,
      payload: {
        item_type: 'finished_timber',
        finished_timber_id: reserveForm.finished_timber_id || finishedStock[0]?.id,
        reserved_volume_cft: reserveForm.reserved_volume_cft,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Customer Orders & Reservations
          </h1>
          <p className="text-sm text-stoneMuted">
            Internal order tracking, stock reservations, and delivery schedules (no invoicing/GST).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Summary
          </button>
          <button
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            New Order
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-4 py-3">Order ID</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3 text-right">Volume</th>
              <th className="px-4 py-3 text-right">Order Value</th>
              <th className="px-4 py-3 text-right">Advance</th>
              <th className="px-4 py-3 text-right">Outstanding</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right print:hidden">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {orders.map((ord) => (
              <tr key={ord.id} className="hover:bg-ivory/40">
                <td className="px-4 py-3 font-semibold text-walnut">{ord.order_number}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-charcoal">{ord.customers?.name ?? '—'}</div>
                  <div className="text-[11px] text-stoneMuted">{ord.order_date}</div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatCFT(ord.total_volume_cft)}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                  {formatINR(ord.total_order_value)}
                </td>
                <td className="px-4 py-3 text-right text-moss tabular-nums">
                  {formatINR(ord.advance_received)}
                </td>
                <td className="px-4 py-3 text-right font-semibold text-crimson tabular-nums">
                  {formatINR(ord.outstanding_amount)}
                </td>
                <td className="px-4 py-3">
                  <span className="rounded bg-ivory px-2 py-0.5 text-[11px] font-medium text-charcoal">
                    {ord.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right print:hidden">
                  {['Order Received', 'Approved'].includes(ord.status) && (
                    <button
                      onClick={() => setReserveOrder(ord)}
                      className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[11px] font-medium text-white hover:bg-walnut/90"
                    >
                      <Lock className="h-3 w-3" />
                      Reserve Stock
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">New Customer Order</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Customer</label>
                <select
                  value={orderForm.customer_id || customers[0]?.id || ''}
                  onChange={(e) => setOrderForm({ ...orderForm, customer_id: e.target.value })}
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
                <label className="mb-1 block font-medium">Wood Species</label>
                <select
                  value={orderForm.species_id || species[0]?.id || ''}
                  onChange={(e) => setOrderForm({ ...orderForm, species_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {species.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium">Volume (CFT)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={orderForm.required_volume_cft}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, required_volume_cft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Rate (₹/CFT)</label>
                  <input
                    type="number"
                    value={orderForm.agreed_rate_per_cft}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, agreed_rate_per_cft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Advance (₹)</label>
                  <input
                    type="number"
                    value={orderForm.advance_received}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, advance_received: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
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
                  Create Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reserveOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Reserve Processed Stock — {reserveOrder.order_number}
              </h2>
              <button onClick={() => setReserveOrder(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReserve} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Available Processed Batch</label>
                <select
                  value={reserveForm.finished_timber_id || finishedStock[0]?.id || ''}
                  onChange={(e) =>
                    setReserveForm({ ...reserveForm, finished_timber_id: e.target.value })
                  }
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {finishedStock.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.product_code} ({formatCFT(f.volume_cft)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Volume to Reserve (CFT)</label>
                <input
                  type="number"
                  step="0.1"
                  value={reserveForm.reserved_volume_cft}
                  onChange={(e) =>
                    setReserveForm({ ...reserveForm, reserved_volume_cft: Number(e.target.value) })
                  }
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReserveOrder(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reserveMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Confirm Reservation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
