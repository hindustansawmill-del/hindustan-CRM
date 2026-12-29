import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  PhoneCall,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/services/api';

interface FollowUpItem {
  id: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  salesperson_name: string;
  total: number;
  paid: number;
  due: number;
  agingDays: number;
  isOverdue: boolean;
  isDueToday: boolean;
  customer_due_date: string | null;
  auto_remind_customer: boolean;
  invoice_url: string | null;
  lastFollowUp: { channel: string; notes: string; created_at: string } | null;
  followUps: Array<{ id: string; channel: string; notes: string; created_at: string }>;
}

interface FollowUpsResponse {
  data: {
    kpis: {
      totalPendingDue: number;
      overdueAmount: number;
      overdueCount: number;
      dueTodayCount: number;
      upcomingCount: number;
      totalCount: number;
    };
    items: FollowUpItem[];
  };
}

export function FollowUpPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'all' | 'overdue' | 'today' | 'upcoming' | 'followed'>('overdue');
  const [activeItem, setActiveItem] = useState<FollowUpItem | null>(null);
  const [form, setForm] = useState({
    channel: 'call' as 'call' | 'whatsapp' | 'meeting' | 'reminder',
    notes: '',
    promise_date: '',
    auto_remind_customer: false,
  });
  const [notice, setNotice] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['accounts-followups', tab],
    queryFn: () => apiFetch<FollowUpsResponse>(`/accounts/followups?tab=${tab}`),
  });

  const logMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/accounts/followups/${activeItem!.id}`, {
        method: 'POST',
        body: JSON.stringify({
          channel: form.channel,
          notes: form.notes,
          promise_date: form.promise_date || null,
          auto_remind_customer: form.auto_remind_customer,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts-followups'] });
      setActiveItem(null);
      setForm({ channel: 'call', notes: '', promise_date: '', auto_remind_customer: false });
      setNotice('Follow-up logged & promise date updated.');
    },
  });

  const remindMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ data: { sent?: boolean; error?: string } }>(
        `/crm/collections/${id}/send-reminder`,
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['accounts-followups'] });
      setNotice(
        res.data.sent
          ? 'WhatsApp payment reminder sent with live invoice link!'
          : `Reminder logged${res.data.error ? ` (${res.data.error})` : ''}.`
      );
    },
  });

  const kpis = query.data?.data?.kpis;
  const items = query.data?.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
          Payment Follow-up Queue
        </h1>
        <p className="text-sm text-stoneMuted">
          Track overdue balances, record promise-to-pay dates, and send WhatsApp reminders with invoice links.
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-moss/30 bg-moss/10 px-4 py-2 text-xs text-moss">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-stoneMuted">Total Pending Due</div>
          <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
            {formatINR(kpis?.totalPendingDue ?? 0)}
          </div>
          <div className="text-[11px] text-stoneMuted">{kpis?.totalCount ?? 0} unpaid invoices</div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center gap-1 text-xs text-crimson">
            <AlertTriangle className="h-3.5 w-3.5" />
            Overdue
          </div>
          <div className="mt-1 text-xl font-semibold text-crimson tabular-nums">
            {formatINR(kpis?.overdueAmount ?? 0)}
          </div>
          <div className="text-[11px] text-stoneMuted">{kpis?.overdueCount ?? 0} invoices</div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-stoneMuted">Due Today</div>
          <div className="mt-1 text-xl font-semibold text-walnut tabular-nums">
            {kpis?.dueTodayCount ?? 0}
          </div>
          <div className="text-[11px] text-stoneMuted">Promised today</div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs text-stoneMuted">Upcoming (7 Days)</div>
          <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
            {kpis?.upcomingCount ?? 0}
          </div>
          <div className="text-[11px] text-stoneMuted">Scheduled reminders</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
        {(
          [
            { id: 'overdue', label: `Overdue (${kpis?.overdueCount ?? 0})` },
            { id: 'today', label: `Due Today (${kpis?.dueTodayCount ?? 0})` },
            { id: 'upcoming', label: `Upcoming 7d (${kpis?.upcomingCount ?? 0})` },
            { id: 'all', label: `All Pending (${kpis?.totalCount ?? 0})` },
            { id: 'followed', label: 'With Follow-ups' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 font-medium ${
              tab === t.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Queue Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/50 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-4 py-3">Invoice</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3 text-right">Due Amount</th>
              <th className="px-4 py-3">Aging / Promise Date</th>
              <th className="px-4 py-3">Last Follow-up</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-stoneMuted">
                  No pending follow-ups in this tab.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 font-semibold text-walnut">
                      {item.external_order_id}
                      {item.invoice_url && (
                        <a href={item.invoice_url} target="_blank" rel="noreferrer" title="Open Calcy Invoice">
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <div className="text-[10px] text-stoneMuted">Total {formatINR(item.total)} • Paid {formatINR(item.paid)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-charcoal">{item.customer_name}</div>
                    <div className="text-[10px] text-stoneMuted tabular-nums">{item.customer_phone}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-crimson tabular-nums">
                    {formatINR(item.due)}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <div className={item.isOverdue ? 'font-semibold text-crimson' : 'text-charcoal'}>
                      {item.customer_due_date || `${item.agingDays}d old`}
                    </div>
                    {item.isOverdue && (
                      <div className="text-[10px] text-crimson">{item.agingDays} days overdue</div>
                    )}
                  </td>
                  <td className="max-w-xs px-4 py-3">
                    {item.lastFollowUp ? (
                      <div>
                        <div className="truncate font-medium text-charcoal">{item.lastFollowUp.notes}</div>
                        <div className="text-[10px] text-stoneMuted">
                          {item.lastFollowUp.channel.toUpperCase()} • {new Date(item.lastFollowUp.created_at).toLocaleDateString('en-IN')} ({item.followUps.length} total)
                        </div>
                      </div>
                    ) : (
                      <span className="text-stoneMuted">No follow-up yet</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveItem(item);
                          setForm({
                            channel: 'call',
                            notes: '',
                            promise_date: item.customer_due_date ?? '',
                            auto_remind_customer: item.auto_remind_customer,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[11px] font-medium text-white hover:bg-walnut/90"
                      >
                        <PhoneCall className="h-3 w-3" />
                        Log Call
                      </button>
                      <button
                        type="button"
                        disabled={remindMutation.isPending}
                        onClick={() => remindMutation.mutate(item.id)}
                        className="inline-flex items-center gap-1 rounded border border-moss/40 bg-moss/10 px-2 py-1 text-[11px] font-medium text-moss hover:bg-moss/20"
                      >
                        <BellRing className="h-3 w-3" />
                        Remind
                      </button>
                      {item.customer_phone && item.customer_phone !== 'N/A' && (
                        <a
                          href={`https://wa.me/${item.customer_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                            `Hello ${item.customer_name}, reminder for invoice ${item.external_order_id}. Balance due: ₹${item.due.toLocaleString('en-IN')}.${item.invoice_url ? ` Invoice: ${item.invoice_url}` : ''}`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-[var(--color-border)] p-1 text-moss hover:bg-ivory"
                          title="Open WhatsApp Chat"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Log Follow-up Modal */}
      {activeItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-charcoal">
                  Log Follow-up • {activeItem.external_order_id}
                </h2>
                <div className="text-[11px] text-stoneMuted">
                  {activeItem.customer_name} • Due {formatINR(activeItem.due)}
                </div>
              </div>
              <button onClick={() => setActiveItem(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                logMutation.mutate();
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Channel</label>
                  <select
                    value={form.channel}
                    onChange={(e) =>
                      setForm({ ...form, channel: e.target.value as 'call' | 'whatsapp' | 'meeting' | 'reminder' })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="call">Phone Call</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="meeting">Visit / Meeting</option>
                    <option value="reminder">Reminder</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Promise / Due Date</label>
                  <input
                    type="date"
                    value={form.promise_date}
                    onChange={(e) => setForm({ ...form, promise_date: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Notes / Outcome</label>
                <textarea
                  required
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Customer promised payment by Friday via UPI..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <label className="flex items-center gap-2 text-charcoal">
                <input
                  type="checkbox"
                  checked={form.auto_remind_customer}
                  onChange={(e) => setForm({ ...form, auto_remind_customer: e.target.checked })}
                />
                Enable automatic WhatsApp overdue reminder
              </label>
              <button
                type="submit"
                disabled={logMutation.isPending}
                className="w-full rounded-lg bg-walnut py-2 font-medium text-white hover:bg-walnut/90"
              >
                {logMutation.isPending ? 'Saving...' : 'Save Follow-up'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
