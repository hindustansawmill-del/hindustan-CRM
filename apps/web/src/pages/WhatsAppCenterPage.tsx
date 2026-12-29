import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Megaphone,
  MessageCircle,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';

interface WaTemplate {
  id: string;
  name: string;
  meta_template_name: string;
  category: 'UTILITY' | 'MARKETING';
  language_code: string;
  body_preview: string;
}

interface WaLog {
  id: string;
  recipient_name: string;
  recipient_phone: string;
  message_type: string;
  template_name: string | null;
  rendered_body: string;
  status: string;
  error_message: string | null;
  sent_at: string;
}

interface WaStatus {
  configured: boolean;
  provider?: 'whatsapp_soft_bridge' | 'meta_cloud';
  apiVersion: string;
  defaultTemplate: string;
  cronEnabled: boolean;
  reminderFrequencyHours?: number;
}

const REMINDER_FREQUENCY_OPTIONS = [
  { hours: 6, label: 'Every 6 hours' },
  { hours: 12, label: 'Every 12 hours' },
  { hours: 24, label: 'Once a day (Daily)' },
  { hours: 48, label: 'Every 2 days' },
  { hours: 72, label: 'Every 3 days' },
  { hours: 168, label: 'Once a week' },
] as const;

export function WhatsAppCenterPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'compose' | 'templates' | 'logs'>('compose');
  const [openAddTemplate, setOpenAddTemplate] = useState(false);

  const [sendForm, setSendForm] = useState({
    mode: 'template' as 'template' | 'freeform_text',
    message_type: 'marketing' as 'marketing' | 'overdue_reminder' | 'custom',
    meta_template_name: '',
    language_code: 'en',
    variablesText: '{{customer_name}}, Nilambur Teak & Honne, 31 Dec 2026',
    custom_text: '',
    recipientsText: '',
  });

  const [tplForm, setTplForm] = useState({
    name: '',
    meta_template_name: '',
    category: 'MARKETING' as 'UTILITY' | 'MARKETING',
    language_code: 'en',
    body_preview: '',
  });

  const [sendFeedback, setSendFeedback] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['wa-status'],
    queryFn: () => apiFetch<{ data: WaStatus }>('/whatsapp/status'),
    retry: false,
  });

  const templatesQuery = useQuery({
    queryKey: ['wa-templates'],
    queryFn: () => apiFetch<{ data: WaTemplate[] }>('/whatsapp/templates'),
    retry: false,
  });

  const logsQuery = useQuery({
    queryKey: ['wa-logs'],
    queryFn: () => apiFetch<{ data: WaLog[] }>('/whatsapp/logs'),
    enabled: tab === 'logs',
    retry: false,
  });

  const customersQuery = useQuery({
    queryKey: ['credit-customers'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; name: string; phone: string }> }>('/credit/customers'),
    retry: false,
  });

  const updateFrequencyMutation = useMutation({
    mutationFn: (frequencyHours: number) =>
      apiFetch<{ data: { reminderFrequencyHours: number } }>('/whatsapp/reminder-settings', {
        method: 'PATCH',
        body: JSON.stringify({ frequencyHours }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['wa-status'] });
      const label =
        REMINDER_FREQUENCY_OPTIONS.find((o) => o.hours === res.data.reminderFrequencyHours)
          ?.label ?? `Every ${res.data.reminderFrequencyHours} hours`;
      setSendFeedback(`Reminder frequency updated to: ${label}`);
    },
  });

  const runRemindersMutation = useMutation({
    mutationFn: () => apiFetch<{ data: { configured: boolean; eligibleCount: number; sentCount: number; message?: string } }>('/whatsapp/run-overdue-reminders', { method: 'POST' }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['wa-logs'] });
      const d = res.data;
      setSendFeedback(
        d.configured
          ? `Overdue reminder job ran: ${d.sentCount} of ${d.eligibleCount} eligible customers messaged.`
          : d.message || 'Meta WhatsApp credentials not configured.'
      );
    },
  });

  const sendMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ data: Array<{ phone: string; status: string; error?: string }> }>('/whatsapp/send', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['wa-logs'] });
      const sent = res.data.filter((r) => r.status === 'sent').length;
      setSendFeedback(`Processed ${res.data.length} recipients (${sent} sent).`);
    },
  });

  const createTplMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/whatsapp/templates', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wa-templates'] });
      setOpenAddTemplate(false);
      setTplForm({
        name: '',
        meta_template_name: '',
        category: 'MARKETING',
        language_code: 'en',
        body_preview: '',
      });
    },
  });

  const status = statusQuery.data?.data;
  const templates = templatesQuery.data?.data ?? [];
  const logs = logsQuery.data?.data ?? [];
  const customers = customersQuery.data?.data ?? [];

  const addAllCustomers = () => {
    const lines = customers
      .filter((c) => c.phone && c.phone !== 'N/A')
      .map((c) => `${c.name}, ${c.phone}`);
    setSendForm((f) => ({ ...f, recipientsText: lines.join('\n') }));
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    setSendFeedback(null);
    const recipients = sendForm.recipientsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [namePart, phonePart] = line.split(',').map((s) => s.trim());
        return phonePart
          ? { name: namePart || 'Customer', phone: phonePart }
          : { name: 'Customer', phone: namePart || '' };
      })
      .filter((r) => r.phone.length >= 8);

    if (recipients.length === 0) {
      setSendFeedback('Add at least one valid recipient (Name, Phone per line).');
      return;
    }

    sendMutation.mutate({
      recipients,
      mode: sendForm.mode,
      message_type: sendForm.message_type,
      meta_template_name: sendForm.meta_template_name,
      language_code: sendForm.language_code,
      variables: sendForm.variablesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      custom_text: sendForm.custom_text,
    });
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    createTplMutation.mutate(tplForm);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            WhatsApp Automation &amp; Marketing
          </h1>
          <p className="text-sm text-stoneMuted">
            Automated overdue payment reminders, custom messages, and marketing campaigns via Meta
            WhatsApp Cloud API.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-surface px-2.5 py-1.5 text-xs">
            <span className="text-stoneMuted">Frequency:</span>
            <select
              aria-label="Reminder frequency"
              value={status?.reminderFrequencyHours ?? 24}
              onChange={(e) => updateFrequencyMutation.mutate(Number(e.target.value))}
              disabled={updateFrequencyMutation.isPending}
              className="bg-transparent font-medium text-charcoal focus:outline-none"
            >
              {REMINDER_FREQUENCY_OPTIONS.map((opt) => (
                <option key={opt.hours} value={opt.hours} className="bg-[#27282C] text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => runRemindersMutation.mutate()}
            disabled={runRemindersMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-md bg-moss px-3.5 py-2 text-xs font-medium text-white hover:bg-moss/90"
          >
            <BellRing className="h-3.5 w-3.5" />
            {runRemindersMutation.isPending ? 'Checking...' : 'Run Overdue Reminders Now'}
          </button>
        </div>
      </div>

      {/* Meta Cloud API Connection Status */}
      {status && !status.configured && (
        <div className="flex items-start gap-2.5 rounded-lg border border-sandstone bg-surface p-4 text-xs text-charcoal">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-walnut" />
          <div>
            <strong>Meta WhatsApp Cloud API not connected yet:</strong> Add{' '}
            <code>WHATSAPP_PHONE_NUMBER_ID</code> and <code>WHATSAPP_ACCESS_TOKEN</code> in{' '}
            <code>.env</code> (and set <code>WHATSAPP_CRON_ENABLED=true</code> for automatic
            background runs). Pre-approved Meta templates are required to start conversations
            outside a 24-hour customer reply window; free-form custom text works within 24 hours of a
            customer message.
          </div>
        </div>
      )}

      {status?.configured && (
        <div className="flex items-center gap-2 rounded-lg border border-moss/30 bg-moss/10 p-3 text-xs text-moss">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {status.provider === 'whatsapp_soft_bridge'
              ? 'Connected via Hindustan Connect (whatsapp soft)'
              : `Meta WhatsApp Cloud API (${status.apiVersion}) connected`}{' '}
            • Reminder Frequency:{' '}
            <strong>
              {REMINDER_FREQUENCY_OPTIONS.find(
                (o) => o.hours === (status.reminderFrequencyHours ?? 24)
              )?.label ?? `Every ${status.reminderFrequencyHours ?? 24} hours`}
            </strong>{' '}
            • Auto-scheduler:{' '}
            <strong>{status.cronEnabled ? 'Enabled' : 'Manual Trigger Only'}</strong>
          </span>
        </div>
      )}

      {sendFeedback && (
        <div className="rounded-md border border-[var(--color-border)] bg-surface p-3 text-xs text-charcoal">
          {sendFeedback}
        </div>
      )}

      {sendMutation.isError && (
        <div className="rounded-md border border-crimson/30 bg-crimson/5 p-3 text-xs text-crimson">
          {sendMutation.error instanceof Error ? sendMutation.error.message : 'Send failed'}
        </div>
      )}

      <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
        <button
          onClick={() => setTab('compose')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium ${
            tab === 'compose' ? 'bg-walnut text-white' : 'text-stoneMuted'
          }`}
        >
          <Megaphone className="h-3.5 w-3.5" />
          Send Custom / Marketing
        </button>
        <button
          onClick={() => setTab('templates')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium ${
            tab === 'templates' ? 'bg-walnut text-white' : 'text-stoneMuted'
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Templates ({templates.length})
        </button>
        <button
          onClick={() => setTab('logs')}
          className={`rounded px-3 py-1.5 font-medium ${
            tab === 'logs' ? 'bg-walnut text-white' : 'text-stoneMuted'
          }`}
        >
          Delivery Logs
        </button>
      </div>

      {tab === 'compose' && (
        <form
          onSubmit={handleSend}
          className="grid grid-cols-1 gap-6 rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-sm lg:grid-cols-2"
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Message Mode</label>
                <select
                  value={sendForm.mode}
                  onChange={(e) =>
                    setSendForm({
                      ...sendForm,
                      mode: e.target.value as 'template' | 'freeform_text',
                    })
                  }
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  <option value="template">Meta Approved Template (Anytime)</option>
                  <option value="freeform_text">Free-form Custom Text (24h Reply Window)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Category</label>
                <select
                  value={sendForm.message_type}
                  onChange={(e) =>
                    setSendForm({
                      ...sendForm,
                      message_type: e.target.value as 'marketing' | 'overdue_reminder' | 'custom',
                    })
                  }
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  <option value="marketing">Marketing Campaign</option>
                  <option value="overdue_reminder">Overdue Payment Reminder</option>
                  <option value="custom">Custom Follow-up</option>
                </select>
              </div>
            </div>

            {sendForm.mode === 'template' ? (
              <>
                <div>
                  <label className="mb-1 block font-medium">Saved Template</label>
                  <select
                    value={sendForm.meta_template_name}
                    onChange={(e) =>
                      setSendForm({ ...sendForm, meta_template_name: e.target.value })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.meta_template_name}>
                        {t.name} ({t.category}) — {t.meta_template_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">
                    Template Variables (comma-separated, supports <code>{'{{customer_name}}'}</code>)
                  </label>
                  <input
                    value={sendForm.variablesText}
                    onChange={(e) => setSendForm({ ...sendForm, variablesText: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="mb-1 block font-medium">
                  Custom Message Text (supports <code>{'{{customer_name}}'}</code>)
                </label>
                <textarea
                  rows={4}
                  value={sendForm.custom_text}
                  onChange={(e) => setSendForm({ ...sendForm, custom_text: e.target.value })}
                  placeholder="Hello {{customer_name}}, fresh Nilambur Teak stock is now available at Hindustan Saw Mill..."
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <label className="font-medium">Recipients (one per line: Name, Phone)</label>
              <button
                type="button"
                onClick={addAllCustomers}
                className="text-[11px] font-medium text-walnut hover:underline"
              >
                + Load All CRM Customers ({customers.length})
              </button>
            </div>
            <textarea
              rows={7}
              value={sendForm.recipientsText}
              onChange={(e) => setSendForm({ ...sendForm, recipientsText: e.target.value })}
              placeholder={'Raghavendra Rao, +91 98451 77889\nAnanya Builders, +91 99001 55667'}
              className="w-full rounded border border-[var(--color-border)] px-2.5 py-2 font-mono text-[11px]"
            />
            <button
              type="submit"
              disabled={sendMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-4 py-2 font-medium text-white hover:bg-walnut/90"
            >
              <Send className="h-3.5 w-3.5" />
              {sendMutation.isPending ? 'Sending...' : 'Send WhatsApp Messages'}
            </button>
          </div>
        </form>
      )}

      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setOpenAddTemplate(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3 py-1.5 text-xs font-medium text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Template
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {templates.map((t) => (
              <div
                key={t.id}
                className="rounded-lg border border-[var(--color-border)] bg-surface p-4 text-xs shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-charcoal">{t.name}</span>
                  <span className="rounded bg-ivory px-2 py-0.5 text-[10px] font-semibold text-walnut">
                    {t.category}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-stoneMuted">
                  {t.meta_template_name} ({t.language_code})
                </div>
                <p className="mt-2 rounded bg-ivory/60 p-2.5 text-charcoal">{t.body_preview}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 text-stoneMuted tabular-nums">
                    {new Date(l.sent_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-charcoal">{l.recipient_name}</div>
                    <div className="text-[11px] text-stoneMuted">{l.recipient_phone}</div>
                  </td>
                  <td className="px-4 py-2.5 capitalize">{l.message_type.replace('_', ' ')}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-charcoal">{l.rendered_body}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        l.status === 'sent'
                          ? 'bg-moss/15 text-moss'
                          : 'bg-crimson/10 text-crimson'
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openAddTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">Save WhatsApp Template</h2>
              <button onClick={() => setOpenAddTemplate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTemplate} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Display Name</label>
                <input
                  required
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                  placeholder="Monsoon Teak Offer"
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Meta Template Name</label>
                  <input
                    required
                    value={tplForm.meta_template_name}
                    onChange={(e) =>
                      setTplForm({ ...tplForm, meta_template_name: e.target.value })
                    }
                    placeholder="monsoon_teak_offer"
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Category</label>
                  <select
                    value={tplForm.category}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        category: e.target.value as 'UTILITY' | 'MARKETING',
                      })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="MARKETING">MARKETING</option>
                    <option value="UTILITY">UTILITY</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Message Body Preview</label>
                <textarea
                  required
                  rows={3}
                  value={tplForm.body_preview}
                  onChange={(e) => setTplForm({ ...tplForm, body_preview: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenAddTemplate(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createTplMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Save Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
