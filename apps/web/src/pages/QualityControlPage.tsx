import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Plus, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface QualityInspection {
  id: string;
  inspection_type: string;
  moisture_content_pct: number | null;
  has_cracks: boolean;
  has_warping: boolean;
  has_insect_damage: boolean;
  accepted_qty: number;
  rejected_qty: number;
  notes: string | null;
  inspected_at: string;
  wood_species: { code: string; name: string } | null;
}

export function QualityControlPage() {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState({
    branch_id: '',
    inspection_type: 'incoming_raw',
    reference_id: '',
    species_id: '',
    moisture_content_pct: 16.5,
    has_cracks: false,
    has_warping: false,
    has_insect_damage: false,
    accepted_qty: 12,
    rejected_qty: 0,
    notes: '',
  });

  const inspectionsQuery = useQuery({
    queryKey: ['qc-inspections'],
    queryFn: () => apiFetch<{ data: QualityInspection[] }>('/quality/inspections'),
  });

  const speciesQuery = useQuery({
    queryKey: ['species'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/organization/species'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/quality/inspections', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['qc-inspections'] });
      setOpenCreate(false);
    },
  });

  const inspections = inspectionsQuery.data?.data ?? [];
  const species = speciesQuery.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...form,
      species_id: form.species_id || species[0]?.id,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Quality Control Management
          </h1>
          <p className="text-sm text-stoneMuted">
            Moisture testing, defect inspection, and acceptance records for raw and processed timber.
          </p>
        </div>

        <button
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Record Inspection
        </button>
      </div>

      {inspections.length === 0 ? (
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
          No quality inspections recorded yet. Click "Record Inspection" to log a timber check.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Species</th>
                <th className="px-4 py-3 text-right">Moisture %</th>
                <th className="px-4 py-3">Defects</th>
                <th className="px-4 py-3 text-right">Accepted</th>
                <th className="px-4 py-3 text-right">Rejected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {inspections.map((qcItem) => (
                <tr key={qcItem.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 text-stoneMuted tabular-nums">
                    {new Date(qcItem.inspected_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 capitalize">
                    {qcItem.inspection_type.replace('_', ' ')}
                  </td>
                  <td className="px-4 py-3 font-medium text-charcoal">
                    {qcItem.wood_species?.name ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {qcItem.moisture_content_pct ? `${qcItem.moisture_content_pct}%` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {[
                      qcItem.has_cracks && 'Cracks',
                      qcItem.has_warping && 'Warping',
                      qcItem.has_insect_damage && 'Insect',
                    ]
                      .filter(Boolean)
                      .join(', ') || 'None'}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-moss tabular-nums">
                    {qcItem.accepted_qty}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-crimson tabular-nums">
                    {qcItem.rejected_qty}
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
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <ClipboardCheck className="h-4 w-4 text-walnut" />
                Record Quality Inspection
              </h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Inspection Type</label>
                  <select
                    value={form.inspection_type}
                    onChange={(e) => setForm({ ...form, inspection_type: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="incoming_raw">Incoming Raw</option>
                    <option value="processed_timber">Processed Timber</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Wood Species</label>
                  <select
                    value={form.species_id || species[0]?.id || ''}
                    onChange={(e) => setForm({ ...form, species_id: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    {species.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium">Moisture %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.moisture_content_pct}
                    onChange={(e) =>
                      setForm({ ...form, moisture_content_pct: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Accepted</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.accepted_qty}
                    onChange={(e) => setForm({ ...form, accepted_qty: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Rejected</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.rejected_qty}
                    onChange={(e) => setForm({ ...form, rejected_qty: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1.5"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.has_cracks}
                    onChange={(e) => setForm({ ...form, has_cracks: e.target.checked })}
                  />
                  Cracks
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.has_warping}
                    onChange={(e) => setForm({ ...form, has_warping: e.target.checked })}
                  />
                  Warping
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.has_insect_damage}
                    onChange={(e) => setForm({ ...form, has_insect_damage: e.target.checked })}
                  />
                  Insect Damage
                </label>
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
                  Save Inspection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
