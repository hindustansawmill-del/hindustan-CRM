import React, { useState } from 'react';
import { formatCFT, formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, History, QrCode, Search, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface RawLog {
  id: string;
  log_code: string;
  source_location: string | null;
  length_value: number;
  length_unit: string;
  girth_value: number | null;
  cross_section_unit: string;
  measurement_method: string;
  volume_cft: number;
  available_volume_cft: number;
  total_landed_cost: number;
  moisture_content_pct: number | null;
  status: string;
  wood_species: { code: string; name: string } | null;
  warehouses: { code: string; name: string } | null;
  suppliers: { name: string } | null;
}

interface StockMovement {
  id: string;
  movement_type: string;
  volume_cft_delta: number;
  reason: string | null;
  created_at: string;
  raw_logs: { log_code: string } | null;
  warehouses: { code: string; name: string } | null;
}

export function RawInventoryPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [tab, setTab] = useState<'logs' | 'ledger'>('logs');
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<RawLog | null>(null);
  const [adjustModalLog, setAdjustModalLog] = useState<RawLog | null>(null);
  const [transferModalLog, setTransferModalLog] = useState<RawLog | null>(null);

  const [adjustForm, setAdjustForm] = useState({
    adjustment_type: 'adjustment_out',
    volume_cft_delta: 0.5,
    reason: 'Physical yard audit trim',
  });

  const [transferForm, setTransferForm] = useState({
    to_warehouse_id: '',
    reason: 'Moved to seasoning & sawing unit',
  });

  const logsQuery = useQuery({
    queryKey: ['raw-logs', branchId, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      if (search.trim()) params.set('q', search.trim());
      return apiFetch<{ data: RawLog[] }>(`/inventory/raw?${params.toString()}`);
    },
  });

  const movementsQuery = useQuery({
    queryKey: ['stock-movements'],
    queryFn: () => apiFetch<{ data: StockMovement[] }>('/inventory/movements'),
    enabled: tab === 'ledger',
  });

  const warehousesQuery = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/warehouses'),
  });

  const adjustMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/inventory/raw/adjust', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['raw-logs'] });
      qc.invalidateQueries({ queryKey: ['stock-movements'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setAdjustModalLog(null);
    },
  });

  const transferMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/inventory/raw/transfer', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['raw-logs'] });
      qc.invalidateQueries({ queryKey: ['stock-movements'] });
      qc.invalidateQueries({ queryKey: ['warehouses'] });
      setTransferModalLog(null);
    },
  });

  const logs = logsQuery.data?.data ?? [];
  const movements = movementsQuery.data?.data ?? [];
  const warehouses = warehousesQuery.data?.data ?? [];

  const handleAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModalLog) return;
    adjustMutation.mutate({ raw_log_id: adjustModalLog.id, ...adjustForm });
  };

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModalLog) return;
    transferMutation.mutate({
      raw_log_id: transferModalLog.id,
      to_warehouse_id: transferForm.to_warehouse_id || warehouses[0]?.id,
      reason: transferForm.reason,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Raw Timber Inventory & Stock Ledger
          </h1>
          <p className="text-sm text-stoneMuted">
            Individual round-log tracking, QR labels, yard transfers, and immutable stock ledger.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
          <button
            onClick={() => setTab('logs')}
            className={`rounded px-3 py-1.5 font-medium ${
              tab === 'logs' ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            Raw Logs ({logs.length})
          </button>
          <button
            onClick={() => setTab('ledger')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium ${
              tab === 'ledger' ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Stock Movement Ledger
          </button>
        </div>
      </div>

      {tab === 'logs' && (
        <>
          <div className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 sm:max-w-sm">
            <Search className="h-4 w-4 text-stoneMuted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search log code or origin..."
              className="w-full bg-transparent text-xs text-charcoal placeholder:text-stoneMuted focus:outline-none"
            />
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--color-border)] bg-ivory/90 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
                <tr>
                  <th className="px-4 py-3">Log ID</th>
                  <th className="px-4 py-3">Species</th>
                  <th className="px-4 py-3">Dimensions</th>
                  <th className="px-4 py-3 text-right">Available CFT</th>
                  <th className="px-4 py-3 text-right">Landed Cost</th>
                  <th className="px-4 py-3">Warehouse</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 font-semibold text-walnut">{log.log_code}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-charcoal">{log.wood_species?.name ?? '—'}</div>
                      <div className="text-[11px] text-stoneMuted">
                        {log.suppliers?.name ?? log.source_location ?? '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-charcoal tabular-nums">
                      L: {log.length_value} {log.length_unit} • G: {log.girth_value ?? '—'}{' '}
                      {log.cross_section_unit}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-charcoal tabular-nums">
                      {formatCFT(log.available_volume_cft)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-charcoal tabular-nums">
                      {formatINR(log.total_landed_cost)}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">{log.warehouses?.name ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-ivory px-2 py-0.5 text-[11px] font-medium capitalize text-charcoal">
                        {log.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setSelectedLog(log)}
                          title="QR & Log Details"
                          className="rounded p-1 text-stoneMuted hover:bg-ivory hover:text-charcoal"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setAdjustModalLog(log)}
                          title="Compensating Stock Adjustment"
                          className="rounded p-1 text-stoneMuted hover:bg-ivory hover:text-charcoal"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setTransferModalLog(log)}
                          title="Transfer Warehouse"
                          className="rounded p-1 text-stoneMuted hover:bg-ivory hover:text-charcoal"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'ledger' && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Log Code</th>
                <th className="px-4 py-3">Movement Type</th>
                <th className="px-4 py-3">Warehouse</th>
                <th className="px-4 py-3 text-right">Volume Delta (CFT)</th>
                <th className="px-4 py-3">Reason / Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {movements.map((m) => (
                <tr key={m.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 text-stoneMuted tabular-nums">
                    {new Date(m.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-walnut">
                    {m.raw_logs?.log_code ?? '—'}
                  </td>
                  <td className="px-4 py-3 capitalize">{m.movement_type.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 text-stoneMuted">{m.warehouses?.name ?? '—'}</td>
                  <td
                    className={`px-4 py-3 text-right font-semibold tabular-nums ${
                      Number(m.volume_cft_delta) >= 0 ? 'text-moss' : 'text-crimson'
                    }`}
                  >
                    {Number(m.volume_cft_delta) >= 0 ? '+' : ''}
                    {Number(m.volume_cft_delta).toFixed(4)}
                  </td>
                  <td className="px-4 py-3 text-charcoal">{m.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* QR & Detail Drawer */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-md overflow-y-auto border-l border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
              <div>
                <div className="text-xs font-semibold text-walnut">LOG TRACEABILITY CARD</div>
                <h2 className="text-lg font-semibold text-charcoal">{selectedLog.log_code}</h2>
              </div>
              <button onClick={() => setSelectedLog(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5 space-y-4 text-xs">
              <div className="rounded-lg border border-dashed border-sandstone bg-ivory/60 p-4 text-center">
                <QrCode className="mx-auto h-16 w-16 text-charcoal" />
                <div className="mt-2 font-mono text-[11px] text-charcoal">
                  {selectedLog.log_code}
                </div>
                <div className="text-[10px] text-stoneMuted">
                  {selectedLog.wood_species?.name} • {formatCFT(selectedLog.available_volume_cft)}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-stoneMuted">Measurement Method</div>
                  <div className="font-medium text-charcoal">{selectedLog.measurement_method}</div>
                </div>
                <div>
                  <div className="text-stoneMuted">Moisture Content</div>
                  <div className="font-medium text-charcoal">
                    {selectedLog.moisture_content_pct ? `${selectedLog.moisture_content_pct}%` : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustModalLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Adjust Stock — {adjustModalLog.log_code}
              </h2>
              <button onClick={() => setAdjustModalLog(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdjust} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Adjustment Type</label>
                <select
                  value={adjustForm.adjustment_type}
                  onChange={(e) =>
                    setAdjustForm({ ...adjustForm, adjustment_type: e.target.value })
                  }
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  <option value="adjustment_out">Deduct Volume (Trim / Wastage)</option>
                  <option value="adjustment_in">Add Volume (Re-measurement)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Volume Delta (CFT)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={adjustForm.volume_cft_delta}
                  onChange={(e) =>
                    setAdjustForm({ ...adjustForm, volume_cft_delta: Number(e.target.value) })
                  }
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Audit Reason</label>
                <input
                  required
                  value={adjustForm.reason}
                  onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              {adjustMutation.isError && (
                <div className="text-crimson">
                  {adjustMutation.error instanceof Error ? adjustMutation.error.message : 'Error'}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustModalLog(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Post Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Warehouse Transfer Modal */}
      {transferModalLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Transfer Log — {transferModalLog.log_code}
              </h2>
              <button onClick={() => setTransferModalLog(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTransfer} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Destination Warehouse</label>
                <select
                  value={transferForm.to_warehouse_id || warehouses[0]?.id || ''}
                  onChange={(e) =>
                    setTransferForm({ ...transferForm, to_warehouse_id: e.target.value })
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
              <div>
                <label className="mb-1 block font-medium">Transfer Reason</label>
                <input
                  required
                  value={transferForm.reason}
                  onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalLog(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
