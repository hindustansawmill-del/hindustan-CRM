import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface DispatchRecord {
  id: string;
  dispatch_number: string;
  dispatch_date: string;
  vehicle_number: string;
  driver_name: string;
  destination_address: string;
  delivery_charges: number;
  status: string;
  customer_orders: { order_number: string; customers: { name: string } | null } | null;
}

export function DispatchPage() {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState({
    branch_id: '',
    order_id: '',
    vehicle_number: 'KA-09-TR-4455',
    driver_name: 'Ramesh',
    destination_address: 'Kuvempunagar, Mysuru',
    delivery_charges: 1800,
    finished_timber_id: '',
    dispatched_pieces: 10,
    dispatched_volume_cft: 10,
  });

  const dispatchQuery = useQuery({
    queryKey: ['dispatches'],
    queryFn: () => apiFetch<{ data: DispatchRecord[] }>('/dispatch'),
  });

  const ordersQuery = useQuery({
    queryKey: ['customer-orders'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; order_number: string }> }>('/orders'),
    enabled: openCreate,
  });

  const finishedQuery = useQuery({
    queryKey: ['processed-timber'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; product_code: string }> }>('/inventory/processed'),
    enabled: openCreate,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/dispatch', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dispatches'] });
      qc.invalidateQueries({ queryKey: ['customer-orders'] });
      qc.invalidateQueries({ queryKey: ['processed-timber'] });
      setOpenCreate(false);
    },
  });

  const dispatches = dispatchQuery.data?.data ?? [];
  const orders = ordersQuery.data?.data ?? [];
  const finished = finishedQuery.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      branch_id: form.branch_id,
      order_id: form.order_id || orders[0]?.id,
      vehicle_number: form.vehicle_number,
      driver_name: form.driver_name,
      destination_address: form.destination_address,
      delivery_charges: form.delivery_charges,
      items: [
        {
          finished_timber_id: form.finished_timber_id || finished[0]?.id,
          dispatched_pieces: form.dispatched_pieces,
          dispatched_volume_cft: form.dispatched_volume_cft,
        },
      ],
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Dispatch & Logistics
          </h1>
          <p className="text-sm text-stoneMuted">
            Vehicle scheduling, driver tracking, and inventory-linked delivery records.
          </p>
        </div>

        <button
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Schedule Dispatch
        </button>
      </div>

      {dispatches.length === 0 ? (
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
          No dispatches scheduled yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Dispatch ID</th>
                <th className="px-4 py-3">Order & Customer</th>
                <th className="px-4 py-3">Vehicle & Driver</th>
                <th className="px-4 py-3">Destination</th>
                <th className="px-4 py-3 text-right">Charges</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {dispatches.map((d) => (
                <tr key={d.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-walnut">{d.dispatch_number}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-charcoal">
                      {d.customer_orders?.order_number ?? '—'}
                    </div>
                    <div className="text-[11px] text-stoneMuted">
                      {d.customer_orders?.customers?.name ?? ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{d.vehicle_number}</div>
                    <div className="text-[11px] text-stoneMuted">{d.driver_name}</div>
                  </td>
                  <td className="px-4 py-3 text-charcoal">{d.destination_address}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatINR(d.delivery_charges)}
                  </td>
                  <td className="px-4 py-3 capitalize">{d.status.replace('_', ' ')}</td>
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
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <Truck className="h-4 w-4 text-walnut" />
                Create Dispatch
              </h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Customer Order</label>
                <select
                  value={form.order_id || orders[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, order_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order_number}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Vehicle No.</label>
                  <input
                    required
                    value={form.vehicle_number}
                    onChange={(e) => setForm({ ...form, vehicle_number: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Driver Name</label>
                  <input
                    required
                    value={form.driver_name}
                    onChange={(e) => setForm({ ...form, driver_name: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Processed Stock Item</label>
                <select
                  value={form.finished_timber_id || finished[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, finished_timber_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {finished.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.product_code}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Pieces</label>
                  <input
                    type="number"
                    value={form.dispatched_pieces}
                    onChange={(e) =>
                      setForm({ ...form, dispatched_pieces: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Volume (CFT)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.dispatched_volume_cft}
                    onChange={(e) =>
                      setForm({ ...form, dispatched_volume_cft: Number(e.target.value) })
                    }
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
                  Post Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
