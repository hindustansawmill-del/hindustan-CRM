import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  HandCoins,
  Layers,
  MessageCircle,
  PhoneCall,
  RefreshCw,
  Search,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ProformaInvoicePreviewModal } from '@/components/ProformaInvoicePreviewModal';
import { apiFetch } from '@/services/api';
import { supabase } from '@/services/supabase';

interface FollowUp {
  id: string;
  channel: string;
  due_at: string | null;
  notes: string;
  created_at: string;
}

interface Handover {
  id: string;
  amount: number;
  payment_method: string;
  reference_number: string | null;
  received_at: string;
}

interface CollectionItem {
  id: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string;
  customer_gstin?: string | null;
  customer_company: string | null;
  customer_address: string | null;
  customer_due_date: string | null;
  auto_remind_customer: boolean;
  customer_amount_paid_direct: number;
  last_customer_reminder_at: string | null;
  invoice_items_json: Array<{
    sku?: string;
    name?: string;
    qty?: number;
    pieces?: number | null;
    unit?: string;
    rate?: number;
    grade?: string | null;
    cut_to_size?: string | null;
    amount?: number;
  }>;
  salesperson_name: string;
  salesperson_phone: string | null;
  order_summary: string | null;
  total_order_amount: number;
  amount_collected_by_salesperson: number;
  amount_handed_over: number;
  balance_due_from_salesperson: number;
  collection_mode: string;
  payment_mode?: 'cash' | 'upi' | 'credit' | 'split';
  upi_reference?: string | null;
  customer_required_date?: string | null;
  alterations?: string | null;
  requires_alteration?: boolean;
  accounts_clearance_status?: 'pending_verification' | 'cleared' | 'on_hold';
  accounts_decision_notes?: string | null;
  priority_level?: string | null;
  execution_status?: string | null;
  invoice_status?: 'confirmed' | 'unconfirmed';
  calci_sheet_id?: string | null;
  invoice_url?: string | null;
  voucher_type?: 'sales' | 'purchase';
  sheet_mode?: 'billing' | 'measurement';
  log_type?: 'cut' | 'round';
  customer_type?: 'b2b' | 'b2c';
  payment_method?: string | null;
  payment_split?: { cash?: number; upi?: number; bank?: number } | null;
  discount_amount?: number;
  gst_percent?: number;
  gst_amount?: number;
  charges_total?: number;
  is_imported?: boolean;
  vehicle_no?: string | null;
  boe_no?: string | null;
  destination?: string | null;
  permit_meta?: { passNumber?: string; depot?: string } | null;
  last_pushed_to_calci_at?: string | null;
  sync_error?: string | null;
  status: string;
  confirmed_at: string;
  notes: string | null;
  follow_ups: FollowUp[];
  handovers: Handover[];
}

interface SyncStatusSummary {
  configured: boolean;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: number;
  lastSyncedAt: string | null;
  lastStatus: string;
  migrationPending: boolean;
}

interface SalespersonSummary {
  salesperson_name: string;
  salesperson_phone: string | null;
  orders_count: number;
  confirmed_count?: number;
  enquiry_count?: number;
  total_billed: number;
  total_collected: number;
  total_upi: number;
  total_bank: number;
  total_direct_upi_bank: number;
  total_received: number;
  total_customer_due: number;
  total_handed_over: number;
  balance_due: number;
  accounts_updated_count: number;
  last_activity_at: string | null;
}

interface CollectionsResponse {
  data: {
    collections: CollectionItem[];
    salespersonSummary: SalespersonSummary[];
    syncStatus?: SyncStatusSummary | null;
  };
}

function formatOrderSummary(summary: string | null): string {
  if (!summary) return '—';
  return summary.replace(/\d+\.\d{3,}/g, (match) => Number(match).toFixed(2));
}

export function SalespersonCollectionsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [selectedSp, setSelectedSp] = useState<string | null>(null);
  const [sectionTab, setSectionTab] = useState<'sales' | 'purchase' | 'enquiries' | 'measurement'>('sales');
  const [gstFilter, setGstFilter] = useState<'all' | 'with_gst' | 'without_gst'>('all');
  const [confirmFilter, setConfirmFilter] = useState<'all' | 'confirmed' | 'unconfirmed'>('all');
  const [detailItem, setDetailItem] = useState<CollectionItem | null>(null);
  const [proformaItem, setProformaItem] = useState<CollectionItem | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [openBatchModal, setOpenBatchModal] = useState(false);
  const [batchSp, setBatchSp] = useState('');
  const [batchMethod, setBatchMethod] = useState<'cash' | 'bank_transfer' | 'upi' | 'cheque'>('cash');
  const [batchRef, setBatchRef] = useState('');

  const syncCalciMutation = useMutation({
    mutationFn: (full: boolean) =>
      apiFetch<{
        data: {
          syncedCount: number;
          createdCount?: number;
          updatedCount?: number;
          leadsCompleted?: number;
          migrationPending?: boolean;
        };
      }>(`/crm/collections/sync-calci${full ? '?full=true' : ''}`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
      qc.invalidateQueries({ queryKey: ['priority-queue'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      const d = res.data;
      setSyncNotice(
        `Synced ${d.syncedCount} sheets from Calcy API (${d.createdCount ?? 0} new, ${d.updatedCount ?? 0} updated${d.leadsCompleted ? `, ${d.leadsCompleted} leads completed` : ''}).${d.migrationPending ? ' Note: run migration 0010 in Supabase to store split payment & permit columns.' : ''}`
      );
    },
    onError: (err) => {
      setSyncNotice(err instanceof Error ? err.message : 'Sync failed');
    },
  });

  const batchHandoverMutation = useMutation({
    mutationFn: (payload: {
      salesperson_name: string;
      payment_method: string;
      reference_number?: string;
    }) =>
      apiFetch<{ data: { settledCount: number; totalSettled: number } }>(
        '/crm/collections/batch-handover',
        { method: 'POST', body: JSON.stringify(payload) }
      ),
    onSuccess: (res) => {
      invalidateFinancialViews();
      setOpenBatchModal(false);
      setBatchRef('');
      setSyncNotice(
        `Batch handover recorded: ${res.data.settledCount} invoices settled (${formatINR(res.data.totalSettled)}).`
      );
    },
    onError: (err) => {
      setSyncNotice(err instanceof Error ? err.message : 'Batch handover failed');
    },
  });

  const handleExportCsv = async () => {
    try {
      const headers = new Headers();
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          headers.set('Authorization', `Bearer ${data.session.access_token}`);
        }
      }
      const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';
      const voucher = sectionTab === 'purchase' ? 'purchase' : sectionTab === 'sales' ? 'sales' : 'all';
      const res = await fetch(`${base}/crm/collections/export-csv?voucher=${voucher}`, { headers });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hindustan-crm-${voucher}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'CSV export failed');
    }
  };
  const [followUpItem, setFollowUpItem] = useState<CollectionItem | null>(null);
  const [handoverItem, setHandoverItem] = useState<CollectionItem | null>(null);

  const [detailForm, setDetailForm] = useState({
    customer_due_date: '',
    auto_remind_customer: false,
    customer_amount_paid_direct: 0,
    notes: '',
  });

  const [fuForm, setFuForm] = useState({ channel: 'call', due_at: '', notes: '' });
  const [hoForm, setHoForm] = useState({
    amount: 0,
    payment_method: 'cash',
    reference_number: '',
    notes: '',
  });

  const invalidateFinancialViews = () => {
    qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
    qc.invalidateQueries({ queryKey: ['owner-oversight'] });
    qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
    qc.invalidateQueries({ queryKey: ['accounts-daily-invoices'] });
    qc.invalidateQueries({ queryKey: ['accounts-ledger'] });
    qc.invalidateQueries({ queryKey: ['accounts-ledger-detail'] });
    qc.invalidateQueries({ queryKey: ['party-full-profile'] });
    qc.invalidateQueries({ queryKey: ['accounts-cashbook'] });
    qc.invalidateQueries({ queryKey: ['accounts-daybook'] });
    qc.invalidateQueries({ queryKey: ['accounts-followups'] });
    qc.invalidateQueries({ queryKey: ['account-invoice-detail'] });
  };

  const query = useQuery({
    queryKey: ['salesperson-collections'],
    queryFn: () => apiFetch<CollectionsResponse>('/crm/collections'),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const updateAccountantMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/crm/collections/${id}/accountant-update`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidateFinancialViews();
      setDetailItem(null);
    },
  });

  const [quickPayForm, setQuickPayForm] = useState({
    total_order_amount: 0,
    cash: 0,
    upi: 0,
    bank: 0,
    upi_reference: '',
    payment_note: '',
  });
  const [quickPayNotice, setQuickPayNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const saveQuickPaymentMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: typeof quickPayForm }) => {
      const cash = Math.max(0, Number(payload.cash) || 0);
      const upi = Math.max(0, Number(payload.upi) || 0);
      const bank = Math.max(0, Number(payload.bank) || 0);
      const total = Math.max(0, Number(payload.total_order_amount) || 0);
      const totalPaid = cash + upi + bank;
      const nonZeroMethods = [cash > 0 ? 'cash' : null, upi > 0 ? 'upi' : null, bank > 0 ? 'bank' : null].filter(Boolean) as Array<'cash' | 'upi' | 'bank'>;
      const payment_method: 'cash' | 'upi' | 'bank' | 'split' =
        nonZeroMethods.length > 1 ? 'split' : nonZeroMethods[0] ?? 'cash';
      const payment_mode: 'full' | 'advance' | 'credit' =
        totalPaid <= 0 ? 'credit' : total > 0 && totalPaid >= total ? 'full' : 'advance';

      return apiFetch<{ data: CollectionItem; calcyPush?: { pushed: boolean; error?: string } }>(
        `/accounts/invoices/${id}/update-payment`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            payment_mode,
            payment_method,
            payment_split: { cash, upi, bank },
            total_order_amount: total,
            upi_reference: payload.upi_reference.trim() || null,
            payment_note: payload.payment_note.trim() || null,
          }),
        }
      );
    },
    onSuccess: (res) => {
      invalidateFinancialViews();
      qc.invalidateQueries({ queryKey: ['priority-queue'] });
      const updated = res.data;
      setDetailItem((prev) => (prev ? { ...prev, ...updated } : prev));
      setDetailForm((prev) => ({
        ...prev,
        customer_amount_paid_direct: Number(updated.customer_amount_paid_direct ?? 0),
      }));
      setQuickPayNotice({
        ok: true,
        text: res.calcyPush?.pushed
          ? 'Payment saved & synced live to Calcy and creator card!'
          : `Payment saved in CRM & creator card.${res.calcyPush?.error ? ` (Calcy note: ${res.calcyPush.error})` : ''}`,
      });
    },
    onError: (err) => {
      setQuickPayNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save payment',
      });
    },
  });

  const [reminderNotice, setReminderNotice] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const reminderMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ data: { reminded: boolean; sent?: boolean; error?: string } }>(
        `/crm/collections/${id}/send-reminder`,
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
      qc.invalidateQueries({ queryKey: ['owner-oversight'] });
      qc.invalidateQueries({ queryKey: ['wa-logs'] });
      if (res.data.sent) {
        setReminderNotice({
          ok: true,
          text: 'WhatsApp reminder sent immediately via Hindustan Connect!',
        });
      } else {
        setReminderNotice({
          ok: false,
          text: res.data.error
            ? `Logged, but WhatsApp send failed: ${res.data.error}`
            : 'Reminder logged (WhatsApp bridge not active).',
        });
      }
    },
    onError: (err) => {
      setReminderNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to send reminder',
      });
    },
  });

  const followUpMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/crm/collections/${id}/follow-ups`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['salesperson-collections'] });
      qc.invalidateQueries({ queryKey: ['owner-oversight'] });
      setFuForm({ channel: 'call', due_at: '', notes: '' });
      setFollowUpItem(null);
    },
  });

  const handoverMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/crm/collections/${id}/handovers`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidateFinancialViews();
      setHandoverItem(null);
    },
  });

  const allCollections = query.data?.data?.collections ?? [];
  const syncStatus = query.data?.data?.syncStatus;

  const sectionCounts = {
    sales: allCollections.filter(
      (c) => (c.voucher_type ?? 'sales') === 'sales' && (c.sheet_mode ?? 'billing') === 'billing' && (c.invoice_status ?? 'confirmed') === 'confirmed'
    ).length,
    purchase: allCollections.filter((c) => (c.voucher_type ?? 'sales') === 'purchase').length,
    enquiries: allCollections.filter(
      (c) => (c.voucher_type ?? 'sales') === 'sales' && (c.sheet_mode ?? 'billing') === 'billing' && (c.invoice_status ?? 'confirmed') !== 'confirmed'
    ).length,
    measurement: allCollections.filter((c) => (c.sheet_mode ?? 'billing') === 'measurement').length,
  };

  const tabCollections = allCollections.filter((c) => {
    const vType = c.voucher_type ?? 'sales';
    const sMode = c.sheet_mode ?? 'billing';
    const invStatus = c.invoice_status ?? 'confirmed';

    if (sectionTab === 'measurement') {
      return sMode === 'measurement';
    }
    if (sectionTab === 'purchase') {
      return vType === 'purchase';
    }
    if (sectionTab === 'enquiries') {
      return vType === 'sales' && sMode === 'billing' && invStatus !== 'confirmed';
    }
    return vType === 'sales' && sMode === 'billing' && invStatus === 'confirmed';
  });

  // Compute creator cards live from the active tab's invoices so EVERY price, discount,
  // Cash, UPI, Bank, or Split update saved in Accounts immediately syncs on the creator's card!
  const summary: SalespersonSummary[] = (() => {
    const map = new Map<string, SalespersonSummary>();
    for (const c of tabCollections) {
      const displayName = String(c.salesperson_name || 'Unassigned Staff').trim();
      const key = displayName.toLowerCase();
      const prev = map.get(key) ?? {
        salesperson_name: displayName,
        salesperson_phone: c.salesperson_phone ?? null,
        orders_count: 0,
        total_billed: 0,
        total_collected: 0,
        total_upi: 0,
        total_bank: 0,
        total_direct_upi_bank: 0,
        total_received: 0,
        total_customer_due: 0,
        total_handed_over: 0,
        balance_due: 0,
        accounts_updated_count: 0,
        last_activity_at: null,
      };
      if (!prev.salesperson_phone && c.salesperson_phone) {
        prev.salesperson_phone = c.salesperson_phone;
      }
      const billed = Number(c.total_order_amount ?? 0);
      const split = c.payment_split ?? {};
      const hasSplit =
        Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0) > 0;
      const cash = Number(c.amount_collected_by_salesperson ?? 0);
      const direct = Number(c.customer_amount_paid_direct ?? 0);
      const upi = hasSplit ? Number(split.upi ?? 0) : direct;
      const bank = hasSplit ? Number(split.bank ?? 0) : 0;
      const paid = cash + direct;
      const custDue = Math.max(0, billed - paid);

      prev.orders_count += 1;
      prev.total_billed += billed;
      prev.total_collected += cash;
      prev.total_upi += upi;
      prev.total_bank += bank;
      prev.total_direct_upi_bank += direct;
      prev.total_received += paid;
      prev.total_customer_due += custDue;
      prev.total_handed_over += Number(c.amount_handed_over ?? 0);
      prev.balance_due += Number(c.balance_due_from_salesperson ?? 0);
      if (c.last_pushed_to_calci_at) prev.accounts_updated_count += 1;
      const ts = c.last_pushed_to_calci_at || c.confirmed_at || '';
      if (ts && (!prev.last_activity_at || ts > prev.last_activity_at)) {
        prev.last_activity_at = ts;
      }
      map.set(key, prev);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.total_received - a.total_received || b.total_billed - a.total_billed
    );
  })();

  const collections = tabCollections.filter((c) => {
    const invStatus = c.invoice_status ?? 'confirmed';
    if (selectedSp) {
      const spName = String(c.salesperson_name || 'Unassigned Staff').trim().toLowerCase();
      if (spName !== selectedSp.toLowerCase()) return false;
    }

    const hasGstin = Boolean(c.customer_gstin?.trim());
    if (gstFilter === 'with_gst' && !hasGstin) return false;
    if (gstFilter === 'without_gst' && hasGstin) return false;
    if (confirmFilter !== 'all' && invStatus !== confirmFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.salesperson_name.toLowerCase().includes(q) ||
      c.customer_name.toLowerCase().includes(q) ||
      c.external_order_id.toLowerCase().includes(q) ||
      (c.customer_gstin ?? '').toLowerCase().includes(q) ||
      (c.vehicle_no ?? '').toLowerCase().includes(q) ||
      (c.boe_no ?? '').toLowerCase().includes(q) ||
      (c.permit_meta?.passNumber ?? '').toLowerCase().includes(q)
    );
  });

  // Batch handover always targets all sales billing sheets with pending cash due
  const pendingSpList = (query.data?.data?.salespersonSummary ?? []).filter(
    (s) => s.balance_due > 0
  );

  const openInvoiceDrawer = (c: CollectionItem) => {
    setDetailItem(c);
    setReminderNotice(null);
    setQuickPayNotice(null);
    const s = c.payment_split ?? {};
    const hasSplit = Number(s.cash ?? 0) + Number(s.upi ?? 0) + Number(s.bank ?? 0) > 0;
    const cash = hasSplit ? Number(s.cash ?? 0) : Number(c.amount_collected_by_salesperson ?? 0);
    const upi = hasSplit ? Number(s.upi ?? 0) : Number(c.customer_amount_paid_direct ?? 0);
    const bank = hasSplit ? Number(s.bank ?? 0) : 0;
    setQuickPayForm({
      total_order_amount: Number(c.total_order_amount ?? 0),
      cash,
      upi,
      bank,
      upi_reference: c.upi_reference ?? '',
      payment_note: c.accounts_decision_notes ?? '',
    });
    setDetailForm({
      customer_due_date: c.customer_due_date ?? '',
      auto_remind_customer: Boolean(c.auto_remind_customer),
      customer_amount_paid_direct: Number(c.customer_amount_paid_direct ?? 0),
      notes: c.notes ?? '',
    });
  };

  const handleDetailSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailItem) return;
    updateAccountantMutation.mutate({
      id: detailItem.id,
      payload: {
        customer_due_date: detailForm.customer_due_date || null,
        auto_remind_customer: detailForm.auto_remind_customer,
        customer_amount_paid_direct: detailForm.customer_amount_paid_direct,
        notes: detailForm.notes,
      },
    });
  };

  const handleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpItem) return;
    followUpMutation.mutate({
      id: followUpItem.id,
      payload: {
        channel: fuForm.channel,
        due_at: fuForm.due_at ? new Date(fuForm.due_at).toISOString() : undefined,
        notes: fuForm.notes,
      },
    });
  };

  const handleHandoverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverItem) return;
    handoverMutation.mutate({
      id: handoverItem.id,
      payload: {
        amount: hoForm.amount,
        payment_method: hoForm.payment_method,
        reference_number: hoForm.reference_number || undefined,
        notes: hoForm.notes || undefined,
      },
    });
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Confirmed Invoices & Salesperson Collections
          </h1>
          <p className="text-sm text-stoneMuted">
            Click any invoice to view full Calci Proforma details, set customer payment due dates &amp;
            auto-reminders, follow up with salespeople, and record EOD handovers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingSpList.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setBatchSp(pendingSpList[0]?.salesperson_name ?? '');
                setOpenBatchModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-moss px-3 py-2 text-xs font-medium text-white hover:bg-moss/90"
            >
              <Layers className="h-3.5 w-3.5" />
              Daily EOD Handover
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={syncCalciMutation.isPending}
            onClick={() => {
              setSyncNotice(null);
              syncCalciMutation.mutate(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-walnut px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-walnut/90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncCalciMutation.isPending ? 'animate-spin' : ''}`} />
            {syncCalciMutation.isPending ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      </div>

      {syncStatus && (
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-stoneMuted">
          <span>
            Calcy Sync:{' '}
            <strong className="text-charcoal capitalize">{syncStatus.lastStatus}</strong>
          </span>
          {syncStatus.lastSyncedAt && (
            <span>Last cursor: {new Date(syncStatus.lastSyncedAt).toLocaleString('en-IN')}</span>
          )}
          {syncStatus.autoSyncEnabled && (
            <span className="rounded bg-moss/15 px-2 py-0.5 text-moss font-medium">
              Auto-sync every {syncStatus.syncIntervalMinutes}m
            </span>
          )}
          {syncStatus.migrationPending && (
            <span className="rounded bg-sandstone/20 px-2 py-0.5 text-sandstone font-medium">
              Run SQL migration 0010 to save split payment &amp; permit columns
            </span>
          )}
        </div>
      )}

      {/* Main Section Tabs matching Calcy */}
      <div className="inline-flex flex-wrap rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
        {(
          [
            { id: 'sales', label: `Confirmed Sales (${sectionCounts.sales})` },
            { id: 'enquiries', label: `Enquiries (${sectionCounts.enquiries})` },
            { id: 'purchase', label: `Purchases (${sectionCounts.purchase})` },
            { id: 'measurement', label: `Measurement Sheets (${sectionCounts.measurement})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSectionTab(tab.id);
              setSelectedSp(null);
            }}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              sectionTab === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {syncNotice && (
        <div className="rounded-lg border border-moss/30 bg-moss/10 px-4 py-2.5 text-xs text-moss">
          {syncNotice}
        </div>
      )}

      {summary.length > 0 && sectionTab !== 'measurement' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stoneMuted">
            <span>
              Creator cards sync live with Accounts price, Cash, UPI &amp; Bank updates. Click any card to view their invoices.
            </span>
            {selectedSp && (
              <button
                type="button"
                onClick={() => setSelectedSp(null)}
                className="inline-flex items-center gap-1 rounded-md border border-walnut/40 bg-walnut/10 px-2 py-0.5 font-medium text-walnut hover:bg-walnut/20"
              >
                Filtered: {selectedSp}
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {summary.map((sp) => {
              const isSelected = selectedSp?.toLowerCase() === sp.salesperson_name.toLowerCase();
              const overHanded = sp.total_handed_over > sp.total_collected + 0.01;
              return (
                <button
                  key={sp.salesperson_name}
                  type="button"
                  onClick={() =>
                    setSelectedSp((prev) =>
                      prev?.toLowerCase() === sp.salesperson_name.toLowerCase()
                        ? null
                        : sp.salesperson_name
                    )
                  }
                  className={`rounded-lg border p-4 text-left shadow-sm transition-colors ${
                    isSelected
                      ? 'border-walnut bg-walnut/10 ring-1 ring-walnut/40'
                      : 'border-[var(--color-border)] bg-surface hover:border-walnut/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <UserCheck className="h-4 w-4 shrink-0 text-walnut" />
                      <span className="truncate text-sm font-semibold text-charcoal">
                        {sp.salesperson_name}
                      </span>
                      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-stoneMuted tabular-nums">
                        {sp.orders_count} {sp.orders_count === 1 ? 'bill' : 'bills'}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {sp.accounts_updated_count > 0 && (
                        <span
                          title="Updated by Accounts & synced with Calcy"
                          className="rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-medium text-moss"
                        >
                          {sp.accounts_updated_count} synced
                        </span>
                      )}
                      {sp.salesperson_phone && (
                        <a
                          href={`https://wa.me/${sp.salesperson_phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded bg-moss/10 px-2 py-0.5 text-[10px] font-medium text-moss"
                        >
                          <MessageCircle className="h-3 w-3" />
                          WA
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Synced Invoice Totals (Price + Cash + UPI + Bank) */}
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs tabular-nums">
                    <div>
                      <div className="text-[10px] text-stoneMuted">Billed</div>
                      <div className="font-medium text-charcoal">{formatINR(sp.total_billed)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-stoneMuted">Total Paid</div>
                      <div className="font-semibold text-moss">{formatINR(sp.total_received)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-stoneMuted">Cust. Due</div>
                      <div className="font-medium text-sandstone">
                        {formatINR(sp.total_customer_due)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-1.5 text-[10px] text-stoneMuted tabular-nums">
                    Cash {formatINR(sp.total_collected)}
                    {sp.total_direct_upi_bank > 0 && (
                      <>
                        {' • '}
                        <span className="text-moss">
                          UPI/Bank {formatINR(sp.total_direct_upi_bank)}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Cash Accountability Footer (only Cash is owed by SP) */}
                  {sectionTab !== 'purchase' && (
                    <div className="mt-2.5 flex items-center justify-between border-t border-[var(--color-border)] pt-2 text-[11px] tabular-nums">
                      <div>
                        <span className="text-stoneMuted">Handed Over: </span>
                        <span className="font-medium text-moss">
                          {formatINR(sp.total_handed_over)}
                        </span>
                        {overHanded && (
                          <span className="ml-1 text-[10px] text-sandstone">
                            (over {formatINR(sp.total_handed_over - sp.total_collected)})
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-stoneMuted">Due (Cash): </span>
                        <span
                          className={`font-semibold ${
                            sp.balance_due > 0 ? 'text-crimson' : 'text-moss'
                          }`}
                        >
                          {formatINR(sp.balance_due)}
                        </span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 sm:max-w-sm">
          <Search className="h-4 w-4 text-stoneMuted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search salesperson, customer, invoice, or GSTIN..."
            className="w-full bg-transparent text-xs text-charcoal placeholder:text-stoneMuted focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
            {(
              [
                { id: 'all', label: 'All Status' },
                { id: 'confirmed', label: 'Confirmed' },
                { id: 'unconfirmed', label: 'Unconfirmed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setConfirmFilter(tab.id)}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  confirmFilter === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
          {(
            [
              { id: 'all', label: 'All Invoices' },
              { id: 'with_gst', label: 'With GST No.' },
              { id: 'without_gst', label: 'Without GST' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGstFilter(tab.id)}
              className={`rounded-md px-3 py-1 font-medium transition-colors ${
                gstFilter === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
              }`}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {query.isError ? (
        <div className="rounded-lg border border-sandstone bg-surface p-5 text-xs text-stoneMuted">
          <div className="font-semibold text-charcoal">
            {query.error instanceof Error ? query.error.message : 'Unable to load collections'}
          </div>
          <div className="mt-1">
            Ensure <code>supabase/migrations_0003_0004_combined.sql</code> is run in Supabase SQL
            Editor and the API server (<code>npm run dev:api</code>) is running.
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Salesperson</th>
                <th className="px-4 py-3 text-right">Order Value</th>
                <th className="px-4 py-3 text-right">Due from SP</th>
                <th className="px-4 py-3 text-right">Cust. Remaining</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {collections.map((c) => {
                const custRemaining = Math.max(
                  0,
                  Number(c.total_order_amount) -
                    Number(c.amount_collected_by_salesperson) -
                    Number(c.customer_amount_paid_direct ?? 0)
                );
                const isOverdue =
                  custRemaining > 0 && c.customer_due_date && c.customer_due_date < todayIso;

                return (
                  <tr
                    key={c.id}
                    onClick={() => openInvoiceDrawer(c)}
                    className="cursor-pointer hover:bg-ivory/50"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-walnut whitespace-nowrap">
                          {c.external_order_id}
                        </span>
                        {c.invoice_url && (
                          <a
                            href={c.invoice_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="Open live invoice in Calcy"
                            className="text-walnut hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <span
                          className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            (c.invoice_status ?? 'confirmed') === 'confirmed'
                              ? 'bg-moss/15 text-moss'
                              : 'bg-sandstone/20 text-sandstone'
                          }`}
                        >
                          {(c.invoice_status ?? 'confirmed') === 'confirmed'
                            ? 'Confirmed'
                            : 'Enquiry'}
                        </span>
                      </div>
                      <div
                        className="max-w-[240px] truncate text-[11px] text-stoneMuted"
                        title={formatOrderSummary(c.order_summary)}
                      >
                        {formatOrderSummary(c.order_summary)}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.payment_split &&
                          (Number(c.payment_split.cash) > 0 ||
                            Number(c.payment_split.upi) > 0 ||
                            Number(c.payment_split.bank) > 0) && (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-charcoal tabular-nums">
                              {[
                                Number(c.payment_split.cash) > 0 ? `Cash ₹${Number(c.payment_split.cash).toLocaleString('en-IN')}` : '',
                                Number(c.payment_split.upi) > 0 ? `UPI ₹${Number(c.payment_split.upi).toLocaleString('en-IN')}` : '',
                                Number(c.payment_split.bank) > 0 ? `Bank ₹${Number(c.payment_split.bank).toLocaleString('en-IN')}` : '',
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </span>
                          )}
                        {c.vehicle_no && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-stoneMuted">
                            <Truck className="h-2.5 w-2.5" />
                            {c.vehicle_no}
                          </span>
                        )}
                        {c.is_imported && (
                          <span className="rounded bg-walnut/20 px-1.5 py-0.5 text-[10px] font-medium text-walnut">
                            Imported
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-charcoal whitespace-nowrap">
                        {c.customer_name}
                      </div>
                      <div className="text-[11px] text-stoneMuted tabular-nums">
                        {c.customer_phone}
                      </div>
                      <div className="mt-1">
                        {c.customer_gstin?.trim() ? (
                          <span className="inline-flex rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss tabular-nums">
                            GST: {c.customer_gstin}
                          </span>
                        ) : (
                          <span className="inline-flex rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-stoneMuted">
                            Without GST
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-charcoal whitespace-nowrap">
                        {c.salesperson_name}
                      </div>
                      <div className="text-[11px] text-stoneMuted whitespace-nowrap tabular-nums">
                        Cash: {formatINR(c.amount_collected_by_salesperson)}
                        {Number(c.customer_amount_paid_direct ?? 0) > 0 && (
                          <span className="text-moss">
                            {' • '}UPI/Bank: {formatINR(Number(c.customer_amount_paid_direct))}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-charcoal whitespace-nowrap tabular-nums">
                      {formatINR(c.total_order_amount)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums ${
                        Number(c.balance_due_from_salesperson) > 0 ? 'text-crimson' : 'text-moss'
                      }`}
                    >
                      {Number(c.balance_due_from_salesperson) > 0
                        ? formatINR(c.balance_due_from_salesperson)
                        : 'Settled (₹0)'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums ${
                        custRemaining > 0 ? 'text-walnut' : 'text-moss'
                      }`}
                    >
                      {custRemaining > 0 ? formatINR(custRemaining) : 'Paid'}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {c.customer_due_date ? (
                        <span className={isOverdue ? 'font-semibold text-crimson' : 'text-charcoal'}>
                          {c.customer_due_date} {isOverdue ? '(Overdue)' : ''}
                        </span>
                      ) : (
                        <span className="text-stoneMuted">Not set</span>
                      )}
                    </td>
                    <td
                      className="px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/accounts/invoices/${c.id}`)}
                          title="Open full invoice page to update price, Cash/UPI/Bank & sync"
                          className="inline-flex items-center gap-1 rounded border border-walnut/40 bg-walnut/10 px-2 py-1 text-[11px] font-medium text-walnut hover:bg-walnut/20"
                        >
                          <Edit3 className="h-3 w-3" />
                          Price / Pay
                        </button>
                        <button
                          onClick={() => openInvoiceDrawer(c)}
                          title="Inspect Full Invoice"
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] bg-surface px-2 py-1 text-[11px] font-medium hover:bg-ivory"
                        >
                          <Eye className="h-3 w-3 text-walnut" />
                          Open
                        </button>
                        <button
                          onClick={() => setFollowUpItem(c)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] bg-surface px-2 py-1 text-[11px] font-medium hover:bg-ivory"
                        >
                          <PhoneCall className="h-3 w-3 text-walnut" />
                          ({c.follow_ups.length})
                        </button>
                        {Number(c.balance_due_from_salesperson) > 0 && (
                          <button
                            onClick={() => {
                              setHoForm({
                                amount: Number(c.balance_due_from_salesperson),
                                payment_method: 'cash',
                                reference_number: '',
                                notes: '',
                              });
                              setHandoverItem(c);
                            }}
                            className="inline-flex items-center gap-1 rounded bg-moss px-2 py-1 text-[11px] font-medium text-white hover:bg-moss/90"
                          >
                            <HandCoins className="h-3 w-3" />
                            Collect
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Complete Invoice & Accountability Drawer */}
      {openBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Daily EOD Batch Cash Handover</h2>
              <button
                type="button"
                onClick={() => setOpenBatchModal(false)}
                className="text-stoneMuted hover:text-charcoal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-charcoal">Salesperson</label>
                <select
                  value={batchSp}
                  onChange={(e) => setBatchSp(e.target.value)}
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                >
                  {pendingSpList.map((sp) => (
                    <option key={sp.salesperson_name} value={sp.salesperson_name}>
                      {sp.salesperson_name} — Cash Due {formatINR(sp.balance_due)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded border border-[var(--color-border)] bg-ivory/50 p-3 tabular-nums">
                <div className="text-stoneMuted">Pending cash invoices for {batchSp}:</div>
                <div className="mt-1 text-base font-semibold text-crimson">
                  {formatINR(
                    pendingSpList.find((s) => s.salesperson_name === batchSp)?.balance_due ?? 0
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Method</label>
                  <select
                    value={batchMethod}
                    onChange={(e) =>
                      setBatchMethod(e.target.value as 'cash' | 'bank_transfer' | 'upi' | 'cheque')
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Ref # (optional)</label>
                  <input
                    value={batchRef}
                    onChange={(e) => setBatchRef(e.target.value)}
                    placeholder="Receipt / UTR"
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={!batchSp || batchHandoverMutation.isPending}
                onClick={() =>
                  batchHandoverMutation.mutate({
                    salesperson_name: batchSp,
                    payment_method: batchMethod,
                    reference_number: batchRef || undefined,
                  })
                }
                className="w-full rounded-lg bg-moss px-4 py-2 font-medium text-white hover:bg-moss/90 disabled:opacity-60"
              >
                {batchHandoverMutation.isPending
                  ? 'Settling...'
                  : 'Settle All Pending Cash Invoices'}
              </button>
            </div>
          </div>
        </div>
      )}

      {detailItem && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-lg overflow-y-auto border-l border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-walnut">
                  {(detailItem.invoice_status ?? 'confirmed') === 'confirmed'
                    ? 'Confirmed Invoice'
                    : 'Unconfirmed / Draft Invoice'}
                </div>
                <h2 className="text-lg font-semibold text-charcoal">
                  {detailItem.external_order_id}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/accounts/invoices/${detailItem.id}`)}
                  className="inline-flex items-center gap-1 rounded border border-walnut/40 bg-walnut/10 px-2.5 py-1 text-[11px] font-medium text-walnut hover:bg-walnut/20"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Price / Pay
                </button>
                <button
                  type="button"
                  onClick={() => setProformaItem(detailItem)}
                  className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[11px] font-medium text-white hover:bg-walnut/90"
                >
                  <FileText className="h-3.5 w-3.5" />
                  View Proforma
                </button>
                <button onClick={() => setDetailItem(null)} className="text-stoneMuted hover:text-charcoal">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-md border border-[var(--color-border)] bg-ivory/50 p-3">
                <div>
                  <div className="text-stoneMuted">Customer</div>
                  <div className="font-semibold text-charcoal">{detailItem.customer_name}</div>
                  <div className="text-stoneMuted">{detailItem.customer_phone}</div>
                  <div className="mt-1">
                    {detailItem.customer_gstin?.trim() ? (
                      <span className="inline-flex rounded bg-moss/15 px-1.5 py-0.5 text-[10px] font-semibold text-moss tabular-nums">
                        GSTIN: {detailItem.customer_gstin}
                      </span>
                    ) : (
                      <span className="inline-flex rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-stoneMuted">
                        Without GST Number
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-stoneMuted">Salesperson</div>
                  <div className="font-semibold text-charcoal">{detailItem.salesperson_name}</div>
                  <div className="text-stoneMuted">{detailItem.salesperson_phone ?? '—'}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-md border border-[var(--color-border)] p-3 tabular-nums">
                <div>
                  <div className="text-stoneMuted">Total Invoice Value</div>
                  <div className="text-sm font-semibold text-charcoal">
                    {formatINR(detailItem.total_order_amount)}
                  </div>
                </div>
                <div>
                  <div className="text-stoneMuted">Collected by Salesperson</div>
                  <div className="text-sm font-semibold text-walnut">
                    {formatINR(detailItem.amount_collected_by_salesperson)}
                  </div>
                </div>
                <div>
                  <div className="text-stoneMuted">Handed Over to Accountant</div>
                  <div className="text-sm font-semibold text-moss">
                    {formatINR(detailItem.amount_handed_over)}
                  </div>
                </div>
                <div>
                  <div className="text-stoneMuted">Due from Salesperson</div>
                  <div className="text-sm font-semibold text-crimson">
                    {formatINR(detailItem.balance_due_from_salesperson)}
                  </div>
                </div>
              </div>

              {/* Complete Invoice Measurement Details from Calci */}
              <div className="rounded-md border border-[var(--color-border)]">
                <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-ivory/40 px-3 py-2">
                  <span className="font-semibold text-charcoal">
                    Invoice Measurement Details ({detailItem.invoice_items_json?.length ?? 0} items)
                  </span>
                  {detailItem.notes && (
                    <span className="max-w-[200px] truncate text-[10px] text-stoneMuted" title={detailItem.notes}>
                      {detailItem.notes}
                    </span>
                  )}
                </div>
                {Array.isArray(detailItem.invoice_items_json) &&
                detailItem.invoice_items_json.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[var(--color-border)] text-[10px] uppercase tracking-wider text-stoneMuted">
                          <th className="px-3 py-2">Item &amp; Measurements</th>
                          <th className="px-2 py-2 text-right">Qty</th>
                          <th className="px-2 py-2 text-right">Rate</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {detailItem.invoice_items_json.map((it, idx) => {
                          const qtyNum = Number(it.qty ?? 0);
                          const qtyDisplay = Number.isInteger(qtyNum)
                            ? String(qtyNum)
                            : qtyNum.toFixed(2);
                          return (
                            <tr key={idx}>
                              <td className="px-3 py-2">
                                <div className="font-medium text-charcoal">
                                  {it.name || it.sku || 'Timber Item'}
                                </div>
                                {(it.cut_to_size || it.grade) && (
                                  <div className="text-[10px] text-stoneMuted">
                                    {[it.cut_to_size, it.grade].filter(Boolean).join(' • ')}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums text-charcoal">
                                {qtyDisplay} {it.unit ?? ''}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums text-stoneMuted">
                                {it.rate ? formatINR(Number(it.rate) / 100) : '—'}
                              </td>
                              <td className="px-3 py-2 text-right font-medium tabular-nums text-charcoal">
                                {it.amount ? formatINR(Number(it.amount) / 100) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-3 text-xs text-stoneMuted">
                    {formatOrderSummary(detailItem.order_summary) || 'No itemized measurements synced.'}
                  </div>
                )}
              </div>

              {/* Alterations & Customer Required Date */}
              {(detailItem.customer_required_date || detailItem.alterations) && (
                <div className="rounded-md border border-sandstone/40 bg-sandstone/10 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-charcoal">
                      Order Alterations &amp; Required Date
                    </span>
                    {detailItem.customer_required_date && (
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium text-charcoal tabular-nums">
                        Needed by: {detailItem.customer_required_date}
                      </span>
                    )}
                  </div>
                  {detailItem.alterations && (
                    <p className="mt-1.5 text-xs text-charcoal/90">{detailItem.alterations}</p>
                  )}
                </div>
              )}

              {/* Add / Update Payment & Price (Synced live to Calcy + Creator Card) */}
              {(() => {
                const qpTotal = Math.max(0, Number(quickPayForm.total_order_amount) || 0);
                const qpPaid =
                  Math.max(0, Number(quickPayForm.cash) || 0) +
                  Math.max(0, Number(quickPayForm.upi) || 0) +
                  Math.max(0, Number(quickPayForm.bank) || 0);
                const qpDue = Math.max(0, qpTotal - qpPaid);
                return (
                  <div className="space-y-3 rounded-md border border-[var(--color-border)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-charcoal">
                        Add / Update Payment (Cash / UPI / Bank)
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                          qpDue <= 0 && qpTotal > 0
                            ? 'bg-moss/15 text-moss'
                            : qpPaid > 0
                              ? 'bg-walnut/20 text-walnut'
                              : 'bg-white/10 text-stoneMuted'
                        }`}
                      >
                        {qpDue <= 0 && qpTotal > 0
                          ? 'Full Paid'
                          : qpPaid > 0
                            ? `Balance Due ${formatINR(qpDue)}`
                            : 'Credit (Unpaid)'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setQuickPayForm((p) => ({
                            ...p,
                            cash: p.total_order_amount,
                            upi: 0,
                            bank: 0,
                          }))
                        }
                        className="rounded border border-[var(--color-border)] bg-ivory px-2 py-1 text-[11px] font-medium text-charcoal hover:border-walnut/60"
                      >
                        Full Cash
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setQuickPayForm((p) => ({
                            ...p,
                            cash: 0,
                            upi: p.total_order_amount,
                            bank: 0,
                          }))
                        }
                        className="rounded border border-[var(--color-border)] bg-ivory px-2 py-1 text-[11px] font-medium text-charcoal hover:border-walnut/60"
                      >
                        Full UPI
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setQuickPayForm((p) => ({
                            ...p,
                            cash: 0,
                            upi: 0,
                            bank: p.total_order_amount,
                          }))
                        }
                        className="rounded border border-[var(--color-border)] bg-ivory px-2 py-1 text-[11px] font-medium text-charcoal hover:border-walnut/60"
                      >
                        Full Bank
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setQuickPayForm((p) => ({ ...p, cash: 0, upi: 0, bank: 0 }))
                        }
                        className="rounded border border-[var(--color-border)] bg-ivory px-2 py-1 text-[11px] font-medium text-stoneMuted hover:text-charcoal"
                      >
                        Credit (₹0)
                      </button>
                    </div>

                    <div>
                      <label className="mb-1 block font-medium">Invoice Total / Price (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={quickPayForm.total_order_amount}
                        onChange={(e) =>
                          setQuickPayForm((p) => ({
                            ...p,
                            total_order_amount: Number(e.target.value),
                          }))
                        }
                        className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 font-medium text-charcoal tabular-nums"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="mb-1 block font-medium">Cash Paid (₹)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={quickPayForm.cash}
                          onChange={(e) =>
                            setQuickPayForm((p) => ({ ...p, cash: Number(e.target.value) }))
                          }
                          className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">UPI Paid (₹)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={quickPayForm.upi}
                          onChange={(e) =>
                            setQuickPayForm((p) => ({ ...p, upi: Number(e.target.value) }))
                          }
                          className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Bank Paid (₹)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={quickPayForm.bank}
                          onChange={(e) =>
                            setQuickPayForm((p) => ({ ...p, bank: Number(e.target.value) }))
                          }
                          className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-medium">UTR / Ref # (optional)</label>
                        <input
                          type="text"
                          value={quickPayForm.upi_reference}
                          onChange={(e) =>
                            setQuickPayForm((p) => ({ ...p, upi_reference: e.target.value }))
                          }
                          placeholder="UTR / Cheque / Ref"
                          className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Payment Note</label>
                        <input
                          type="text"
                          value={quickPayForm.payment_note}
                          onChange={(e) =>
                            setQuickPayForm((p) => ({ ...p, payment_note: e.target.value }))
                          }
                          placeholder="Paid by / advance note..."
                          className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-2.5 text-xs tabular-nums">
                      <div className="space-x-3">
                        <span className="text-stoneMuted">
                          Total Paid:{' '}
                          <strong className="text-moss">{formatINR(qpPaid)}</strong>
                        </span>
                        <span className="text-stoneMuted">
                          Due:{' '}
                          <strong className={qpDue > 0 ? 'text-crimson' : 'text-moss'}>
                            {formatINR(qpDue)}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={saveQuickPaymentMutation.isPending}
                        onClick={() =>
                          saveQuickPaymentMutation.mutate({
                            id: detailItem.id,
                            payload: quickPayForm,
                          })
                        }
                        className="rounded bg-walnut px-3.5 py-1.5 text-xs font-medium text-white hover:bg-walnut/90 disabled:opacity-60"
                      >
                        {saveQuickPaymentMutation.isPending
                          ? 'Saving...'
                          : 'Save Payment & Sync'}
                      </button>
                    </div>

                    {quickPayNotice && (
                      <div
                        className={`rounded border px-3 py-2 text-xs ${
                          quickPayNotice.ok
                            ? 'border-moss/30 bg-moss/10 text-moss'
                            : 'border-crimson/30 bg-crimson/10 text-crimson'
                        }`}
                      >
                        {quickPayNotice.text}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Accountant Tally-style Due Date & Auto-Reminder Form */}
              <form
                onSubmit={handleDetailSave}
                className="space-y-3 rounded-md border border-[var(--color-border)] p-4"
              >
                <div className="font-semibold text-charcoal">
                  Accountant Record &amp; Customer Due-Date Follow-up
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium">Customer Due Date</label>
                    <input
                      type="date"
                      value={detailForm.customer_due_date}
                      onChange={(e) =>
                        setDetailForm({ ...detailForm, customer_due_date: e.target.value })
                      }
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Direct Customer Payment (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={detailForm.customer_amount_paid_direct}
                      onChange={(e) =>
                        setDetailForm({
                          ...detailForm,
                          customer_amount_paid_direct: Number(e.target.value),
                        })
                      }
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 font-medium text-charcoal">
                  <input
                    type="checkbox"
                    checked={detailForm.auto_remind_customer}
                    onChange={(e) =>
                      setDetailForm({ ...detailForm, auto_remind_customer: e.target.checked })
                    }
                  />
                  Enable automatic overdue payment reminder for customer (Tally-style)
                </label>

                <div>
                  <label className="mb-1 block font-medium">Accountant Notes</label>
                  <textarea
                    rows={2}
                    value={detailForm.notes}
                    onChange={(e) => setDetailForm({ ...detailForm, notes: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={reminderMutation.isPending}
                    onClick={() => {
                      setReminderNotice(null);
                      reminderMutation.mutate(detailItem.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-moss/40 bg-moss/10 px-3 py-1.5 font-medium text-moss hover:bg-moss/20 disabled:opacity-60"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    {reminderMutation.isPending
                      ? 'Sending via WhatsApp...'
                      : 'Send Customer Overdue Reminder'}
                  </button>

                  <button
                    type="submit"
                    disabled={updateAccountantMutation.isPending}
                    className="rounded bg-walnut px-3.5 py-1.5 font-medium text-white hover:bg-walnut/90"
                  >
                    {updateAccountantMutation.isPending ? 'Saving...' : 'Save into Records'}
                  </button>
                </div>
                {reminderNotice && (
                  <div
                    className={`rounded border px-3 py-2 text-xs ${
                      reminderNotice.ok
                        ? 'border-moss/30 bg-moss/10 text-moss'
                        : 'border-crimson/30 bg-crimson/10 text-crimson'
                    }`}
                  >
                    {reminderNotice.text}
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Follow-up Modal */}
      {followUpItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-charcoal">
                  Follow Up with {followUpItem.salesperson_name}
                </h2>
                <p className="text-xs text-stoneMuted">
                  Invoice {followUpItem.external_order_id} • Due:{' '}
                  <strong className="text-crimson">
                    {formatINR(followUpItem.balance_due_from_salesperson)}
                  </strong>
                </p>
              </div>
              <button onClick={() => setFollowUpItem(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>

            {followUpItem.follow_ups.length > 0 && (
              <div className="mb-4 max-h-36 space-y-1.5 overflow-y-auto rounded border border-[var(--color-border)] bg-ivory/40 p-2.5 text-xs">
                {followUpItem.follow_ups.map((f) => (
                  <div key={f.id} className="border-b border-[var(--color-border)] pb-1 last:border-0">
                    <span className="font-semibold uppercase text-walnut">{f.channel}</span> •{' '}
                    <span className="text-stoneMuted">
                      {new Date(f.created_at).toLocaleString()}
                    </span>
                    <div className="text-charcoal">{f.notes}</div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleFollowUpSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Channel</label>
                  <select
                    value={fuForm.channel}
                    onChange={(e) => setFuForm({ ...fuForm, channel: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="call">Phone Call</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="meeting">In-Person Meeting</option>
                    <option value="reminder">Reminder</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Next Reminder</label>
                  <input
                    type="datetime-local"
                    value={fuForm.due_at}
                    onChange={(e) => setFuForm({ ...fuForm, due_at: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Follow-up Notes</label>
                <textarea
                  required
                  rows={2}
                  value={fuForm.notes}
                  onChange={(e) => setFuForm({ ...fuForm, notes: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFollowUpItem(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={followUpMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Log Follow-up
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Handover Modal */}
      {handoverItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <CheckCircle2 className="h-4 w-4 text-moss" />
                Collect EOD Cash from {handoverItem.salesperson_name}
              </h2>
              <button onClick={() => setHandoverItem(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleHandoverSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Amount Received (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max={Number(handoverItem.balance_due_from_salesperson)}
                    required
                    value={hoForm.amount}
                    onChange={(e) => setHoForm({ ...hoForm, amount: Number(e.target.value) })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Mode</label>
                  <select
                    value={hoForm.payment_method}
                    onChange={(e) => setHoForm({ ...hoForm, payment_method: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">UTR / Receipt Ref</label>
                <input
                  value={hoForm.reference_number}
                  onChange={(e) => setHoForm({ ...hoForm, reference_number: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHandoverItem(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={handoverMutation.isPending}
                  className="rounded bg-moss px-3 py-1.5 font-medium text-white"
                >
                  Confirm Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {proformaItem && (
        <ProformaInvoicePreviewModal
          item={proformaItem}
          onClose={() => setProformaItem(null)}
        />
      )}
    </div>
  );
}
