import React, { useState } from 'react';
import { formatCFT } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Warehouse as WarehouseIcon, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface Zone {
  id: string;
  code: string;
  name: string;
  zone_type: string;
  capacity_cft: number;
}

interface Warehouse {
  id: string;
  code: string;
  name: string;
  address: string | null;
  capacity_cft: number;
  occupied_cft: number;
  branches: { code: string; name: string } | null;
  warehouse_zones: Zone[];
}

export function WarehousesPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [zoneModalWh, setZoneModalWh] = useState<string | null>(null);
  const [zoneForm, setZoneForm] = useState({
    code: '',
    name: '',
    zone_type: 'raw_timber',
    capacity_cft: 2000,
  });

  const whQuery = useQuery({
    queryKey: ['warehouses', branchId],
    queryFn: () =>
      apiFetch<{ data: Warehouse[] }>(
        `/warehouses${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const createZoneMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/warehouses/zones', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses'] });
      setZoneModalWh(null);
      setZoneForm({ code: '', name: '', zone_type: 'raw_timber', capacity_cft: 2000 });
    },
  });

  const warehouses = whQuery.data?.data ?? [];

  const handleZoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneModalWh) return;
    createZoneMutation.mutate({ ...zoneForm, warehouse_id: zoneModalWh });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
          Warehouses & Timber Yard Zones
        </h1>
        <p className="text-sm text-stoneMuted">
          Multi-warehouse capacity, yard bay layout, and configurable storage zones.
        </p>
      </div>

      {whQuery.isLoading ? (
        <div className="h-48 animate-pulse rounded-lg border border-[var(--color-border)] bg-surface" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {warehouses.map((wh) => {
            const pct =
              wh.capacity_cft > 0
                ? Math.min(100, Math.round((wh.occupied_cft / wh.capacity_cft) * 100))
                : 0;
            return (
              <div
                key={wh.id}
                className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="rounded-md bg-ivory p-2.5 text-walnut">
                      <WarehouseIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-walnut">{wh.code}</div>
                      <h2 className="text-base font-semibold text-charcoal">{wh.name}</h2>
                      <div className="mt-0.5 flex items-center gap-1 text-xs text-stoneMuted">
                        <MapPin className="h-3 w-3" />
                        {wh.address ?? wh.branches?.name ?? 'Mysuru'}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setZoneModalWh(wh.id)}
                    className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium text-charcoal hover:bg-ivory"
                  >
                    <Plus className="h-3 w-3" />
                    Add Zone
                  </button>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-stoneMuted">Yard Utilization</span>
                    <span className="font-semibold text-charcoal tabular-nums">
                      {formatCFT(wh.occupied_cft)} / {formatCFT(wh.capacity_cft)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-ivory">
                    <div className="h-full rounded-full bg-walnut" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
                    Configured Yard Zones ({wh.warehouse_zones.length})
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {wh.warehouse_zones.map((z) => (
                      <div
                        key={z.id}
                        className="rounded-md border border-[var(--color-border)] bg-ivory/50 p-3"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-walnut">{z.code}</span>
                          <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] capitalize text-stoneMuted">
                            {z.zone_type.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-medium text-charcoal">{z.name}</div>
                        <div className="mt-1 text-[11px] text-stoneMuted tabular-nums">
                          Cap: {formatCFT(z.capacity_cft)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {zoneModalWh && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">Add Warehouse Zone</h2>
              <button onClick={() => setZoneModalWh(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleZoneSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Zone Code</label>
                  <input
                    required
                    value={zoneForm.code}
                    onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value })}
                    placeholder="Z-RAW-C"
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Capacity (CFT)</label>
                  <input
                    type="number"
                    required
                    value={zoneForm.capacity_cft}
                    onChange={(e) =>
                      setZoneForm({ ...zoneForm, capacity_cft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Zone Name</label>
                <input
                  required
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                  placeholder="Seasoned Teak Bay"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Zone Type</label>
                <select
                  value={zoneForm.zone_type}
                  onChange={(e) => setZoneForm({ ...zoneForm, zone_type: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  <option value="raw_timber">Raw Timber</option>
                  <option value="processed_timber">Processed Timber</option>
                  <option value="drying">Drying / Seasoning</option>
                  <option value="reserved_orders">Reserved Orders</option>
                  <option value="scrap">Scrap / Offcuts</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setZoneModalWh(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createZoneMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  {createZoneMutation.isPending ? 'Saving...' : 'Create Zone'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
