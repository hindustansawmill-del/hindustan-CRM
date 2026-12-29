import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '@/services/api';

interface PriorityOrderRow {
  id: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  salesperson_name: string;
  total_order_amount: number;
  payment_mode: string | null;
  customer_required_date: string | null;
  alterations: string | null;
  priority_level: string | null;
  priority_rank: number | null;
  execution_status: string | null;
  prioritized_at: string | null;
}

export function CompletedPriorityPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');

  const queueQuery = useQuery({
    queryKey: ['priority-queue'],
    queryFn: () =>
      apiFetch<{ data: { rows: PriorityOrderRow[] } }>('/priority/queue'),
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/priority/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ execution_status: 'queued' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['priority-queue'] });
    },
  });

  const completedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (queueQuery.data?.data.rows ?? [])
      .filter((r) => r.execution_status === 'dispatched')
      .filter((r) => {
        if (!q) return true;
        return (
          r.external_order_id.toLowerCase().includes(q) ||
          r.customer_name.toLowerCase().includes(q) ||
          (r.alterations ?? '').toLowerCase().includes(q)
        );
      });
  }, [queueQuery.data?.data.rows, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Completed Priority Orders
          </h1>
          <p className="text-sm text-stoneMuted">
            Orders completed from the General Manager&apos;s Priority Queue.
          </p>
        </div>

        <Link
          to="/priority"
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-surface px-3.5 py-2 text-xs font-medium text-charcoal hover:border-walnut"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Priority Queue
        </Link>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-lg border border-moss/30 bg-moss/10 px-3 py-1.5 text-xs font-medium text-moss">
          <CheckCircle2 className="h-4 w-4" />
          {completedRows.length} Completed Orders
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stoneMuted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search completed invoice or customer..."
            className="w-full rounded-lg border border-[var(--color-border)] bg-surface py-1.5 pl-8 pr-3 text-xs text-charcoal focus:border-walnut focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] text-[11px] uppercase tracking-wider text-stoneMuted">
              <th className="px-4 py-3">Priority #</th>
              <th className="px-4 py-3">Invoice &amp; Customer</th>
              <th className="px-4 py-3">Required Date</th>
              <th className="px-4 py-3">Alterations</th>
              <th className="px-4 py-3">Completed At</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {completedRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-xs text-stoneMuted">
                  No completed priority orders yet.
                </td>
              </tr>
            ) : (
              completedRows.map((row) => (
                <tr key={row.id} className="hover:bg-white/5">
                  <td className="px-4 py-3 font-semibold text-charcoal tabular-nums">
                    #{row.priority_rank ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-charcoal">{row.external_order_id}</div>
                    <div className="text-xs text-charcoal/90">{row.customer_name}</div>
                    <div className="text-[11px] text-stoneMuted">
                      {formatINR(row.total_order_amount)} • {row.salesperson_name}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-stoneMuted tabular-nums">
                    {row.customer_required_date ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-charcoal/90">
                    {row.alterations || 'Standard stock'}
                  </td>
                  <td className="px-4 py-3 text-xs text-stoneMuted tabular-nums">
                    {row.prioritized_at
                      ? new Date(row.prioritized_at).toLocaleString('en-IN')
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={reopenMutation.isPending}
                      onClick={() => reopenMutation.mutate(row.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium text-charcoal hover:border-walnut"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reopen
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
