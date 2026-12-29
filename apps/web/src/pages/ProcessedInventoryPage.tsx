import { useState } from 'react';
import { formatCFT, formatINR } from '@hindustan-erp/ui';
import { useQuery } from '@tanstack/react-query';
import { Boxes, LayoutGrid, Search, Table2 } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface FinishedTimber {
  id: string;
  product_code: string;
  length_ft: number;
  width_in: number;
  thickness_in: number;
  quantity_pieces: number;
  volume_cft: number;
  moisture_content_pct: number | null;
  unit_cost_per_cft: number;
  selling_price_per_cft: number;
  status: string;
  source_raw_log_ids: string[];
  wood_species: { code: string; name: string } | null;
  warehouses: { code: string; name: string } | null;
  production_orders: { work_order_number: string } | null;
}

export function ProcessedInventoryPage() {
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [view, setView] = useState<'table' | 'catalog'>('table');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['processed-timber', branchId, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      if (search.trim()) params.set('q', search.trim());
      return apiFetch<{ data: FinishedTimber[] }>(`/inventory/processed?${params.toString()}`);
    },
  });

  const items = query.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Processed & Finished Timber
          </h1>
          <p className="text-sm text-stoneMuted">
            Sawn planks, beams, and seasoned stock traced back to raw timber batches.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
          <button
            onClick={() => setView('table')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
              view === 'table' ? 'bg-walnut text-white' : 'text-stoneMuted'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Table
          </button>
          <button
            onClick={() => setView('catalog')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
              view === 'catalog' ? 'bg-walnut text-white' : 'text-stoneMuted'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Catalog
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 sm:max-w-sm">
        <Search className="h-4 w-4 text-stoneMuted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product code..."
          className="w-full bg-transparent text-xs text-charcoal placeholder:text-stoneMuted focus:outline-none"
        />
      </div>

      {view === 'table' ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Product ID</th>
                <th className="px-4 py-3">Species</th>
                <th className="px-4 py-3">Dimensions (L × W × T)</th>
                <th className="px-4 py-3 text-right">Pieces</th>
                <th className="px-4 py-3 text-right">Volume</th>
                <th className="px-4 py-3 text-right">Cost / CFT</th>
                <th className="px-4 py-3 text-right">Selling / CFT</th>
                <th className="px-4 py-3">Warehouse</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-walnut">{item.product_code}</td>
                  <td className="px-4 py-3 text-charcoal">{item.wood_species?.name ?? '—'}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {item.length_ft} ft × {item.width_in}" × {item.thickness_in}"
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{item.quantity_pieces}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatCFT(item.volume_cft)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatINR(item.unit_cost_per_cft)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-moss tabular-nums">
                    {formatINR(item.selling_price_per_cft)}
                  </td>
                  <td className="px-4 py-3 text-stoneMuted">{item.warehouses?.name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-walnut">{item.product_code}</span>
                <Boxes className="h-4 w-4 text-sandstone" />
              </div>
              <h2 className="mt-1 text-base font-semibold text-charcoal">
                {item.wood_species?.name ?? 'Timber'}
              </h2>
              <p className="mt-1 text-xs text-stoneMuted tabular-nums">
                {item.length_ft} ft × {item.width_in}" × {item.thickness_in}" ({item.quantity_pieces}{' '}
                pcs)
              </p>
              <div className="mt-4 flex items-end justify-between border-t border-[var(--color-border)] pt-3">
                <div>
                  <div className="text-[10px] uppercase text-stoneMuted">Stock</div>
                  <div className="text-sm font-semibold text-charcoal tabular-nums">
                    {formatCFT(item.volume_cft)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase text-stoneMuted">Selling Rate</div>
                  <div className="text-sm font-semibold text-moss tabular-nums">
                    {formatINR(item.selling_price_per_cft)}/CFT
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
