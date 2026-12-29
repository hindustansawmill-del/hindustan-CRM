import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Star, Truck, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface Supplier {
  id: string;
  supplier_code: string;
  name: string;
  company_name: string | null;
  phone: string | null;
  source_location: string | null;
  species_supplied: string[];
  payment_terms_days: number;
  quality_rating: number;
  delivery_score: number;
  is_demo: boolean;
}

export function SuppliersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState({
    supplier_code: '',
    name: '',
    company_name: '',
    phone: '',
    source_location: '',
    species_supplied: 'TEAK,HONNE',
    payment_terms_days: 30,
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', search],
    queryFn: () =>
      apiFetch<{ data: Supplier[] }>(
        `/suppliers${search ? `?q=${encodeURIComponent(search)}` : ''}`
      ),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      setOpenCreate(false);
      setForm({
        supplier_code: '',
        name: '',
        company_name: '',
        phone: '',
        source_location: '',
        species_supplied: 'TEAK,HONNE',
        payment_terms_days: 30,
      });
    },
  });

  const suppliers = suppliersQuery.data?.data ?? [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...form,
      species_supplied: form.species_supplied
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Suppliers & Timber Sourcing
          </h1>
          <p className="text-sm text-stoneMuted">
            Forest depots, estate timber suppliers, quality ratings, and delivery performance.
          </p>
        </div>

        <button
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Supplier
        </button>
      </div>

      <div className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 sm:max-w-sm">
        <Search className="h-4 w-4 text-stoneMuted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by supplier name, code, or origin..."
          className="w-full bg-transparent text-xs text-charcoal placeholder:text-stoneMuted focus:outline-none"
        />
      </div>

      {suppliersQuery.isLoading ? (
        <div className="h-48 animate-pulse rounded-lg border border-[var(--color-border)] bg-surface" />
      ) : suppliers.length === 0 ? (
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
          No suppliers found. Add a timber supplier to start procurement.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Supplier & Company</th>
                <th className="px-4 py-3">Origin / Source</th>
                <th className="px-4 py-3">Species</th>
                <th className="px-4 py-3">Quality</th>
                <th className="px-4 py-3">On-Time Delivery</th>
                <th className="px-4 py-3">Terms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-medium text-walnut">{s.supplier_code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-charcoal">{s.name}</div>
                    <div className="text-[11px] text-stoneMuted">
                      {s.company_name ?? '—'} {s.phone ? `• ${s.phone}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-charcoal">{s.source_location ?? '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(s.species_supplied ?? []).map((sp) => (
                        <span
                          key={sp}
                          className="rounded bg-ivory px-1.5 py-0.5 text-[10px] font-semibold text-charcoal"
                        >
                          {sp}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="inline-flex items-center gap-1 font-medium text-charcoal">
                      <Star className="h-3.5 w-3.5 fill-sandstone text-sandstone" />
                      {Number(s.quality_rating).toFixed(2)}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="inline-flex items-center gap-1 font-medium text-moss">
                      <Truck className="h-3.5 w-3.5" />
                      {Number(s.delivery_score).toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stoneMuted tabular-nums">
                    {s.payment_terms_days} days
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
              <h2 className="text-base font-semibold text-charcoal">Add Timber Supplier</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Supplier Code</label>
                  <input
                    required
                    value={form.supplier_code}
                    onChange={(e) => setForm({ ...form, supplier_code: e.target.value })}
                    placeholder="SUP-003"
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Phone</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98450..."
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Supplier Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Source Location</label>
                <input
                  value={form.source_location}
                  onChange={(e) => setForm({ ...form, source_location: e.target.value })}
                  placeholder="Hunsur / Coorg / Nilambur"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Species Codes (comma-separated)</label>
                <input
                  value={form.species_supplied}
                  onChange={(e) => setForm({ ...form, species_supplied: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              {createMutation.isError && (
                <div className="text-crimson">
                  {createMutation.error instanceof Error ? createMutation.error.message : 'Error'}
                </div>
              )}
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
                  disabled={createMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  {createMutation.isPending ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
