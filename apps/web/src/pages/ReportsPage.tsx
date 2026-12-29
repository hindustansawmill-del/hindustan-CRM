import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, Printer } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

const REPORT_TYPES = [
  { id: 'raw_stock', label: 'Raw Timber Stock & Valuation' },
  { id: 'processed_stock', label: 'Processed Timber Stock' },
  { id: 'species_analysis', label: 'Wood Species Analysis' },
  { id: 'production_recovery', label: 'Production & Recovery %' },
  { id: 'order_performance', label: 'Customer Order Performance' },
  { id: 'expense_analysis', label: 'Expense Analysis' },
  { id: 'supplier_performance', label: 'Supplier Performance' },
  { id: 'warehouse_utilization', label: 'Warehouse Utilization' },
] as const;

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]!);
  const escape = (val: unknown) => {
    const str = String(val ?? '');
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const branchId = useAppStore((s) => s.selectedBranchId);
  const [reportType, setReportType] = useState<string>('raw_stock');

  const query = useQuery({
    queryKey: ['report', reportType, branchId],
    queryFn: () =>
      apiFetch<{ data: Record<string, unknown>[] }>(
        `/reports/${reportType}${branchId ? `?branchId=${branchId}` : ''}`
      ),
  });

  const rows = query.data?.data ?? [];
  const columns = rows.length > 0 ? Object.keys(rows[0]!) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Reports & Business Intelligence
          </h1>
          <p className="text-sm text-stoneMuted">
            Live database reports with CSV export and print-ready layouts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => downloadCsv(`hindustan-saw-mill-${reportType}.csv`, rows)}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Report Selector */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 print:hidden">
        {REPORT_TYPES.map((r) => (
          <button
            key={r.id}
            onClick={() => setReportType(r.id)}
            className={`flex items-center gap-2 rounded-md border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
              reportType === r.id
                ? 'border-walnut bg-walnut text-white'
                : 'border-[var(--color-border)] bg-surface text-charcoal hover:bg-ivory'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{r.label}</span>
          </button>
        ))}
      </div>

      {/* Report Table */}
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        {query.isLoading ? (
          <div className="h-48 animate-pulse p-6" />
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-stoneMuted">
            No records found for this report and branch filter.
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                {columns.map((col) => (
                  <th key={col} className="px-4 py-3">
                    {col.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-ivory/40">
                  {columns.map((col) => (
                    <td key={col} className="px-4 py-2.5 text-charcoal tabular-nums">
                      {String(row[col] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
