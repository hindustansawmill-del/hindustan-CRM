import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Wrench, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface Machine {
  id: string;
  machine_code: string;
  name: string;
  category: string;
  manufacturer: string | null;
  status: string;
  last_maintenance_date: string | null;
  next_service_date: string | null;
  operating_hours: number;
}

interface MaintenanceLog {
  id: string;
  maintenance_type: string;
  reported_date: string;
  downtime_hours: number;
  cost: number;
  spare_parts_used: string | null;
  machinery: { machine_code: string; name: string } | null;
}

export function MachineryPage() {
  const qc = useQueryClient();
  const [openLog, setOpenLog] = useState(false);
  const [form, setForm] = useState({
    machine_id: '',
    maintenance_type: 'preventive',
    downtime_hours: 2,
    cost: 1500,
    spare_parts_used: 'Band saw blade tensioner',
    notes: '',
  });

  const machinesQuery = useQuery({
    queryKey: ['machinery'],
    queryFn: () => apiFetch<{ data: Machine[] }>('/machinery'),
  });

  const logsQuery = useQuery({
    queryKey: ['machinery-maintenance'],
    queryFn: () => apiFetch<{ data: MaintenanceLog[] }>('/machinery/maintenance'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/machinery/maintenance', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['machinery-maintenance'] });
      qc.invalidateQueries({ queryKey: ['machinery'] });
      setOpenLog(false);
    },
  });

  const machines = machinesQuery.data?.data ?? [];
  const logs = logsQuery.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...form,
      machine_id: form.machine_id || machines[0]?.id,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Machinery & Maintenance
          </h1>
          <p className="text-sm text-stoneMuted">
            Sawmill equipment health, preventive schedules, downtime, and repair costs.
          </p>
        </div>

        <button
          onClick={() => setOpenLog(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Log Maintenance
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {machines.map((m) => (
          <div
            key={m.id}
            className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-walnut">{m.machine_code}</span>
              <span className="rounded bg-moss/15 px-2 py-0.5 text-[10px] font-semibold capitalize text-moss">
                {m.status.replace('_', ' ')}
              </span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-charcoal">{m.name}</h2>
            <p className="text-xs text-stoneMuted">
              {m.category} • {m.manufacturer ?? '—'}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--color-border)] pt-3 text-xs tabular-nums">
              <div>
                <div className="text-[10px] text-stoneMuted">Operating Hours</div>
                <div className="font-semibold text-charcoal">{m.operating_hours} hrs</div>
              </div>
              <div>
                <div className="text-[10px] text-stoneMuted">Next Service</div>
                <div className="font-semibold text-charcoal">{m.next_service_date ?? '—'}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Machine</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Spare Parts</th>
              <th className="px-4 py-3 text-right">Downtime</th>
              <th className="px-4 py-3 text-right">Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-ivory/40">
                <td className="px-4 py-3 text-stoneMuted tabular-nums">{l.reported_date}</td>
                <td className="px-4 py-3 font-medium text-charcoal">
                  {l.machinery?.name ?? '—'}
                </td>
                <td className="px-4 py-3 capitalize">{l.maintenance_type}</td>
                <td className="px-4 py-3 text-stoneMuted">{l.spare_parts_used ?? '—'}</td>
                <td className="px-4 py-3 text-right tabular-nums">{l.downtime_hours} hrs</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                  {formatINR(l.cost)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {openLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <Wrench className="h-4 w-4 text-walnut" />
                Log Maintenance / Breakdown
              </h2>
              <button onClick={() => setOpenLog(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Machine</label>
                <select
                  value={form.machine_id || machines[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, machine_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.machine_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium">Type</label>
                  <select
                    value={form.maintenance_type}
                    onChange={(e) => setForm({ ...form, maintenance_type: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2 py-1.5"
                  >
                    <option value="preventive">Preventive</option>
                    <option value="breakdown">Breakdown</option>
                    <option value="repair">Repair</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Downtime (hrs)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={form.downtime_hours}
                    onChange={(e) => setForm({ ...form, downtime_hours: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Cost (₹)</label>
                  <input
                    type="number"
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Spare Parts Used</label>
                <input
                  value={form.spare_parts_used}
                  onChange={(e) => setForm({ ...form, spare_parts_used: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenLog(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
