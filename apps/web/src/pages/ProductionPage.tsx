import React, { useState } from 'react';
import { formatCFT } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Factory, Kanban, Plus, Table2, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

const STAGES = [
  'Raw Timber Received',
  'Inspection',
  'Debarking',
  'Sawing & Cutting',
  'Drying & Seasoning',
  'Processing & Finishing',
  'Quality Inspection',
  'Storage',
] as const;

interface WorkOrder {
  id: string;
  work_order_number: string;
  priority: string;
  current_stage: string;
  status: string;
  total_input_volume_cft: number;
  total_output_volume_cft: number;
  recovery_percentage: number;
  wood_species: { code: string; name: string } | null;
  machinery: { machine_code: string; name: string } | null;
}

export function ProductionPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [openCreate, setOpenCreate] = useState(false);
  const [completeWo, setCompleteWo] = useState<WorkOrder | null>(null);

  const [woForm, setWoForm] = useState({
    branch_id: '',
    species_id: '',
    priority: 'normal',
    selectedLogIds: [] as string[],
    notes: '',
  });

  const [completeForm, setCompleteForm] = useState({
    warehouse_id: '',
    length_ft: 8,
    width_in: 6,
    thickness_in: 2,
    pieces_count: 20,
    finished_volume_cft: 10,
    reusable_offcuts_cft: 1.5,
    sawdust_cft: 1.0,
    scrap_cft: 0.5,
    moisture_content_pct: 12,
    selling_price_per_cft: 4500,
    processing_cost: 2500,
    labour_cost: 1800,
  });

  const ordersQuery = useQuery({
    queryKey: ['production-orders', branchId],
    queryFn: () =>
      apiFetch<{ data: WorkOrder[] }>(
        `/production/orders${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const speciesQuery = useQuery({
    queryKey: ['species'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; code: string; name: string }> }>('/organization/species'),
  });

  const rawLogsQuery = useQuery({
    queryKey: ['raw-logs', 'available'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; log_code: string; available_volume_cft: number; wood_species: { name: string } | null }> }>(
        '/inventory/raw?status=available'
      ),
    enabled: openCreate,
  });

  const warehousesQuery = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/warehouses'),
    enabled: Boolean(completeWo),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/production/orders', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production-orders'] });
      qc.invalidateQueries({ queryKey: ['raw-logs'] });
      setOpenCreate(false);
    },
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, to_stage }: { id: string; to_stage: string }) =>
      apiFetch(`/production/orders/${id}/stage`, {
        method: 'POST',
        body: JSON.stringify({ to_stage }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production-orders'] });
    },
  });

  const completeMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/production/orders/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production-orders'] });
      qc.invalidateQueries({ queryKey: ['processed-timber'] });
      qc.invalidateQueries({ queryKey: ['raw-logs'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setCompleteWo(null);
    },
  });

  const orders = ordersQuery.data?.data ?? [];
  const species = speciesQuery.data?.data ?? [];
  const availableLogs = rawLogsQuery.data?.data ?? [];
  const warehouses = warehousesQuery.data?.data ?? [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      branch_id: woForm.branch_id,
      species_id: woForm.species_id || species[0]?.id,
      priority: woForm.priority,
      raw_log_ids: woForm.selectedLogIds,
      notes: woForm.notes,
    });
  };

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeWo) return;
    completeMutation.mutate({
      id: completeWo.id,
      payload: {
        ...completeForm,
        warehouse_id: completeForm.warehouse_id || warehouses[0]?.id,
      },
    });
  };

  const previewRecovery =
    completeWo && Number(completeWo.total_input_volume_cft) > 0
      ? (
          ((completeForm.finished_volume_cft + completeForm.reusable_offcuts_cft) /
            Number(completeWo.total_input_volume_cft)) *
          100
        ).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Production & Sawmill Processing
          </h1>
          <p className="text-sm text-stoneMuted">
            Work orders, configurable sawing stages, recovery tracking, and atomic stock conversion.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
            <button
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                view === 'kanban' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                view === 'table' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <button
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            New Work Order
          </button>
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STAGES.map((stage, idx) => {
            const stageOrders = orders.filter((o) => o.current_stage === stage);
            const nextStage = STAGES[idx + 1];
            return (
              <div
                key={stage}
                className="w-72 shrink-0 rounded-lg border border-[var(--color-border)] bg-surface p-3 shadow-sm"
              >
                <div className="mb-3 flex items-center justify-between border-b border-[var(--color-border)] pb-2">
                  <span className="text-xs font-semibold text-charcoal">{stage}</span>
                  <span className="rounded-full bg-ivory px-2 py-0.5 text-[10px] font-semibold text-walnut">
                    {stageOrders.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {stageOrders.map((wo) => (
                    <div
                      key={wo.id}
                      className="rounded-md border border-[var(--color-border)] bg-ivory/50 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-walnut">{wo.work_order_number}</span>
                        <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] uppercase text-stoneMuted">
                          {wo.priority}
                        </span>
                      </div>
                      <div className="mt-1 font-medium text-charcoal">
                        {wo.wood_species?.name ?? 'Timber'}
                      </div>
                      <div className="mt-1 text-[11px] text-stoneMuted tabular-nums">
                        Input: {formatCFT(wo.total_input_volume_cft)} • Recovery:{' '}
                        {wo.recovery_percentage}%
                      </div>
                      {wo.status !== 'completed' && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {nextStage && (
                            <button
                              onClick={() => stageMutation.mutate({ id: wo.id, to_stage: nextStage })}
                              className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] bg-surface px-2 py-1 text-[10px] font-medium hover:bg-ivory"
                            >
                              Next <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          )}
                          <button
                            onClick={() => setCompleteWo(wo)}
                            className="inline-flex items-center gap-1 rounded bg-moss px-2 py-1 text-[10px] font-medium text-white hover:bg-moss/90"
                          >
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Complete
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Work Order</th>
                <th className="px-4 py-3">Species</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3 text-right">Input CFT</th>
                <th className="px-4 py-3 text-right">Output CFT</th>
                <th className="px-4 py-3 text-right">Recovery %</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {orders.map((wo) => (
                <tr key={wo.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-walnut">{wo.work_order_number}</td>
                  <td className="px-4 py-3 text-charcoal">{wo.wood_species?.name ?? '—'}</td>
                  <td className="px-4 py-3">{wo.current_stage}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCFT(wo.total_input_volume_cft)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCFT(wo.total_output_volume_cft)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-moss tabular-nums">
                    {wo.recovery_percentage}%
                  </td>
                  <td className="px-4 py-3 capitalize">{wo.status.replace('_', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Work Order Modal */}
      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <Factory className="h-4 w-4 text-walnut" />
                Create Sawmill Work Order
              </h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Wood Species</label>
                <select
                  value={woForm.species_id || species[0]?.id || ''}
                  onChange={(e) => setWoForm({ ...woForm, species_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {species.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Select Available Raw Logs</label>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded border border-[var(--color-border)] p-2">
                  {availableLogs.length === 0 ? (
                    <div className="text-stoneMuted">No available raw logs found.</div>
                  ) : (
                    availableLogs.map((l) => {
                      const checked = woForm.selectedLogIds.includes(l.id);
                      return (
                        <label key={l.id} className="flex items-center justify-between py-0.5">
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setWoForm({
                                  ...woForm,
                                  selectedLogIds: e.target.checked
                                    ? [...woForm.selectedLogIds, l.id]
                                    : woForm.selectedLogIds.filter((id) => id !== l.id),
                                })
                              }
                            />
                            <span className="font-medium">{l.log_code}</span>
                          </span>
                          <span className="text-stoneMuted tabular-nums">
                            {formatCFT(l.available_volume_cft)}
                          </span>
                        </label>
                      );
                    })
                  )}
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
                  disabled={createMutation.isPending || woForm.selectedLogIds.length === 0}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white disabled:opacity-50"
                >
                  Create Work Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Work Order Modal */}
      {completeWo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Complete {completeWo.work_order_number} (Atomic Output)
              </h2>
              <button onClick={() => setCompleteWo(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-3 rounded bg-ivory px-3 py-2 text-xs">
              Input Volume: <strong>{formatCFT(completeWo.total_input_volume_cft)}</strong> •
              Estimated Recovery: <strong className="text-moss">{previewRecovery}%</strong>
            </div>
            <form onSubmit={handleComplete} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Destination Warehouse</label>
                <select
                  value={completeForm.warehouse_id || warehouses[0]?.id || ''}
                  onChange={(e) =>
                    setCompleteForm({ ...completeForm, warehouse_id: e.target.value })
                  }
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium">Length (ft)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={completeForm.length_ft}
                    onChange={(e) =>
                      setCompleteForm({ ...completeForm, length_ft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Width (in)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={completeForm.width_in}
                    onChange={(e) =>
                      setCompleteForm({ ...completeForm, width_in: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Thickness (in)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={completeForm.thickness_in}
                    onChange={(e) =>
                      setCompleteForm({ ...completeForm, thickness_in: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium">Pieces</label>
                  <input
                    type="number"
                    value={completeForm.pieces_count}
                    onChange={(e) =>
                      setCompleteForm({ ...completeForm, pieces_count: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Finished (CFT)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={completeForm.finished_volume_cft}
                    onChange={(e) =>
                      setCompleteForm({
                        ...completeForm,
                        finished_volume_cft: Number(e.target.value),
                      })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Offcuts (CFT)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={completeForm.reusable_offcuts_cft}
                    onChange={(e) =>
                      setCompleteForm({
                        ...completeForm,
                        reusable_offcuts_cft: Number(e.target.value),
                      })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompleteWo(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={completeMutation.isPending}
                  className="rounded bg-moss px-3 py-1.5 font-medium text-white"
                >
                  {completeMutation.isPending ? 'Completing...' : 'Complete & Post Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
