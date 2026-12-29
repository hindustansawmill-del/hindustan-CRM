import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  ExternalLink,
  FileCheck2,
  Lock,
  Scissors,
  Search,
  Truck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '@/services/api';

interface PriorityOrderRow {
  id: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  salesperson_name: string;
  order_summary: string | null;
  total_order_amount: number;
  payment_mode: 'cash' | 'upi' | 'credit' | 'split' | null;
  upi_reference: string | null;
  customer_required_date: string | null;
  alterations: string | null;
  requires_alteration: boolean;
  accounts_clearance_status: 'pending_verification' | 'cleared' | 'on_hold' | null;
  accounts_decision_notes: string | null;
  priority_level: 'urgent' | 'high' | 'normal' | 'low' | null;
  priority_rank: number | null;
  execution_status: 'queued' | 'in_alteration' | 'ready' | 'dispatched' | null;
  confirmed_at: string;
  invoice_url?: string | null;
  vehicle_no?: string | null;
  destination?: string | null;
  boe_no?: string | null;
  container_no?: string | null;
  is_imported?: boolean;
  permit_meta?: { passNumber?: string; depot?: string } | null;
}

interface QueueResponse {
  data: {
    rows: PriorityOrderRow[];
    summary: {
      total: number;
      cleared: number;
      pendingAccounts: number;
      onHold: number;
      needsAlteration: number;
      urgent: number;
      dispatched: number;
    };
  };
}

export function OrderPriorityPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'cleared' | 'alterations' | 'pending_accounts'>('all');
  const [includeQuotes, setIncludeQuotes] = useState(false);

  const queueQuery = useQuery({
    queryKey: ['priority-queue', includeQuotes],
    queryFn: () =>
      apiFetch<QueueResponse>(`/priority/queue${includeQuotes ? '?includeQuotes=true' : ''}`),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: {
        priority_level?: 'urgent' | 'high' | 'normal' | 'low';
        priority_rank?: number;
        execution_status?: 'queued' | 'in_alteration' | 'ready' | 'dispatched';
      };
    }) =>
      apiFetch(`/priority/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['priority-queue'] });
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
    },
  });

  const setRankMutation = useMutation({
    mutationFn: ({ id, rank }: { id: string; rank: number }) =>
      apiFetch(`/priority/${id}/set-rank`, {
        method: 'POST',
        body: JSON.stringify({ rank }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['priority-queue'] });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiFetch('/priority/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['priority-queue'] });
    },
  });

  const allRows = queueQuery.data?.data.rows ?? [];
  const activeRows = useMemo(
    () => allRows.filter((r) => r.execution_status !== 'dispatched'),
    [allRows]
  );
  const summary = queueQuery.data?.data.summary;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeRows.filter((r) => {
      if (filter === 'cleared' && r.accounts_clearance_status !== 'cleared') return false;
      if (filter === 'alterations' && !r.requires_alteration) return false;
      if (filter === 'pending_accounts' && r.accounts_clearance_status === 'cleared') {
        return false;
      }
      if (!q) return true;
      return (
        r.external_order_id.toLowerCase().includes(q) ||
        r.customer_name.toLowerCase().includes(q) ||
        (r.alterations ?? '').toLowerCase().includes(q) ||
        (r.order_summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [activeRows, filter, search]);

  const moveOrder = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= filtered.length) return;
    const ids = filtered.map((r) => r.id);
    const [item] = ids.splice(index, 1);
    if (!item) return;
    ids.splice(target, 0, item);
    reorderMutation.mutate(ids);
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Order Priority &amp; Execution Queue
          </h1>
          <p className="text-sm text-stoneMuted">
            Assign Priority #1, #2, #3... so the floor knows what goes first, then click Complete
            when done.
          </p>
        </div>

        <Link
          to="/priority/completed"
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-surface px-3.5 py-2 text-xs font-medium text-charcoal hover:border-walnut"
        >
          <CheckSquare className="h-4 w-4 text-moss" />
          Completed Priorities ({summary?.dispatched ?? 0})
        </Link>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Accounts Cleared</span>
            <CheckCircle2 className="h-4 w-4 text-moss" />
          </div>
          <div className="mt-1 text-2xl font-semibold text-charcoal tabular-nums">
            {summary?.cleared ?? 0}
          </div>
          <div className="text-[11px] text-stoneMuted">Ready to cut / dispatch</div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Awaiting Accounts</span>
            <Lock className="h-4 w-4 text-sandstone" />
          </div>
          <div className="mt-1 text-2xl font-semibold text-charcoal tabular-nums">
            {(summary?.pendingAccounts ?? 0) + (summary?.onHold ?? 0)}
          </div>
          <div className="text-[11px] text-stoneMuted">Pending UPI / Credit check</div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>With Alterations</span>
            <Scissors className="h-4 w-4 text-walnut" />
          </div>
          <div className="mt-1 text-2xl font-semibold text-charcoal tabular-nums">
            {summary?.needsAlteration ?? 0}
          </div>
          <div className="text-[11px] text-stoneMuted">Custom cutting / sizing</div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Urgent / Completed</span>
            <AlertTriangle className="h-4 w-4 text-crimson" />
          </div>
          <div className="mt-1 text-2xl font-semibold text-charcoal tabular-nums">
            {summary?.urgent ?? 0}
          </div>
          <div className="text-[11px] text-stoneMuted">{summary?.dispatched ?? 0} completed</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
          {(
            [
              { id: 'all', label: 'Active Queue' },
              { id: 'cleared', label: 'Accounts Cleared' },
              { id: 'alterations', label: 'Needs Alteration' },
              { id: 'pending_accounts', label: 'Pending / Hold' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                filter === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-1.5 text-xs text-charcoal">
            <input
              type="checkbox"
              checked={includeQuotes}
              onChange={(e) => setIncludeQuotes(e.target.checked)}
              className="rounded"
            />
            Show unconfirmed quotes
          </label>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stoneMuted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice, customer, vehicle..."
              className="w-full rounded-lg border border-[var(--color-border)] bg-surface py-1.5 pl-8 pr-3 text-xs text-charcoal focus:border-walnut focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Priority Queue Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] text-[11px] uppercase tracking-wider text-stoneMuted">
              <th className="px-4 py-3">Priority #</th>
              <th className="px-4 py-3">Invoice &amp; Customer</th>
              <th className="px-4 py-3">Required Date</th>
              <th className="px-4 py-3">Alterations / Notes</th>
              <th className="px-4 py-3">Accounts Decision</th>
              <th className="px-4 py-3">Urgency</th>
              <th className="px-4 py-3">Stage</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-xs text-stoneMuted">
                  No active orders in the queue. Check Completed Priorities for finished orders.
                </td>
              </tr>
            ) : (
              filtered.map((row, index) => {
                const isOverdueDate =
                  row.customer_required_date && row.customer_required_date < todayIso;
                const clearance = row.accounts_clearance_status ?? 'pending_verification';
                const currentNum = index + 1;

                return (
                  <tr key={row.id} className="align-top hover:bg-white/5">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Priority number for ${row.external_order_id}`}
                          value={currentNum}
                          disabled={setRankMutation.isPending}
                          onChange={(e) =>
                            setRankMutation.mutate({
                              id: row.id,
                              rank: Number(e.target.value),
                            })
                          }
                          className="rounded-md border border-[var(--color-border)] bg-ivory px-2 py-1 text-xs font-bold text-charcoal tabular-nums focus:border-walnut focus:outline-none"
                        >
                          {filtered.map((_, i) => (
                            <option key={i + 1} value={i + 1}>
                              #{i + 1}
                            </option>
                          ))}
                        </select>
                        <div className="flex flex-col">
                          <button
                            type="button"
                            onClick={() => moveOrder(index, -1)}
                            disabled={index === 0 || reorderMutation.isPending}
                            title="Move up"
                            className="rounded p-0.5 text-stoneMuted hover:text-charcoal disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveOrder(index, 1)}
                            disabled={index === filtered.length - 1 || reorderMutation.isPending}
                            title="Move down"
                            className="rounded p-0.5 text-stoneMuted hover:text-charcoal disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-charcoal">{row.external_order_id}</span>
                        {row.invoice_url && (
                          <a
                            href={row.invoice_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Open invoice in Calcy"
                            className="text-walnut hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <div className="text-xs text-charcoal/90">{row.customer_name}</div>
                      <div className="text-[11px] text-stoneMuted">
                        {formatINR(row.total_order_amount)} • {row.salesperson_name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {row.vehicle_no && (
                          <span className="inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-charcoal">
                            <Truck className="h-2.5 w-2.5" />
                            {row.vehicle_no}
                          </span>
                        )}
                        {row.destination && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-stoneMuted">
                            {row.destination}
                          </span>
                        )}
                        {row.is_imported && (
                          <span className="rounded bg-walnut/20 px-1.5 py-0.5 text-[10px] font-semibold text-walnut">
                            Imported{row.boe_no ? ` • BOE ${row.boe_no}` : ''}
                          </span>
                        )}
                        {row.permit_meta?.passNumber && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss">
                            <FileCheck2 className="h-2.5 w-2.5" />
                            Form 29: {row.permit_meta.passNumber}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      {row.customer_required_date ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium tabular-nums ${
                            isOverdueDate
                              ? 'bg-crimson/15 text-crimson'
                              : 'bg-white/10 text-charcoal'
                          }`}
                        >
                          <Calendar className="h-3 w-3" />
                          {row.customer_required_date}
                        </span>
                      ) : (
                        <span className="text-xs text-stoneMuted">Not specified</span>
                      )}
                    </td>

                    <td className="max-w-xs px-4 py-3">
                      {row.alterations ? (
                        <div className="rounded-md border border-sandstone/40 bg-sandstone/10 px-2.5 py-1.5 text-xs text-charcoal">
                          <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-sandstone">
                            <Scissors className="h-3 w-3" /> Alteration Required
                          </div>
                          {row.alterations}
                        </div>
                      ) : (
                        <span className="text-xs text-stoneMuted">Standard stock</span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            clearance === 'cleared'
                              ? 'bg-moss/20 text-moss'
                              : clearance === 'on_hold'
                              ? 'bg-crimson/15 text-crimson'
                              : 'bg-sandstone/20 text-sandstone'
                          }`}
                        >
                          {clearance === 'cleared' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : clearance === 'on_hold' ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {clearance === 'cleared'
                            ? 'Cleared'
                            : clearance === 'on_hold'
                            ? 'On Hold'
                            : 'Pending Accounts'}
                        </span>
                        <div className="text-[11px] uppercase text-stoneMuted">
                          Mode: {row.payment_mode ?? 'cash'}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <select
                        value={row.priority_level ?? 'normal'}
                        onChange={(e) =>
                          updateMutation.mutate({
                            id: row.id,
                            payload: {
                              priority_level: e.target.value as
                                | 'urgent'
                                | 'high'
                                | 'normal'
                                | 'low',
                            },
                          })
                        }
                        className="rounded-md border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-xs font-medium text-charcoal focus:border-walnut focus:outline-none"
                      >
                        <option value="urgent">Urgent</option>
                        <option value="high">High</option>
                        <option value="normal">Normal</option>
                        <option value="low">Low</option>
                      </select>
                    </td>

                    <td className="px-4 py-3">
                      <select
                        value={row.execution_status ?? 'queued'}
                        onChange={(e) =>
                          updateMutation.mutate({
                            id: row.id,
                            payload: {
                              execution_status: e.target.value as
                                | 'queued'
                                | 'in_alteration'
                                | 'ready'
                                | 'dispatched',
                            },
                          })
                        }
                        className="rounded-md border border-[var(--color-border)] bg-ivory px-2.5 py-1 text-xs font-medium text-charcoal focus:border-walnut focus:outline-none"
                      >
                        <option value="queued">Queued</option>
                        <option value="in_alteration">In Alteration / Cut</option>
                        <option value="ready">Ready for Dispatch</option>
                        <option value="dispatched">Dispatched</option>
                      </select>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({
                            id: row.id,
                            payload: { execution_status: 'dispatched' },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-moss px-2.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-moss/90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
