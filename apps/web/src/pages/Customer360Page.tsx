import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  MessageCircle,
  PhoneCall,
  Plus,
  Search,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';

interface CustomerSummary {
  phoneKey: string;
  name: string;
  phone: string;
  company_name: string | null;
  credit_limit: number;
  total_billed: number;
  total_paid: number;
  outstanding: number;
  invoices_count: number;
  open_leads_count: number;
  last_activity_at: string | null;
}

interface TimelineEvent {
  id: string;
  type: 'invoice' | 'payment' | 'followup' | 'whatsapp' | 'lead';
  title: string;
  detail: string;
  timestamp: string;
  badge?: string;
  invoiceUrl?: string | null;
  collectionId?: string;
  paymentSplit?: { cash?: number; upi?: number; bank?: number } | null;
}

interface ProfileDetailResponse {
  data: {
    profile: {
      name: string;
      phone: string;
      company_name: string | null;
      gstin?: string | null;
      customer_type?: 'b2b' | 'b2c';
      credit_limit: number;
      credit_terms_days: number;
      total_billed: number;
      total_paid: number;
      outstanding: number;
      payment_breakdown?: { cash: number; upi: number; bank: number };
      invoices_count: number;
      open_leads_count: number;
    };
    timeline: TimelineEvent[];
  };
}

export function Customer360Page() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [noteForm, setNoteForm] = useState({
    channel: 'call' as 'call' | 'whatsapp' | 'meeting' | 'note',
    notes: '',
  });

  const listQuery = useQuery({
    queryKey: ['customers-360', search],
    queryFn: () =>
      apiFetch<{ data: CustomerSummary[] }>(
        `/customers-360${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''}`
      ),
  });

  const customers = listQuery.data?.data ?? [];
  const activeKey = useMemo(
    () => selectedPhone || customers[0]?.phoneKey || null,
    [selectedPhone, customers]
  );

  const detailQuery = useQuery({
    queryKey: ['customer-360-detail', activeKey],
    queryFn: () =>
      apiFetch<ProfileDetailResponse>(`/customers-360/${encodeURIComponent(activeKey!)}`),
    enabled: Boolean(activeKey),
  });

  const noteMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/customers-360/${encodeURIComponent(activeKey!)}/notes`, {
        method: 'POST',
        body: JSON.stringify(noteForm),
      }),
    onSuccess: () => {
      setNoteForm((f) => ({ ...f, notes: '' }));
      qc.invalidateQueries({ queryKey: ['customer-360-detail', activeKey] });
    },
  });

  const profile = detailQuery.data?.data.profile;
  const timeline = detailQuery.data?.data.timeline ?? [];

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKey || !noteForm.notes.trim()) return;
    noteMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
          Customer 360° Profile &amp; Unified Timeline
        </h1>
        <p className="text-sm text-stoneMuted">
          Matched by phone number across Calci invoices, credit limits, WhatsApp logs, and follow-ups.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Directory */}
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 lg:col-span-4">
          <div className="relative mb-3">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stoneMuted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or phone..."
              className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 py-1.5 pl-8 pr-3 text-xs text-charcoal focus:border-walnut focus:outline-none"
            />
          </div>

          <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
            {customers.length === 0 ? (
              <div className="py-10 text-center text-xs text-stoneMuted">
                No customers found yet.
              </div>
            ) : (
              customers.map((c) => {
                const isSelected = c.phoneKey === activeKey;
                return (
                  <button
                    key={c.phoneKey}
                    type="button"
                    onClick={() => setSelectedPhone(c.phoneKey)}
                    className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-walnut bg-walnut/20 text-charcoal'
                        : 'border-transparent hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-charcoal">{c.name}</span>
                      {c.outstanding > 0 && (
                        <span className="text-[11px] font-medium text-crimson tabular-nums">
                          Due {formatINR(c.outstanding)}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-stoneMuted">
                      <span>{c.phone}</span>
                      <span>{c.invoices_count} inv • {c.open_leads_count} leads</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 360 Profile + Timeline */}
        <div className="space-y-4 lg:col-span-8">
          {!profile ? (
            <div className="rounded-xl border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
              Select a customer from the left to inspect their 360° profile and chronological timeline.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <UserCheck className="h-5 w-5 text-walnut" />
                      <h2 className="text-xl font-semibold text-charcoal">{profile.name}</h2>
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-charcoal">
                        {profile.customer_type ?? 'b2c'}
                      </span>
                      {profile.gstin && (
                        <span className="rounded bg-moss/15 px-2 py-0.5 text-[10px] font-semibold text-moss tabular-nums">
                          GST: {profile.gstin}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-stoneMuted">
                      {profile.phone}
                      {profile.company_name ? ` • ${profile.company_name}` : ''}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <div className="text-stoneMuted">Credit Limit</div>
                    <div className="text-base font-semibold text-charcoal tabular-nums">
                      {formatINR(profile.credit_limit)}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-[var(--color-border)] bg-ivory/40 p-3">
                    <div className="text-[11px] text-stoneMuted">Total Billed</div>
                    <div className="mt-0.5 text-sm font-semibold text-charcoal tabular-nums">
                      {formatINR(profile.total_billed)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border)] bg-ivory/40 p-3">
                    <div className="text-[11px] text-stoneMuted">Total Paid</div>
                    <div className="mt-0.5 text-sm font-semibold text-moss tabular-nums">
                      {formatINR(profile.total_paid)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border)] bg-ivory/40 p-3">
                    <div className="text-[11px] text-stoneMuted">Remaining Due</div>
                    <div className="mt-0.5 text-sm font-semibold text-crimson tabular-nums">
                      {formatINR(profile.outstanding)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border)] bg-ivory/40 p-3">
                    <div className="text-[11px] text-stoneMuted">Payment Split</div>
                    <div className="mt-0.5 text-[11px] font-medium text-charcoal tabular-nums">
                      C:{formatINR(profile.payment_breakdown?.cash ?? 0)} • U:{formatINR(profile.payment_breakdown?.upi ?? 0)} • B:{formatINR(profile.payment_breakdown?.bank ?? 0)}
                    </div>
                  </div>
                </div>

                {/* Quick Call / Note Logger */}
                <form onSubmit={handleAddNote} className="mt-4 flex flex-wrap gap-2">
                  <select
                    value={noteForm.channel}
                    onChange={(e) =>
                      setNoteForm((f) => ({
                        ...f,
                        channel: e.target.value as 'call' | 'whatsapp' | 'meeting' | 'note',
                      }))
                    }
                    className="rounded-lg border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-xs text-charcoal"
                  >
                    <option value="call">Phone Call</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="meeting">Meeting</option>
                    <option value="note">Internal Note</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={noteForm.notes}
                    onChange={(e) => setNoteForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Log a call summary or customer note..."
                    className="flex-1 rounded-lg border border-[var(--color-border)] bg-ivory/60 px-3 py-1.5 text-xs text-charcoal focus:border-walnut focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={noteMutation.isPending}
                    className="inline-flex items-center gap-1 rounded-lg bg-walnut px-3 py-1.5 text-xs font-medium text-white hover:bg-walnut/90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Log Note
                  </button>
                </form>
              </div>

              {/* Chronological Timeline */}
              <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
                <h3 className="mb-4 text-sm font-semibold text-charcoal">
                  Unified Chronological Timeline
                </h3>
                {timeline.length === 0 ? (
                  <div className="py-6 text-center text-xs text-stoneMuted">
                    No timeline events recorded for this customer yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {timeline.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-start gap-3 rounded-lg border border-[var(--color-border)] bg-ivory/30 p-3 text-xs"
                      >
                        <div className="mt-0.5 rounded-md bg-white/10 p-1.5 text-walnut">
                          {ev.type === 'invoice' ? (
                            <FileText className="h-3.5 w-3.5" />
                          ) : ev.type === 'payment' ? (
                            <CreditCard className="h-3.5 w-3.5 text-moss" />
                          ) : ev.type === 'whatsapp' ? (
                            <MessageCircle className="h-3.5 w-3.5 text-moss" />
                          ) : ev.type === 'lead' ? (
                            <Sparkles className="h-3.5 w-3.5 text-sandstone" />
                          ) : (
                            <PhoneCall className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-2 font-semibold text-charcoal">
                              {ev.title}
                              {ev.invoiceUrl && (
                                <a
                                  href={ev.invoiceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded bg-walnut/15 px-1.5 py-0.5 text-[10px] font-medium text-walnut hover:bg-walnut/25"
                                >
                                  <ExternalLink className="h-2.5 w-2.5" />
                                  Open Invoice
                                </a>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-stoneMuted tabular-nums">
                              <Clock className="h-3 w-3" />
                              {new Date(ev.timestamp).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <p className="mt-1 text-charcoal/85">{ev.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
