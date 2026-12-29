import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Plus, Search, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface Customer {
  id: string;
  customer_code: string;
  name: string;
  company_name: string | null;
  category: string;
  phone: string;
  email: string | null;
  address: string | null;
  preferred_species: string[];
  credit_limit: number;
  outstanding_balance: number;
}

const CATEGORIES = [
  'Timber dealer',
  'Furniture manufacturer',
  'Carpenter',
  'Builder',
  'Interior designer',
  'Architect',
  'Contractor',
  'Individual customer',
  'Wholesale customer',
  'Retail customer',
];

export function CustomersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState({
    customer_code: '',
    name: '',
    company_name: '',
    category: 'Furniture manufacturer',
    phone: '',
    address: '',
    credit_limit: 200000,
    credit_terms_days: 15,
  });

  const query = useQuery({
    queryKey: ['customers', search],
    queryFn: () =>
      apiFetch<{ data: Customer[] }>(
        `/crm/customers${search ? `?q=${encodeURIComponent(search)}` : ''}`
      ),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/crm/customers', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setOpenCreate(false);
      setForm({
        customer_code: '',
        name: '',
        company_name: '',
        category: 'Furniture manufacturer',
        phone: '',
        address: '',
        credit_limit: 200000,
        credit_terms_days: 15,
      });
    },
  });

  const customers = query.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(form);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Customers (CRM)
          </h1>
          <p className="text-sm text-stoneMuted">
            Builders, furniture manufacturers, dealers, credit limits, and WhatsApp outreach.
          </p>
        </div>

        <button
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Customer
        </button>
      </div>

      <div className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 sm:max-w-sm">
        <Search className="h-4 w-4 text-stoneMuted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer, company, or phone..."
          className="w-full bg-transparent text-xs text-charcoal placeholder:text-stoneMuted focus:outline-none"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Customer & Company</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3 text-right">Credit Limit</th>
              <th className="px-4 py-3 text-right">Outstanding</th>
              <th className="px-4 py-3 text-right">Quick Connect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {customers.map((c) => {
              const waPhone = c.phone.replace(/[^0-9]/g, '');
              return (
                <tr key={c.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-walnut">{c.customer_code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-charcoal">{c.name}</div>
                    <div className="text-[11px] text-stoneMuted">
                      {c.company_name ?? '—'} • {c.phone}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-ivory px-2 py-0.5 text-[11px] text-charcoal">
                      {c.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(c.credit_limit)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-crimson tabular-nums">
                    {formatINR(c.outstanding_balance)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-moss/30 bg-moss/10 px-2.5 py-1 text-[11px] font-medium text-moss hover:bg-moss/20"
                    >
                      <MessageCircle className="h-3 w-3" />
                      WhatsApp
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">Add Customer</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Customer Code</label>
                  <input
                    required
                    value={form.customer_code}
                    onChange={(e) => setForm({ ...form, customer_code: e.target.value })}
                    placeholder="CUST-003"
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Phone</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98450..."
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Credit Limit (₹)</label>
                  <input
                    type="number"
                    value={form.credit_limit}
                    onChange={(e) => setForm({ ...form, credit_limit: Number(e.target.value) })}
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
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
