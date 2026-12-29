import React, { useState } from 'react';
import { formatCFT, formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackagePlus, Plus, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface PurchaseOrder {
  id: string;
  po_number: string;
  order_date: string;
  status: string;
  total_amount: number;
  vehicle_number: string | null;
  timber_source: string | null;
  suppliers: { name: string; supplier_code: string } | null;
  branches: { code: string; name: string } | null;
  purchase_order_items: Array<{
    id: string;
    species_id: string;
    expected_logs_count: number;
    expected_volume_cft: number;
    unit_rate_per_cft: number;
    wood_species: { name: string; code: string } | null;
  }>;
}

export function PurchasesPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [openCreate, setOpenCreate] = useState(false);
  const [receivePo, setReceivePo] = useState<PurchaseOrder | null>(null);

  const [poForm, setPoForm] = useState({
    branch_id: '',
    supplier_id: '',
    species_id: '',
    expected_logs_count: 4,
    expected_volume_cft: 50,
    unit_rate_per_cft: 3200,
    transport_cost: 4500,
    vehicle_number: 'KA-09-AB-1971',
    timber_source: 'Hunsur Depot',
  });

  const [grnForm, setGrnForm] = useState({
    warehouse_id: '',
    length_value: 12,
    girth_value: 48,
    purchase_cost: 32000,
    allocated_transport_cost: 1500,
    moisture_content_pct: 18,
  });

  const ordersQuery = useQuery({
    queryKey: ['purchase-orders', branchId],
    queryFn: () =>
      apiFetch<{ data: PurchaseOrder[] }>(
        `/purchases/orders${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/suppliers'),
  });

  const speciesQuery = useQuery({
    queryKey: ['species'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string; code: string }> }>('/organization/species'),
  });

  const warehousesQuery = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/warehouses'),
  });

  const createPoMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/purchases/orders', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      setOpenCreate(false);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (poId: string) =>
      apiFetch(`/purchases/orders/${poId}/approve`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });

  const receiveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/purchases/goods-receipts', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['raw-logs'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setReceivePo(null);
    },
  });

  const orders = ordersQuery.data?.data ?? [];
  const suppliers = suppliersQuery.data?.data ?? [];
  const species = speciesQuery.data?.data ?? [];
  const warehouses = warehousesQuery.data?.data ?? [];

  const handleCreatePo = (e: React.FormEvent) => {
    e.preventDefault();
    createPoMutation.mutate({
      branch_id: poForm.branch_id,
      supplier_id: poForm.supplier_id || suppliers[0]?.id,
      vehicle_number: poForm.vehicle_number,
      timber_source: poForm.timber_source,
      transport_cost: poForm.transport_cost,
      items: [
        {
          species_id: poForm.species_id || species[0]?.id,
          expected_logs_count: poForm.expected_logs_count,
          expected_volume_cft: poForm.expected_volume_cft,
          unit_rate_per_cft: poForm.unit_rate_per_cft,
        },
      ],
    });
  };

  const handleReceiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivePo) return;
    const firstItem = receivePo.purchase_order_items[0];
    if (!firstItem) return;
    receiveMutation.mutate({
      purchase_order_id: receivePo.id,
      warehouse_id: grnForm.warehouse_id || warehouses[0]?.id,
      idempotency_key: `grn-${receivePo.id}-${Date.now()}`,
      logs: [
        {
          po_item_id: firstItem.id,
          species_id: firstItem.species_id,
          length_value: grnForm.length_value,
          length_unit: 'feet',
          girth_value: grnForm.girth_value,
          cross_section_unit: 'inches',
          measurement_method: 'hoppus_quarter_girth',
          purchase_cost: grnForm.purchase_cost,
          allocated_transport_cost: grnForm.allocated_transport_cost,
          moisture_content_pct: grnForm.moisture_content_pct,
        },
      ],
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Purchases & Timber Receiving (GRN)
          </h1>
          <p className="text-sm text-stoneMuted">
            Purchase orders, approvals, and atomic goods receipts into raw timber inventory.
          </p>
        </div>

        <button
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          New Purchase Order
        </button>
      </div>

      {ordersQuery.isLoading ? (
        <div className="h-48 animate-pulse rounded-lg border border-[var(--color-border)] bg-surface" />
      ) : orders.length === 0 ? (
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
          No purchase orders yet. Create a PO to procure raw timber logs.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">PO Number</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Items & Volume</th>
                <th className="px-4 py-3">Vehicle / Source</th>
                <th className="px-4 py-3 text-right">Total Cost</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {orders.map((po) => {
                const totalCft = po.purchase_order_items.reduce(
                  (acc, i) => acc + Number(i.expected_volume_cft),
                  0
                );
                return (
                  <tr key={po.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 font-semibold text-walnut">{po.po_number}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-charcoal">{po.suppliers?.name ?? '—'}</div>
                      <div className="text-[11px] text-stoneMuted">{po.order_date}</div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <div>{formatCFT(totalCft)}</div>
                      <div className="text-[11px] text-stoneMuted">
                        {po.purchase_order_items.map((i) => i.wood_species?.code).join(', ')}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">
                      <div>{po.vehicle_number ?? '—'}</div>
                      <div className="text-[11px]">{po.timber_source ?? ''}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-charcoal tabular-nums">
                      {formatINR(po.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-ivory px-2 py-0.5 text-[11px] font-medium capitalize text-charcoal">
                        {po.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {po.status === 'pending_approval' && (
                          <button
                            onClick={() => approveMutation.mutate(po.id)}
                            className="inline-flex items-center gap-1 rounded bg-moss px-2.5 py-1 text-[11px] font-medium text-white hover:bg-moss/90"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Approve
                          </button>
                        )}
                        {['approved', 'partially_received'].includes(po.status) && (
                          <button
                            onClick={() => setReceivePo(po)}
                            className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[11px] font-medium text-white hover:bg-walnut/90"
                          >
                            <PackagePlus className="h-3 w-3" />
                            Receive Timber
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create PO Modal */}
      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">New Purchase Order</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePo} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Supplier</label>
                <select
                  value={poForm.supplier_id || suppliers[0]?.id || ''}
                  onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Wood Species</label>
                <select
                  value={poForm.species_id || species[0]?.id || ''}
                  onChange={(e) => setPoForm({ ...poForm, species_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {species.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium">Logs</label>
                  <input
                    type="number"
                    min="1"
                    value={poForm.expected_logs_count}
                    onChange={(e) =>
                      setPoForm({ ...poForm, expected_logs_count: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Volume (CFT)</label>
                  <input
                    type="number"
                    min="1"
                    value={poForm.expected_volume_cft}
                    onChange={(e) =>
                      setPoForm({ ...poForm, expected_volume_cft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Rate (₹/CFT)</label>
                  <input
                    type="number"
                    min="0"
                    value={poForm.unit_rate_per_cft}
                    onChange={(e) =>
                      setPoForm({ ...poForm, unit_rate_per_cft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Vehicle No.</label>
                  <input
                    value={poForm.vehicle_number}
                    onChange={(e) => setPoForm({ ...poForm, vehicle_number: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Transport Cost (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={poForm.transport_cost}
                    onChange={(e) =>
                      setPoForm({ ...poForm, transport_cost: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenCreate(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createPoMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  {createPoMutation.isPending ? 'Creating...' : 'Create PO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receive Goods Receipt Modal */}
      {receivePo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Post Goods Receipt — {receivePo.po_number}
              </h2>
              <button onClick={() => setReceivePo(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReceiveSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Destination Warehouse</label>
                <select
                  value={grnForm.warehouse_id || warehouses[0]?.id || ''}
                  onChange={(e) => setGrnForm({ ...grnForm, warehouse_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Log Length (ft)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={grnForm.length_value}
                    onChange={(e) =>
                      setGrnForm({ ...grnForm, length_value: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Log Girth (in)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={grnForm.girth_value}
                    onChange={(e) =>
                      setGrnForm({ ...grnForm, girth_value: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Purchase Cost (₹)</label>
                  <input
                    type="number"
                    value={grnForm.purchase_cost}
                    onChange={(e) =>
                      setGrnForm({ ...grnForm, purchase_cost: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Transport Cost (₹)</label>
                  <input
                    type="number"
                    value={grnForm.allocated_transport_cost}
                    onChange={(e) =>
                      setGrnForm({
                        ...grnForm,
                        allocated_transport_cost: Number(e.target.value),
                      })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReceivePo(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={receiveMutation.isPending}
                  className="rounded bg-moss px-3 py-1.5 font-medium text-white"
                >
                  {receiveMutation.isPending ? 'Posting GRN...' : 'Post Atomic GRN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
