import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Layers,
  Plus,
  Search,
  Trash2,
  TreePine,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

type InventoryCategory = 'raw_logs' | 'sawn_timber' | 'plywood' | 'ready_board' | 'other';
type InventoryUnit = 'CFT' | 'CBM' | 'PCS' | 'SQFT';

interface StockRequestRow {
  id: string;
  request_number: string;
  requested_volume_cft: number;
  required_by_date: string | null;
  status: 'draft' | 'pending' | 'approved' | 'rejected' | 'converted';
  notes: string | null;
  created_at: string;
  wood_species: { name: string; code: string } | null;
  branches: { name: string; code: string } | null;
  profiles: { full_name: string | null; email: string | null } | null;
}

interface OverviewResponse {
  data: {
    summary: {
      rawLogsCount: number;
      rawAvailableCft: number;
      processedCount: number;
      processedAvailableCft: number;
      pendingRequestsCount: number;
    };
    requests: StockRequestRow[];
    species: Array<{ id: string; name: string; code: string }>;
    branches: Array<{ id: string; name: string; code: string }>;
  };
}

interface YardInventoryItem {
  id: string;
  branch_id: string | null;
  item_name: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  current_qty: number;
  reorder_level: number;
  low_stock: boolean;
  notes: string | null;
  calcy_purchased_qty: number;
  calcy_sold_qty: number;
  calcy_pending_cut_qty: number;
  updated_at: string;
  branches: { name: string; code: string } | null;
  profiles: { full_name: string | null; email: string | null } | null;
}

interface CalcyFlowRow {
  key: string;
  item_name: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  purchasedQty: number;
  soldQty: number;
  dispatchedQty: number;
  pendingCutQty: number;
  enquiryQty: number;
  sheetCount: number;
}

interface CalcySheetLite {
  id: string;
  external_order_id: string;
  customer_name: string;
  confirmed_at: string;
  order_summary: string | null;
  log_type: string;
  is_imported: boolean;
  boe_no: string | null;
  container_no?: string | null;
  vehicle_no: string | null;
  permit_meta?: { passNumber?: string; depot?: string } | null;
  invoice_url: string | null;
  total_cft: number;
  total_pcs: number;
  items_label: string;
}

interface MovementRow {
  id: string;
  movement_type: 'opening' | 'in' | 'out' | 'adjustment';
  qty_change: number;
  previous_qty: number;
  new_qty: number;
  reference_no: string | null;
  reason: string | null;
  created_at: string;
  yard_inventory_items: { item_name: string; category: string; unit: string } | null;
  profiles: { full_name: string | null; email: string | null } | null;
}

interface InventoryResponse {
  data: {
    summary: {
      totalItems: number;
      totalCftInStock: number;
      totalPcsInStock: number;
      lowStockCount: number;
      calcySalesCft: number;
      calcyPurchaseCft: number;
      purchasesCount: number;
      measurementSheetsCount: number;
    };
    items: YardInventoryItem[];
    calcyFlow: CalcyFlowRow[];
    recentPurchases: CalcySheetLite[];
    measurementSheets: CalcySheetLite[];
    movements: MovementRow[];
  };
}

const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  raw_logs: 'Raw Logs',
  sawn_timber: 'Sawn Timber',
  plywood: 'Plywood',
  ready_board: 'Ready Boards',
  other: 'Other',
};

function fmtQty(val: number, unit: string): string {
  const n = Number(val || 0);
  if (unit === 'PCS') return `${Math.round(n).toLocaleString('en-IN')} pcs`;
  return `${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`;
}

export function GoodsAndStockRequestsPage() {
  const queryClient = useQueryClient();
  const { roles } = useAuth();
  const selectedBranchId = useAppStore((s) => s.selectedBranchId);
  const canApprove = roles.includes('owner') || roles.includes('super_admin');

  const [activeTab, setActiveTab] = useState<
    'yard' | 'flow' | 'purchases' | 'measurements' | 'requests' | 'history'
  >('yard');
  const [catFilter, setCatFilter] = useState<'all' | InventoryCategory>('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Stock Request modal state
  const [openReqModal, setOpenReqModal] = useState(false);
  const [reqForm, setReqForm] = useState({
    branch_id: '',
    species_id: '',
    requested_volume_cft: '',
    required_by_date: '',
    notes: '',
  });

  // Add / Edit Inventory Item modal state
  const [itemModal, setItemModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    item_name: string;
    category: InventoryCategory;
    unit: InventoryUnit;
    branch_id: string;
    current_qty: string;
    reorder_level: string;
    notes: string;
  } | null>(null);

  // Stock In / Out / Adjust modal state
  const [adjustModal, setAdjustModal] = useState<{
    item: YardInventoryItem;
    movement_type: 'in' | 'out' | 'adjustment';
    quantity: string;
    reference_no: string;
    reason: string;
  } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['goods-overview', selectedBranchId],
    queryFn: () =>
      apiFetch<OverviewResponse>(`/stock-requests/overview?branchId=${selectedBranchId}`),
  });

  const inventoryQuery = useQuery({
    queryKey: ['yard-inventory', selectedBranchId],
    queryFn: () =>
      apiFetch<InventoryResponse>(`/stock-requests/inventory?branchId=${selectedBranchId}`),
    staleTime: 0,
  });

  const invData = inventoryQuery.data?.data;
  const ovData = overviewQuery.data?.data;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['yard-inventory'] });
    queryClient.invalidateQueries({ queryKey: ['goods-overview'] });
  };

  const createReqMutation = useMutation({
    mutationFn: () =>
      apiFetch('/stock-requests', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: reqForm.branch_id,
          species_id: reqForm.species_id,
          requested_volume_cft: Number(reqForm.requested_volume_cft),
          required_by_date: reqForm.required_by_date || undefined,
          notes: reqForm.notes.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      setOpenReqModal(false);
      setReqForm({ branch_id: '', species_id: '', requested_volume_cft: '', required_by_date: '', notes: '' });
      setNotice({ ok: true, text: 'Stock order request submitted to Owner.' });
    },
    onError: (err) => {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Failed to create request' });
    },
  });

  const decisionMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiFetch(`/stock-requests/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      invalidateAll();
      setNotice({ ok: true, text: 'Stock request status updated.' });
    },
  });

  const importCalcyMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ data: { importedCount: number; totalCalcySpecies: number } }>(
        '/stock-requests/inventory/import-from-calcy',
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      invalidateAll();
      setNotice({
        ok: true,
        text:
          res.data.importedCount > 0
            ? `Imported ${res.data.importedCount} species from Calcy! Click "+ In" or "Edit" to set opening yard stock.`
            : 'All Calcy species are already in your Yard Stock list.',
      });
    },
    onError: (err) => {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Import failed' });
    },
  });

  const saveItemMutation = useMutation({
    mutationFn: () => {
      if (!itemModal) throw new Error('Missing item data');
      if (itemModal.mode === 'create') {
        return apiFetch('/stock-requests/inventory', {
          method: 'POST',
          body: JSON.stringify({
            item_name: itemModal.item_name.trim(),
            category: itemModal.category,
            unit: itemModal.unit,
            branch_id: itemModal.branch_id || null,
            current_qty: Number(itemModal.current_qty) || 0,
            reorder_level: Number(itemModal.reorder_level) || 0,
            notes: itemModal.notes.trim() || null,
          }),
        });
      }
      return apiFetch(`/stock-requests/inventory/${itemModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          item_name: itemModal.item_name.trim(),
          category: itemModal.category,
          unit: itemModal.unit,
          branch_id: itemModal.branch_id || null,
          reorder_level: Number(itemModal.reorder_level) || 0,
          notes: itemModal.notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setItemModal(null);
      setNotice({ ok: true, text: 'Yard inventory item saved permanently.' });
    },
    onError: (err) => {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Failed to save item' });
    },
  });

  const adjustMutation = useMutation({
    mutationFn: () => {
      if (!adjustModal) throw new Error('Missing adjustment data');
      return apiFetch(`/stock-requests/inventory/${adjustModal.item.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          movement_type: adjustModal.movement_type,
          quantity: Number(adjustModal.quantity) || 0,
          reference_no: adjustModal.reference_no.trim() || null,
          reason: adjustModal.reason.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setAdjustModal(null);
      setNotice({ ok: true, text: 'Stock updated and logged in movement history.' });
    },
    onError: (err) => {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Stock adjustment failed' });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/stock-requests/inventory/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateAll();
      setNotice({ ok: true, text: 'Inventory item deleted.' });
    },
    onError: (err) => {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Delete failed' });
    },
  });

  const q = search.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    const list = invData?.items ?? [];
    return list.filter((it) => {
      if (catFilter !== 'all' && it.category !== catFilter) return false;
      if (!q) return true;
      return (
        it.item_name.toLowerCase().includes(q) ||
        CATEGORY_LABELS[it.category].toLowerCase().includes(q) ||
        (it.branches?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [invData?.items, catFilter, q]);

  const filteredFlow = useMemo(() => {
    const list = invData?.calcyFlow ?? [];
    return list.filter((f) => {
      if (catFilter !== 'all' && f.category !== catFilter) return false;
      if (!q) return true;
      return f.item_name.toLowerCase().includes(q);
    });
  }, [invData?.calcyFlow, catFilter, q]);

  const filteredPurchases = useMemo(() => {
    const list = invData?.recentPurchases ?? [];
    if (!q) return list;
    return list.filter(
      (p) =>
        p.external_order_id.toLowerCase().includes(q) ||
        p.customer_name.toLowerCase().includes(q) ||
        p.items_label.toLowerCase().includes(q) ||
        (p.boe_no ?? '').toLowerCase().includes(q) ||
        (p.vehicle_no ?? '').toLowerCase().includes(q)
    );
  }, [invData?.recentPurchases, q]);

  const filteredMeasurements = useMemo(() => {
    const list = invData?.measurementSheets ?? [];
    if (!q) return list;
    return list.filter(
      (m) =>
        m.external_order_id.toLowerCase().includes(q) ||
        m.customer_name.toLowerCase().includes(q) ||
        m.items_label.toLowerCase().includes(q) ||
        (m.permit_meta?.passNumber ?? '').toLowerCase().includes(q)
    );
  }, [invData?.measurementSheets, q]);

  const summary = invData?.summary;
  const requests = ovData?.requests ?? [];
  const pendingCount = ovData?.summary?.pendingRequestsCount ?? 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-charcoal">Yard Inventory &amp; Stock Requests</h1>
          <p className="text-xs text-stoneMuted">
            Track real yard stock, live Calcy timber flow (purchases vs sales), measurement sheets, and stock requests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={importCalcyMutation.isPending}
            onClick={() => importCalcyMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:border-walnut/50 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5 text-walnut" />
            {importCalcyMutation.isPending ? 'Importing...' : 'Sync Species from Calcy'}
          </button>
          <button
            type="button"
            onClick={() =>
              setItemModal({
                mode: 'create',
                item_name: '',
                category: 'sawn_timber',
                unit: 'CFT',
                branch_id: selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : '',
                current_qty: '0',
                reorder_level: '0',
                notes: '',
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-walnut px-3.5 py-2 text-xs font-semibold text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Stock Item
          </button>
          <button
            type="button"
            onClick={() => {
              setReqForm({
                branch_id:
                  selectedBranchId && selectedBranchId !== 'all'
                    ? selectedBranchId
                    : ovData?.branches?.[0]?.id ?? '',
                species_id: ovData?.species?.[0]?.id ?? '',
                requested_volume_cft: '',
                required_by_date: '',
                notes: '',
              });
              setOpenReqModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-walnut/50 bg-walnut/10 px-3 py-2 text-xs font-semibold text-walnut hover:bg-walnut/20"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Request Stock Order
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
            notice.ok
              ? 'border-moss/30 bg-moss/10 text-moss'
              : 'border-crimson/30 bg-crimson/10 text-crimson'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-3 opacity-80 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Yard Stock (CFT)</span>
            <TreePine className="h-4 w-4 text-walnut" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-charcoal tabular-nums">
            {(summary?.totalCftInStock ?? 0).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{' '}
            CFT
          </div>
          <div className="mt-0.5 text-[11px] text-stoneMuted">
            {summary?.totalItems ?? 0} tracked items
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Boards / Sheets</span>
            <Layers className="h-4 w-4 text-walnut" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-charcoal tabular-nums">
            {(summary?.totalPcsInStock ?? 0).toLocaleString('en-IN')} pcs
          </div>
          <div className="mt-0.5 text-[11px] text-stoneMuted">Plywood &amp; Ready Boards</div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Low Stock Alerts</span>
            <AlertTriangle
              className={`h-4 w-4 ${(summary?.lowStockCount ?? 0) > 0 ? 'text-crimson' : 'text-moss'}`}
            />
          </div>
          <div
            className={`mt-1.5 text-xl font-bold tabular-nums ${
              (summary?.lowStockCount ?? 0) > 0 ? 'text-crimson' : 'text-moss'
            }`}
          >
            {summary?.lowStockCount ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-stoneMuted">At or below reorder level</div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Calcy Flow (In / Out)</span>
            <Boxes className="h-4 w-4 text-moss" />
          </div>
          <div className="mt-1.5 text-sm font-bold text-charcoal tabular-nums">
            <span className="text-moss">
              +{(summary?.calcyPurchaseCft ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
            </span>
            {' / '}
            <span className="text-sandstone">
              -{(summary?.calcySalesCft ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
            </span>{' '}
            <span className="text-xs font-normal text-stoneMuted">CFT</span>
          </div>
          <div className="mt-0.5 text-[11px] text-stoneMuted">
            {summary?.purchasesCount ?? 0} purchases • {summary?.measurementSheetsCount ?? 0} measure sheets
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Stock Requests</span>
            <ClipboardList className="h-4 w-4 text-sandstone" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-charcoal tabular-nums">{pendingCount}</div>
          <div className="mt-0.5 text-[11px] text-stoneMuted">Awaiting Owner approval</div>
        </div>
      </div>

      {/* Tabs + Search / Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
          {(
            [
              { id: 'yard', label: `Yard Stock (${invData?.items.length ?? 0})` },
              { id: 'flow', label: `Calcy Timber Flow (${invData?.calcyFlow.length ?? 0})` },
              { id: 'purchases', label: `Incoming Purchases (${summary?.purchasesCount ?? 0})` },
              { id: 'measurements', label: `Measurement Sheets (${summary?.measurementSheetsCount ?? 0})` },
              { id: 'requests', label: `Stock Requests (${requests.length})` },
              { id: 'history', label: `Movement History (${invData?.movements.length ?? 0})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(activeTab === 'yard' || activeTab === 'flow') && (
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | InventoryCategory)}
              className="rounded-lg border border-[var(--color-border)] bg-surface px-2.5 py-1.5 text-xs text-charcoal"
            >
              <option value="all">All Categories</option>
              <option value="raw_logs">Raw Logs</option>
              <option value="sawn_timber">Sawn Timber</option>
              <option value="plywood">Plywood</option>
              <option value="ready_board">Ready Boards</option>
              <option value="other">Other</option>
            </select>
          )}
          <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-stoneMuted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search species, invoice, BOE..."
              className="w-48 bg-transparent text-xs text-charcoal placeholder:text-stoneMuted focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* TAB 1: YARD STOCK */}
      {activeTab === 'yard' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Item / Species</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Current Stock</th>
                <th className="px-4 py-3 text-right">Reorder Level</th>
                <th className="px-4 py-3 text-right">Calcy In (Buy)</th>
                <th className="px-4 py-3 text-right">Calcy Out (Sales)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {inventoryQuery.isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-stoneMuted">
                    Loading yard inventory...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-stoneMuted">
                    No yard stock items yet. Click <strong>Sync Species from Calcy</strong> to pull your real wood species list in one click, or click <strong>Add Stock Item</strong>.
                  </td>
                </tr>
              ) : (
                filteredItems.map((it) => (
                  <tr key={it.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-charcoal">{it.item_name}</div>
                      {it.notes && (
                        <div className="max-w-[240px] truncate text-[11px] text-stoneMuted">
                          {it.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-charcoal">
                        {CATEGORY_LABELS[it.category]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-charcoal tabular-nums">
                      {fmtQty(it.current_qty, it.unit)}
                    </td>
                    <td className="px-4 py-3 text-right text-stoneMuted tabular-nums">
                      {it.reorder_level > 0 ? fmtQty(it.reorder_level, it.unit) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-moss tabular-nums">
                      {it.calcy_purchased_qty > 0 ? fmtQty(it.calcy_purchased_qty, it.unit) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-sandstone tabular-nums">
                      {it.calcy_sold_qty > 0 ? fmtQty(it.calcy_sold_qty, it.unit) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {it.low_stock ? (
                        <span className="inline-flex items-center gap-1 rounded bg-crimson/15 px-2 py-0.5 text-[10px] font-semibold text-crimson">
                          <AlertTriangle className="h-3 w-3" />
                          Low Stock
                        </span>
                      ) : it.current_qty > 0 ? (
                        <span className="rounded bg-moss/15 px-2 py-0.5 text-[10px] font-semibold text-moss">
                          In Stock
                        </span>
                      ) : (
                        <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-stoneMuted">
                          Set Opening
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setAdjustModal({
                              item: it,
                              movement_type: 'in',
                              quantity: '',
                              reference_no: '',
                              reason: '',
                            })
                          }
                          title="Add stock in"
                          className="inline-flex items-center gap-1 rounded bg-moss/15 px-2 py-1 text-[11px] font-medium text-moss hover:bg-moss/25"
                        >
                          <ArrowUpCircle className="h-3 w-3" />
                          In
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAdjustModal({
                              item: it,
                              movement_type: 'out',
                              quantity: '',
                              reference_no: '',
                              reason: '',
                            })
                          }
                          title="Remove stock out"
                          className="inline-flex items-center gap-1 rounded bg-sandstone/15 px-2 py-1 text-[11px] font-medium text-sandstone hover:bg-sandstone/25"
                        >
                          <ArrowDownCircle className="h-3 w-3" />
                          Out
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setItemModal({
                              mode: 'edit',
                              id: it.id,
                              item_name: it.item_name,
                              category: it.category,
                              unit: it.unit,
                              branch_id: it.branch_id ?? '',
                              current_qty: String(it.current_qty),
                              reorder_level: String(it.reorder_level),
                              notes: it.notes ?? '',
                            })
                          }
                          title="Edit item"
                          className="rounded border border-[var(--color-border)] p-1 text-stoneMuted hover:text-charcoal"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Delete "${it.item_name}" and its movement log?`)) {
                              deleteItemMutation.mutate(it.id);
                            }
                          }}
                          title="Delete item"
                          className="rounded border border-[var(--color-border)] p-1 text-stoneMuted hover:text-crimson"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: LIVE CALCY TIMBER FLOW */}
      {activeTab === 'flow' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Species / Board</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Purchases (In)</th>
                <th className="px-4 py-3 text-right">Confirmed Sales (Out)</th>
                <th className="px-4 py-3 text-right">Pending Cutting</th>
                <th className="px-4 py-3 text-right">Enquiries</th>
                <th className="px-4 py-3 text-right">Entries</th>
                <th className="px-4 py-3 text-right">Track</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {filteredFlow.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-stoneMuted">
                    No Calcy timber entries matched.
                  </td>
                </tr>
              ) : (
                filteredFlow.map((f) => {
                  const tracked = (invData?.items ?? []).some(
                    (it) =>
                      it.item_name.trim().toLowerCase() === f.item_name.toLowerCase() &&
                      it.category === f.category &&
                      it.unit === f.unit
                  );
                  return (
                    <tr key={f.key} className="hover:bg-ivory/40">
                      <td className="px-4 py-3 font-semibold text-charcoal">{f.item_name}</td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-charcoal">
                          {CATEGORY_LABELS[f.category]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-moss tabular-nums">
                        {f.purchasedQty > 0 ? fmtQty(f.purchasedQty, f.unit) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-charcoal tabular-nums">
                        {f.soldQty > 0 ? fmtQty(f.soldQty, f.unit) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-sandstone tabular-nums">
                        {f.pendingCutQty > 0 ? fmtQty(f.pendingCutQty, f.unit) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-stoneMuted tabular-nums">
                        {f.enquiryQty > 0 ? fmtQty(f.enquiryQty, f.unit) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-stoneMuted tabular-nums">
                        {f.sheetCount}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {tracked ? (
                          <span className="rounded bg-moss/15 px-2 py-0.5 text-[10px] font-semibold text-moss">
                            Tracked
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setItemModal({
                                mode: 'create',
                                item_name: f.item_name,
                                category: f.category,
                                unit: f.unit,
                                branch_id: selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : '',
                                current_qty: '0',
                                reorder_level: '0',
                                notes: '',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-walnut/40 bg-walnut/10 px-2 py-1 text-[10px] font-semibold text-walnut hover:bg-walnut/20"
                          >
                            <Plus className="h-3 w-3" />
                            Track
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: INCOMING PURCHASES FROM CALCY */}
      {activeTab === 'purchases' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Purchase #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Timber / Items</th>
                <th className="px-4 py-3">BOE / Vehicle</th>
                <th className="px-4 py-3 text-right">Volume / Qty</th>
                <th className="px-4 py-3 text-right">Calcy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-stoneMuted">
                    No purchase sheets found from Calcy.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 font-semibold text-walnut whitespace-nowrap">
                      {p.external_order_id}
                      {p.is_imported && (
                        <span className="ml-1.5 rounded bg-walnut/20 px-1.5 py-0.5 text-[10px] text-walnut">
                          Imported
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted whitespace-nowrap tabular-nums">
                      {String(p.confirmed_at || '').slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 font-medium text-charcoal">{p.customer_name}</td>
                    <td className="px-4 py-3 text-stoneMuted">
                      {p.items_label || p.order_summary || '—'}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">
                      <div className="flex flex-wrap gap-1">
                        {p.boe_no && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">
                            BOE: {p.boe_no}
                          </span>
                        )}
                        {p.vehicle_no && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px]">
                            <Truck className="h-2.5 w-2.5" />
                            {p.vehicle_no}
                          </span>
                        )}
                        {!p.boe_no && !p.vehicle_no && '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-moss whitespace-nowrap tabular-nums">
                      {p.total_cft > 0 ? fmtQty(p.total_cft, 'CFT') : ''}
                      {p.total_cft > 0 && p.total_pcs > 0 ? ' • ' : ''}
                      {p.total_pcs > 0 ? fmtQty(p.total_pcs, 'PCS') : ''}
                      {p.total_cft <= 0 && p.total_pcs <= 0 ? '—' : ''}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.invoice_url ? (
                        <a
                          href={p.invoice_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] px-2 py-1 text-[11px] font-medium text-walnut hover:bg-ivory"
                        >
                          <ExternalLink className="h-3 w-3" />
                          View
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: MEASUREMENT-ONLY SHEETS */}
      {activeTab === 'measurements' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Sheet #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Party</th>
                <th className="px-4 py-3">Species / Summary</th>
                <th className="px-4 py-3">Permit / Vehicle</th>
                <th className="px-4 py-3 text-right">Volume / Qty</th>
                <th className="px-4 py-3 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {filteredMeasurements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-stoneMuted">
                    No measurement-only sheets synced from Calcy yet.
                  </td>
                </tr>
              ) : (
                filteredMeasurements.map((m) => (
                  <tr key={m.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 font-semibold text-walnut whitespace-nowrap">
                      <FileText className="mr-1 inline h-3.5 w-3.5" />
                      {m.external_order_id}
                      {m.is_imported && (
                        <span className="ml-1.5 rounded bg-walnut/20 px-1.5 py-0.5 text-[10px] text-walnut">
                          Imported
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted tabular-nums">
                      {String(m.confirmed_at || '').slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 font-medium text-charcoal">{m.customer_name}</td>
                    <td className="px-4 py-3 text-stoneMuted">
                      {m.items_label || m.order_summary || '—'}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">
                      <div className="flex flex-wrap gap-1">
                        {m.permit_meta?.passNumber && (
                          <span className="rounded bg-moss/15 px-1.5 py-0.5 text-[10px] text-moss">
                            Pass: {m.permit_meta.passNumber}
                          </span>
                        )}
                        {m.vehicle_no && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">
                            {m.vehicle_no}
                          </span>
                        )}
                        {!m.permit_meta?.passNumber && !m.vehicle_no && '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-charcoal tabular-nums">
                      {m.total_cft > 0 ? fmtQty(m.total_cft, 'CFT') : ''}
                      {m.total_pcs > 0 ? ` ${fmtQty(m.total_pcs, 'PCS')}` : ''}
                      {m.total_cft <= 0 && m.total_pcs <= 0 ? '—' : ''}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {m.invoice_url ? (
                        <a
                          href={m.invoice_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-border)] px-2 py-1 text-[11px] font-medium text-walnut hover:bg-ivory"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Sheet
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: STOCK ORDER REQUESTS */}
      {activeTab === 'requests' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Request #</th>
                <th className="px-4 py-3">Wood Species</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3 text-right">Volume (CFT)</th>
                <th className="px-4 py-3">Required By</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3">Status</th>
                {canApprove && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={canApprove ? 8 : 7} className="px-4 py-10 text-center text-stoneMuted">
                    No stock order requests yet. Click <strong>Request Stock Order</strong> to submit one.
                  </td>
                </tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 font-semibold text-walnut">{r.request_number}</td>
                    <td className="px-4 py-3 text-charcoal">{r.wood_species?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-stoneMuted">{r.branches?.code ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {Number(r.requested_volume_cft).toFixed(2)} CFT
                    </td>
                    <td className="px-4 py-3 text-stoneMuted tabular-nums">
                      {r.required_by_date ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">{r.notes ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          r.status === 'approved'
                            ? 'bg-moss/15 text-moss'
                            : r.status === 'rejected'
                              ? 'bg-crimson/15 text-crimson'
                              : 'bg-sandstone/20 text-sandstone'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    {canApprove && (
                      <td className="px-4 py-3 text-right">
                        {r.status === 'pending' ? (
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => decisionMutation.mutate({ id: r.id, decision: 'approved' })}
                              className="inline-flex items-center gap-1 rounded bg-moss/15 px-2 py-1 text-[10px] font-semibold text-moss hover:bg-moss/25"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => decisionMutation.mutate({ id: r.id, decision: 'rejected' })}
                              className="inline-flex items-center gap-1 rounded bg-crimson/15 px-2 py-1 text-[10px] font-semibold text-crimson hover:bg-crimson/25"
                            >
                              <XCircle className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 6: MOVEMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/60 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Change</th>
                <th className="px-4 py-3 text-right">Before → After</th>
                <th className="px-4 py-3">Ref / Reason</th>
                <th className="px-4 py-3">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {(invData?.movements ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-stoneMuted">
                    <History className="mx-auto mb-1 h-4 w-4 opacity-60" />
                    No stock movements logged yet.
                  </td>
                </tr>
              ) : (
                (invData?.movements ?? []).map((m) => (
                  <tr key={m.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 text-stoneMuted whitespace-nowrap tabular-nums">
                      {new Date(m.created_at).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-medium text-charcoal">
                      {m.yard_inventory_items?.item_name ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          m.movement_type === 'in' || m.movement_type === 'opening'
                            ? 'bg-moss/15 text-moss'
                            : m.movement_type === 'out'
                              ? 'bg-crimson/15 text-crimson'
                              : 'bg-walnut/20 text-walnut'
                        }`}
                      >
                        {m.movement_type}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        Number(m.qty_change) >= 0 ? 'text-moss' : 'text-crimson'
                      }`}
                    >
                      {Number(m.qty_change) >= 0 ? '+' : ''}
                      {fmtQty(m.qty_change, m.yard_inventory_items?.unit ?? 'CFT')}
                    </td>
                    <td className="px-4 py-3 text-right text-stoneMuted tabular-nums">
                      {Number(m.previous_qty).toFixed(2)} → {Number(m.new_qty).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">
                      {[m.reference_no, m.reason].filter(Boolean).join(' • ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-stoneMuted">
                      {m.profiles?.full_name || m.profiles?.email || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: Add / Edit Inventory Item */}
      {itemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">
                {itemModal.mode === 'create' ? 'Add Yard Inventory Item' : 'Edit Yard Inventory Item'}
              </h2>
              <button type="button" onClick={() => setItemModal(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-charcoal">Item / Species Name</label>
                <input
                  value={itemModal.item_name}
                  onChange={(e) => setItemModal({ ...itemModal, item_name: e.target.value })}
                  placeholder="e.g. Teak Wood, Silver Wood, Mahogany"
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Category</label>
                  <select
                    value={itemModal.category}
                    onChange={(e) =>
                      setItemModal({ ...itemModal, category: e.target.value as InventoryCategory })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="raw_logs">Raw Logs</option>
                    <option value="sawn_timber">Sawn Timber</option>
                    <option value="plywood">Plywood</option>
                    <option value="ready_board">Ready Boards</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Unit</label>
                  <select
                    value={itemModal.unit}
                    onChange={(e) =>
                      setItemModal({ ...itemModal, unit: e.target.value as InventoryUnit })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="CFT">CFT</option>
                    <option value="CBM">CBM</option>
                    <option value="PCS">PCS</option>
                    <option value="SQFT">SQFT</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {itemModal.mode === 'create' && (
                  <div>
                    <label className="mb-1 block font-medium text-charcoal">Opening Stock Qty</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={itemModal.current_qty}
                      onChange={(e) => setItemModal({ ...itemModal, current_qty: e.target.value })}
                      className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                    />
                  </div>
                )}
                <div className={itemModal.mode === 'edit' ? 'col-span-2' : ''}>
                  <label className="mb-1 block font-medium text-charcoal">Low-Stock Alert Level</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemModal.reorder_level}
                    onChange={(e) => setItemModal({ ...itemModal, reorder_level: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-charcoal">Notes (optional)</label>
                <input
                  value={itemModal.notes}
                  onChange={(e) => setItemModal({ ...itemModal, notes: e.target.value })}
                  placeholder="Yard rack / grade / remark..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModal(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 text-stoneMuted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!itemModal.item_name.trim() || saveItemMutation.isPending}
                  onClick={() => saveItemMutation.mutate()}
                  className="rounded bg-walnut px-4 py-1.5 font-semibold text-white hover:bg-walnut/90 disabled:opacity-60"
                >
                  {saveItemMutation.isPending ? 'Saving...' : 'Save Item'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Stock In / Out / Adjustment */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-charcoal">
                  Update Stock — {adjustModal.item.item_name}
                </h2>
                <div className="text-[11px] text-stoneMuted">
                  Current Stock: <strong className="text-charcoal">{fmtQty(adjustModal.item.current_qty, adjustModal.item.unit)}</strong>
                </div>
              </div>
              <button type="button" onClick={() => setAdjustModal(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'in', label: '+ Stock In' },
                    { id: 'out', label: '- Stock Out' },
                    { id: 'adjustment', label: 'Set Exact' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setAdjustModal({ ...adjustModal, movement_type: m.id })}
                    className={`rounded-lg border px-2.5 py-2 font-semibold ${
                      adjustModal.movement_type === m.id
                        ? m.id === 'out'
                          ? 'border-crimson bg-crimson/15 text-crimson'
                          : 'border-walnut bg-walnut/20 text-walnut'
                        : 'border-[var(--color-border)] bg-ivory text-stoneMuted'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div>
                <label className="mb-1 block font-medium text-charcoal">
                  {adjustModal.movement_type === 'adjustment'
                    ? `Exact Physical Count (${adjustModal.item.unit})`
                    : `Quantity (${adjustModal.item.unit})`}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adjustModal.quantity}
                  onChange={(e) => setAdjustModal({ ...adjustModal, quantity: e.target.value })}
                  placeholder="Enter qty"
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-charcoal">Reference # (optional)</label>
                <input
                  value={adjustModal.reference_no}
                  onChange={(e) => setAdjustModal({ ...adjustModal, reference_no: e.target.value })}
                  placeholder="REF-123456 / Lorry # / BOE #"
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-charcoal">Reason / Remark</label>
                <input
                  value={adjustModal.reason}
                  onChange={(e) => setAdjustModal({ ...adjustModal, reason: e.target.value })}
                  placeholder="e.g. Lorry unloaded, dispatched to customer, yard audit..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustModal(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 text-stoneMuted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={adjustModal.quantity === '' || adjustMutation.isPending}
                  onClick={() => adjustMutation.mutate()}
                  className="rounded bg-walnut px-4 py-1.5 font-semibold text-white hover:bg-walnut/90 disabled:opacity-60"
                >
                  {adjustMutation.isPending ? 'Saving...' : 'Save Movement'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Request Stock Order (GM -> Owner) */}
      {openReqModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Request Stock Order</h2>
              <button type="button" onClick={() => setOpenReqModal(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-charcoal">Branch</label>
                <select
                  value={reqForm.branch_id}
                  onChange={(e) => setReqForm({ ...reqForm, branch_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                >
                  {(ovData?.branches ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-charcoal">Wood Species</label>
                <select
                  value={reqForm.species_id}
                  onChange={(e) => setReqForm({ ...reqForm, species_id: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                >
                  {(ovData?.species ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Volume (CFT)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={reqForm.requested_volume_cft}
                    onChange={(e) =>
                      setReqForm({ ...reqForm, requested_volume_cft: e.target.value })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-charcoal">Required By</label>
                  <input
                    type="date"
                    value={reqForm.required_by_date}
                    onChange={(e) => setReqForm({ ...reqForm, required_by_date: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-charcoal">Notes</label>
                <textarea
                  rows={2}
                  value={reqForm.notes}
                  onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })}
                  placeholder="Urgency / order reference / quality grade..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenReqModal(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 text-stoneMuted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!reqForm.requested_volume_cft || createReqMutation.isPending}
                  onClick={() => createReqMutation.mutate()}
                  className="rounded bg-walnut px-4 py-1.5 font-semibold text-white hover:bg-walnut/90 disabled:opacity-60"
                >
                  {createReqMutation.isPending ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
