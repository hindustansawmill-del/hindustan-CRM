import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Wallet, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface Expense {
  id: string;
  expense_date: string;
  amount: number;
  payment_method: string;
  paid_to: string;
  description: string | null;
  approval_status: string;
  expense_categories: { name: string } | null;
  branches: { code: string; name: string } | null;
}

export function ExpensesPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState({
    branch_id: '',
    category_id: '',
    amount: 2500,
    payment_method: 'cash',
    paid_to: '',
    description: '',
  });

  const expensesQuery = useQuery({
    queryKey: ['expenses', branchId],
    queryFn: () =>
      apiFetch<{ data: Expense[] }>(
        `/finance/expenses${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const categoriesQuery = useQuery({
    queryKey: ['expense-categories'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; name: string }> }>('/finance/expense-categories'),
    enabled: openCreate,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/finance/expenses', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpenCreate(false);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/finance/expenses/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });

  const expenses = expensesQuery.data?.data ?? [];
  const categories = categoriesQuery.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...form,
      category_id: form.category_id || categories[0]?.id,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Expense Management
          </h1>
          <p className="text-sm text-stoneMuted">
            Sawmill operational expenses, labour, electricity, transport, and approval workflow.
          </p>
        </div>

        <button
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Record Expense
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Paid To & Description</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {expenses.map((e) => (
              <tr key={e.id} className="hover:bg-ivory/40">
                <td className="px-4 py-3 text-stoneMuted tabular-nums">{e.expense_date}</td>
                <td className="px-4 py-3 font-medium text-charcoal">
                  {e.expense_categories?.name ?? '—'}
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-charcoal">{e.paid_to}</div>
                  <div className="text-[11px] text-stoneMuted">{e.description ?? '—'}</div>
                </td>
                <td className="px-4 py-3 capitalize">{e.payment_method.replace('_', ' ')}</td>
                <td className="px-4 py-3 text-right font-semibold text-charcoal tabular-nums">
                  {formatINR(e.amount)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-medium capitalize ${
                      e.approval_status === 'approved'
                        ? 'bg-moss/15 text-moss'
                        : 'bg-ivory text-walnut'
                    }`}
                  >
                    {e.approval_status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {e.approval_status === 'pending' && (
                    <button
                      onClick={() => approveMutation.mutate(e.id)}
                      className="inline-flex items-center gap-1 rounded bg-moss px-2.5 py-1 text-[11px] font-medium text-white hover:bg-moss/90"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Approve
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
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <Wallet className="h-4 w-4 text-walnut" />
                Record Operational Expense
              </h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Category</label>
                <select
                  value={form.category_id || categories[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Payment Method</label>
                  <select
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="upi">UPI</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Paid To</label>
                <input
                  required
                  value={form.paid_to}
                  onChange={(e) => setForm({ ...form, paid_to: e.target.value })}
                  placeholder="CESC / Yard Crew / Fuel Station"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Description</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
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
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
