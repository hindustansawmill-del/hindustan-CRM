import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Link2,
  RefreshCw,
  Send,
} from 'lucide-react';
import { apiFetch } from '@/services/api';

interface SyncStatus {
  configured: boolean;
  calcyUrl: string | null;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: number;
  pushEnabled: boolean;
  running: boolean;
  migrationPending: boolean;
  lastSyncedAt: string | null;
  lastRunAt: string | null;
  lastStatus: string;
  lastError: string | null;
  totalSynced: number;
}

export function HindustanIntegrationPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    external_order_id: `HIN-2026-${String(Date.now()).slice(-4)}`,
    customer_name: '',
    customer_phone: '',
    customer_company: '',
    salesperson_name: '',
    salesperson_phone: '',
    order_summary: '',
    total_order_amount: 0,
    amount_collected_by_salesperson: 0,
    collection_mode: 'cash',
  });
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const statusQuery = useQuery({
    queryKey: ['calcy-sync-status'],
    queryFn: () => apiFetch<{ data: SyncStatus }>('/crm/collections/sync-status'),
    refetchInterval: 15_000,
  });

  const healthQuery = useQuery({
    queryKey: ['calcy-health'],
    queryFn: () => apiFetch<{ data: Record<string, unknown> }>('/crm/collections/calcy-health'),
    retry: false,
  });

  const syncMutation = useMutation({
    mutationFn: (full: boolean) =>
      apiFetch<{
        data: {
          syncedCount: number;
          createdCount: number;
          updatedCount: number;
          leadsCompleted: number;
          customersUpdated: number;
          mode: string;
          migrationPending: boolean;
        };
      }>(`/crm/collections/sync-calci${full ? '?full=true' : ''}`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      const d = res.data;
      qc.invalidateQueries({ queryKey: ['calcy-sync-status'] });
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setSyncMsg({
        ok: true,
        text: `${d.mode === 'full' ? 'Full' : 'Incremental'} sync done: ${d.syncedCount} synced (${d.createdCount} new, ${d.updatedCount} updated, ${d.leadsCompleted} leads completed, ${d.customersUpdated} customer balances updated).${d.migrationPending ? ' Run migration 0010 in Supabase to store all extended columns.' : ''}`,
      });
    },
    onError: (err) => {
      setSyncMsg({ ok: false, text: err instanceof Error ? err.message : 'Sync failed' });
    },
  });

  const simulateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/integrations/hindustan/simulate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
      setResultMsg(
        `Synced ${form.external_order_id} into Salesperson Collections for Accountant follow-up.`
      );
      setForm((f) => ({
        ...f,
        external_order_id: `HIN-2026-${String(Date.now()).slice(-4)}`,
      }));
    },
  });

  const status = statusQuery.data?.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Hindustan Calcy Integration
          </h1>
          <p className="text-sm text-stoneMuted">
            Two-way sync between <strong>Hindustan Calcy</strong> and CRM via{' '}
            <code>/api/crm/sync</code> &amp; <code>PATCH /api/crm/sheets/:id</code>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncMutation.isPending}
            onClick={() => {
              setSyncMsg(null);
              syncMutation.mutate(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
            Sync Now
          </button>
          <button
            type="button"
            disabled={syncMutation.isPending}
            onClick={() => {
              setSyncMsg(null);
              syncMutation.mutate(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory disabled:opacity-60"
          >
            Full Re-Sync
          </button>
        </div>
      </div>

      {syncMsg && (
        <div
          className={`flex items-center gap-2 rounded-lg border p-3 text-xs ${
            syncMsg.ok
              ? 'border-moss/30 bg-moss/10 text-moss'
              : 'border-crimson/30 bg-crimson/10 text-crimson'
          }`}
        >
          {syncMsg.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{syncMsg.text}</span>
        </div>
      )}

      {/* Live Calcy API Status Card */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-stoneMuted">
            <Activity className="h-3.5 w-3.5 text-walnut" />
            Connection Health
          </div>
          <div className={`mt-1 text-sm font-semibold ${healthQuery.isSuccess ? 'text-moss' : 'text-crimson'}`}>
            {healthQuery.isLoading
              ? 'Checking...'
              : healthQuery.isSuccess
                ? 'Connected (Live)'
                : 'Disconnected'}
          </div>
          {status?.calcyUrl && (
            <div className="mt-0.5 truncate text-[10px] text-stoneMuted">{status.calcyUrl}</div>
          )}
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="text-[11px] text-stoneMuted">Auto-Sync Schedule</div>
          <div className="mt-1 text-sm font-semibold text-charcoal">
            {status?.autoSyncEnabled
              ? `Every ${status.syncIntervalMinutes} min`
              : 'Manual only'}
          </div>
          <div className="mt-0.5 text-[10px] text-stoneMuted">
            Two-way push: {status?.pushEnabled ? 'Enabled' : 'Disabled'}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="text-[11px] text-stoneMuted">Last Sync Cursor</div>
          <div className="mt-1 text-xs font-semibold text-charcoal tabular-nums">
            {status?.lastSyncedAt
              ? new Date(status.lastSyncedAt).toLocaleString('en-IN')
              : 'Not synced yet'}
          </div>
          <div className="mt-0.5 text-[10px] capitalize text-stoneMuted">
            Status: {status?.lastStatus ?? 'idle'}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="text-[11px] text-stoneMuted">Sheets Processed (Last Run)</div>
          <div className="mt-1 text-lg font-semibold text-charcoal tabular-nums">
            {status?.totalSynced ?? 0}
          </div>
          {status?.migrationPending && (
            <div className="mt-0.5 text-[10px] font-medium text-sandstone">
              Run 0010 SQL for full columns
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold text-charcoal">
            <Link2 className="h-4 w-4 text-walnut" />
            Webhook Endpoint for Hindustan App
          </div>
          <p className="mt-1 text-xs text-stoneMuted">
            Optional push webhook whenever a sale is confirmed immediately:
          </p>
          <div className="mt-3 rounded bg-ivory p-3 font-mono text-xs text-charcoal">
            POST /api/v1/integrations/hindustan/order-confirmed
          </div>
          <div className="mt-3 text-xs text-stoneMuted">
            Header:{' '}
            <code className="rounded bg-ivory px-1.5 py-0.5">
              x-hindustan-webhook-secret: &lt;HINDUSTAN_WEBHOOK_SECRET&gt;
            </code>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-sm">
          <div className="text-sm font-semibold text-charcoal">
            Test Order Confirmation Sync
          </div>
          <p className="mt-1 text-xs text-stoneMuted">
            Simulate an incoming order confirmation into <strong>Salesperson Collections</strong>.
          </p>

          {resultMsg && (
            <div className="mt-3 flex items-center gap-2 rounded bg-moss/10 p-3 text-xs text-moss">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{resultMsg}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setResultMsg(null);
              simulateMutation.mutate(form);
            }}
            className="mt-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Order ID</label>
                <input
                  required
                  value={form.external_order_id}
                  onChange={(e) => setForm({ ...form, external_order_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Salesperson Name</label>
                <input
                  required
                  value={form.salesperson_name}
                  onChange={(e) => setForm({ ...form, salesperson_name: e.target.value })}
                  placeholder="Staff name"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Customer Name</label>
                <input
                  required
                  value={form.customer_name}
                  onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                  placeholder="Customer name"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Customer Phone</label>
                <input
                  required
                  value={form.customer_phone}
                  onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
                  placeholder="10-digit phone"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Total Order (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={form.total_order_amount}
                  onChange={(e) =>
                    setForm({ ...form, total_order_amount: Number(e.target.value) })
                  }
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Cash Collected (₹)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.amount_collected_by_salesperson}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      amount_collected_by_salesperson: Number(e.target.value),
                    })
                  }
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={simulateMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded bg-walnut px-4 py-2 font-medium text-white hover:bg-walnut/90"
            >
              <Send className="h-3.5 w-3.5" />
              {simulateMutation.isPending ? 'Syncing...' : 'Send Test Confirmation'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
