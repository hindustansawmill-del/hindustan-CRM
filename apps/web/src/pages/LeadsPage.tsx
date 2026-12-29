import React, { useState } from 'react';
import { LEAD_STAGES } from '@hindustan-erp/shared';
import { formatCFT, formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Kanban,
  MessageCircle,
  Plus,
  QrCode,
  Table2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface Lead {
  id: string;
  title: string;
  contact_name: string;
  contact_phone: string;
  stage: string;
  required_volume_cft: number | null;
  estimated_value: number;
  probability_pct: number;
  wood_species: { code: string; name: string } | null;
}

export function LeadsPage() {
  const qc = useQueryClient();
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [openCreate, setOpenCreate] = useState(false);
  const [openQrModal, setOpenQrModal] = useState(false);
  const [form, setForm] = useState({
    branch_id: branchId ?? '',
    title: '',
    contact_name: '',
    contact_phone: '',
    required_volume_cft: 40,
    estimated_value: 140000,
    source: 'Walk-in / Referral',
  });

  const branchesQuery = useQuery({
    queryKey: ['branches'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; code: string; name: string }> }>('/organization/branches'),
    staleTime: 5 * 60_000,
  });
  const defaultBranchId = branchId ?? branchesQuery.data?.data?.[0]?.id ?? '';

  const leadsQuery = useQuery({
    queryKey: ['leads', branchId],
    queryFn: () =>
      apiFetch<{ data: Lead[] }>(`/crm/leads${branchId ? `?branchId=${branchId}` : ''}`),
  });

  const decayQuery = useQuery({
    queryKey: ['lead-decay-alerts'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          title: string;
          contact_name: string;
          contact_phone: string;
          stage: string;
          hoursIdle: number;
          severity: 'warning' | 'critical';
        }>;
      }>('/crm/leads/decay-alerts'),
  });

  const touchMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/crm/leads/${id}/touch`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lead-decay-alerts'] });
      qc.invalidateQueries({ queryKey: ['leads'] });
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/crm/leads', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leads'] });
      setOpenCreate(false);
      setForm({
        branch_id: '',
        title: '',
        contact_name: '',
        contact_phone: '',
        required_volume_cft: 40,
        estimated_value: 140000,
        source: 'Walk-in / Referral',
      });
    },
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiFetch(`/crm/leads/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leads'] });
    },
  });

  const [quoteNotice, setQuoteNotice] = useState<string | null>(null);
  const createCalcyQuoteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ data: { sheetId: string; invoiceUrl: string; referenceNumber: string } }>(
        `/crm/leads/${id}/create-calcy-quote`,
        { method: 'POST', body: JSON.stringify({}) }
      ),
    onSuccess: (res) => {
      setQuoteNotice(`Created Calcy draft ${res.data.referenceNumber}`);
      if (res.data.invoiceUrl) {
        window.open(res.data.invoiceUrl, '_blank', 'noopener,noreferrer');
      }
      qc.invalidateQueries({ queryKey: ['leads'] });
    },
    onError: (err) => {
      setQuoteNotice(err instanceof Error ? err.message : 'Failed to create Calcy draft');
    },
  });

  const leads = leadsQuery.data?.data ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedBranchId = form.branch_id || defaultBranchId;
    if (!resolvedBranchId) return;
    createMutation.mutate({ ...form, branch_id: resolvedBranchId });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Leads & Follow-ups Pipeline
          </h1>
          <p className="text-sm text-stoneMuted">
            Track timber enquiries from initial contact to order confirmation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
            <button
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                view === 'kanban' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                view === 'table' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
          <button
            type="button"
            onClick={() => setOpenQrModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:border-walnut"
          >
            <QrCode className="h-3.5 w-3.5 text-walnut" />
            Showroom QR Code
          </button>
          <button
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            New Lead
          </button>
        </div>
      </div>

      {quoteNotice && (
        <div className="rounded-lg border border-moss/30 bg-moss/10 px-4 py-2 text-xs text-moss">
          {quoteNotice}
        </div>
      )}

      {/* Deal Decay Alerts (Untouched for 24h - 48h+) */}
      {(decayQuery.data?.data ?? []).length > 0 && (
        <div className="rounded-xl border border-crimson/40 bg-crimson/10 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-crimson">
            <AlertTriangle className="h-4 w-4" />
            Deal Decay Alerts ({decayQuery.data!.data.length} enquiries untouched for 24h+)
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {decayQuery.data!.data.slice(0, 6).map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-surface px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-charcoal">{d.contact_name}</div>
                  <div className="truncate text-[11px] text-stoneMuted">
                    {d.title} •{' '}
                    <span className={d.severity === 'critical' ? 'text-crimson font-semibold' : 'text-sandstone'}>
                      {d.hoursIdle}h idle
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => touchMutation.mutate(d.id)}
                  disabled={touchMutation.isPending}
                  className="inline-flex shrink-0 items-center gap-1 rounded bg-moss px-2 py-1 text-[11px] font-medium text-white hover:bg-moss/90"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Contacted
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {openQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl border border-[var(--color-border)] bg-surface p-6 text-center shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Showroom &amp; Yard QR Lead Capture</h2>
              <button
                type="button"
                onClick={() => setOpenQrModal(false)}
                className="text-stoneMuted hover:text-charcoal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs text-stoneMuted">
              Print this QR code at your showroom or yard. Customers scan to submit enquiries
              directly into your Lead Pipeline.
            </p>
            <div className="my-4 flex justify-center">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                  `${window.location.origin}/enquiry`
                )}`}
                alt="Showroom Enquiry QR Code"
                className="h-48 w-48 rounded-lg border border-white/20 bg-white p-2"
              />
            </div>
            <div className="rounded-md border border-[var(--color-border)] bg-ivory/60 px-2.5 py-1.5 text-[11px] text-charcoal break-all">
              {window.location.origin}/enquiry
            </div>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/enquiry`)}
                className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-charcoal hover:border-walnut"
              >
                Copy Link
              </button>
              <a
                href="/enquiry"
                target="_blank"
                rel="noreferrer"
                className="rounded-md bg-walnut px-3 py-1.5 text-xs font-medium text-white hover:bg-walnut/90"
              >
                Open Form
              </a>
            </div>
          </div>
        </div>
      )}

      {view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {LEAD_STAGES.map((stage, idx) => {
            const stageLeads = leads.filter((l) => l.stage === stage);
            const nextStage = LEAD_STAGES[idx + 1];
            return (
              <div
                key={stage}
                className="w-64 shrink-0 rounded-lg border border-[var(--color-border)] bg-surface p-3 shadow-sm"
              >
                <div className="mb-3 flex items-center justify-between border-b border-[var(--color-border)] pb-2">
                  <span className="text-xs font-semibold text-charcoal">{stage}</span>
                  <span className="rounded-full bg-ivory px-2 py-0.5 text-[10px] font-semibold text-walnut">
                    {stageLeads.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {stageLeads.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-md border border-[var(--color-border)] bg-ivory/50 p-3 text-xs"
                    >
                      <div className="font-semibold text-charcoal">{l.title}</div>
                      <div className="mt-0.5 text-[11px] text-stoneMuted">
                        {l.contact_name} • {l.contact_phone}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums">
                        <span>{l.required_volume_cft ? formatCFT(l.required_volume_cft) : '—'}</span>
                        <span className="font-semibold text-moss">{formatINR(l.estimated_value)}</span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <a
                          href={`https://wa.me/${l.contact_phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-moss/30 bg-moss/10 px-2 py-1 text-[10px] font-medium text-moss"
                        >
                          <MessageCircle className="h-2.5 w-2.5" />
                          WA
                        </a>
                        <button
                          type="button"
                          disabled={createCalcyQuoteMutation.isPending}
                          onClick={() => createCalcyQuoteMutation.mutate(l.id)}
                          title="Create prefilled draft in Hindustan Calcy"
                          className="inline-flex items-center gap-1 rounded border border-walnut/40 bg-walnut/10 px-2 py-1 text-[10px] font-medium text-walnut hover:bg-walnut/20"
                        >
                          <ExternalLink className="h-2.5 w-2.5" />
                          Open in Calcy
                        </button>
                        {nextStage && idx < 6 && (
                          <button
                            onClick={() => stageMutation.mutate({ id: l.id, stage: nextStage })}
                            className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] bg-surface px-2 py-1 text-[10px] font-medium hover:bg-ivory"
                          >
                            Advance <ArrowRight className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3 text-right">Est. Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {leads.map((l) => (
                <tr key={l.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-charcoal">{l.title}</td>
                  <td className="px-4 py-3 text-stoneMuted">
                    {l.contact_name} ({l.contact_phone})
                  </td>
                  <td className="px-4 py-3">{l.stage}</td>
                  <td className="px-4 py-3 text-right font-semibold text-moss tabular-nums">
                    {formatINR(l.estimated_value)}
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
              <h2 className="text-base font-semibold text-charcoal">New Timber Enquiry / Lead</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Enquiry Title</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Teak door frames for Mysore Villa"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Contact Name</label>
                  <input
                    required
                    value={form.contact_name}
                    onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Phone</label>
                  <input
                    required
                    value={form.contact_phone}
                    onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Est. Volume (CFT)</label>
                  <input
                    type="number"
                    value={form.required_volume_cft}
                    onChange={(e) =>
                      setForm({ ...form, required_volume_cft: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Est. Value (₹)</label>
                  <input
                    type="number"
                    value={form.estimated_value}
                    onChange={(e) =>
                      setForm({ ...form, estimated_value: Number(e.target.value) })
                    }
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
                  Save Lead
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
