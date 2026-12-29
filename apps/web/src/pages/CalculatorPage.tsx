import { useState } from 'react';
import {
  calculateRoundLogVolume,
  calculateSawnTimberVolume,
  type LengthUnit,
  type RoundLogMethod,
  type TimberShape,
} from '@hindustan-erp/shared';
import { formatCFT, formatINR } from '@hindustan-erp/ui';
import { Copy, Plus, Printer, Trash2 } from 'lucide-react';

interface CalcRow {
  id: string;
  label: string;
  shape: TimberShape;
  length: number;
  lengthUnit: LengthUnit;
  girthOrWidth: number;
  thickness: number;
  crossUnit: LengthUnit;
  quantity: number;
  ratePerCft: number;
}

function createRow(index: number): CalcRow {
  return {
    id: crypto.randomUUID(),
    label: `Log #${index}`,
    shape: 'round_log',
    length: 12,
    lengthUnit: 'feet',
    girthOrWidth: 48,
    thickness: 4,
    crossUnit: 'inches',
    quantity: 1,
    ratePerCft: 3200,
  };
}

export function CalculatorPage() {
  const [roundMethod, setRoundMethod] = useState<RoundLogMethod>('hoppus_quarter_girth');
  const [rows, setRows] = useState<CalcRow[]>([createRow(1)]);

  const computedRows = rows.map((row) => {
    try {
      const result =
        row.shape === 'round_log'
          ? calculateRoundLogVolume({
              length: row.length,
              lengthUnit: row.lengthUnit,
              girth: row.girthOrWidth,
              crossSectionUnit: row.crossUnit,
              quantity: row.quantity,
              method: roundMethod,
              ratePerCft: row.ratePerCft,
            })
          : calculateSawnTimberVolume({
              length: row.length,
              lengthUnit: row.lengthUnit,
              width: row.girthOrWidth,
              widthUnit: row.crossUnit,
              thickness: row.shape === 'square' ? row.girthOrWidth : row.thickness,
              thicknessUnit: row.crossUnit,
              quantity: row.quantity,
              ratePerCft: row.ratePerCft,
            });
      return { row, result, error: null };
    } catch (err) {
      return {
        row,
        result: null,
        error: err instanceof Error ? err.message : 'Invalid measurement',
      };
    }
  });

  const totalCft = computedRows.reduce((acc, r) => acc + (r.result?.volumeCft ?? 0), 0);
  const totalCbm = computedRows.reduce((acc, r) => acc + (r.result?.volumeCbm ?? 0), 0);
  const totalValue = computedRows.reduce((acc, r) => acc + (r.result?.estimatedValue ?? 0), 0);

  const updateRow = (id: string, patch: Partial<CalcRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const duplicateRow = (row: CalcRow) => {
    setRows((prev) => [...prev, { ...row, id: crypto.randomUUID(), label: `${row.label} (Copy)` }]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Integrated Timber Calculator
          </h1>
          <p className="text-sm text-stoneMuted">
            Commercial Hoppus Quarter-Girth, geometric cylinder, and sawn timber calculations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Round-log measurement method"
            value={roundMethod}
            onChange={(e) => setRoundMethod(e.target.value as RoundLogMethod)}
            className="rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal focus:border-walnut focus:outline-none"
          >
            <option value="hoppus_quarter_girth">
              Round Log: Hoppus Quarter-Girth (Commercial)
            </option>
            <option value="geometric_cylinder">
              Round Log: Geometric Cylinder (True Volume)
            </option>
          </select>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Sheet
          </button>

          <button
            onClick={() => setRows((prev) => [...prev, createRow(prev.length + 1)])}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Row
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-stoneMuted">
            Total Volume (CFT)
          </div>
          <div className="mt-1 text-2xl font-semibold text-charcoal tabular-nums">
            {formatCFT(totalCft)}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-stoneMuted">
            Total Volume (CBM)
          </div>
          <div className="mt-1 text-2xl font-semibold text-charcoal tabular-nums">
            {totalCbm.toFixed(4)} m³
          </div>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-stoneMuted">
            Estimated Timber Value
          </div>
          <div className="mt-1 text-2xl font-semibold text-moss tabular-nums">
            {formatINR(totalValue)}
          </div>
        </div>
      </div>

      {/* Measurement Table */}
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-3 py-3">Label</th>
              <th className="px-3 py-3">Shape</th>
              <th className="px-3 py-3">Length</th>
              <th className="px-3 py-3">Girth / Width</th>
              <th className="px-3 py-3">Thickness</th>
              <th className="px-3 py-3">Qty</th>
              <th className="px-3 py-3">Rate (₹/CFT)</th>
              <th className="px-3 py-3 text-right">Volume (CFT)</th>
              <th className="px-3 py-3 text-right">Est. Value</th>
              <th className="px-3 py-3 text-right print:hidden">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {computedRows.map(({ row, result, error }) => (
              <tr key={row.id} className="hover:bg-ivory/40">
                <td className="px-3 py-2.5">
                  <input
                    value={row.label}
                    onChange={(e) => updateRow(row.id, { label: e.target.value })}
                    className="w-24 rounded border border-[var(--color-border)] bg-transparent px-2 py-1 text-charcoal"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <select
                    value={row.shape}
                    onChange={(e) => updateRow(row.id, { shape: e.target.value as TimberShape })}
                    className="rounded border border-[var(--color-border)] bg-surface px-2 py-1 text-charcoal"
                  >
                    <option value="round_log">Round Log</option>
                    <option value="square">Square</option>
                    <option value="rectangular">Rectangular</option>
                    <option value="plank">Plank</option>
                  </select>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={row.length}
                      onChange={(e) => updateRow(row.id, { length: Number(e.target.value) })}
                      className="w-16 rounded border border-[var(--color-border)] bg-transparent px-2 py-1 tabular-nums"
                    />
                    <select
                      value={row.lengthUnit}
                      onChange={(e) =>
                        updateRow(row.id, { lengthUnit: e.target.value as LengthUnit })
                      }
                      className="rounded border border-[var(--color-border)] bg-surface px-1.5 py-1"
                    >
                      <option value="feet">ft</option>
                      <option value="inches">in</option>
                      <option value="cm">cm</option>
                      <option value="meters">m</option>
                    </select>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={row.girthOrWidth}
                      onChange={(e) => updateRow(row.id, { girthOrWidth: Number(e.target.value) })}
                      className="w-16 rounded border border-[var(--color-border)] bg-transparent px-2 py-1 tabular-nums"
                    />
                    <select
                      value={row.crossUnit}
                      onChange={(e) =>
                        updateRow(row.id, { crossUnit: e.target.value as LengthUnit })
                      }
                      className="rounded border border-[var(--color-border)] bg-surface px-1.5 py-1"
                    >
                      <option value="inches">in</option>
                      <option value="feet">ft</option>
                      <option value="cm">cm</option>
                      <option value="meters">m</option>
                    </select>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  {row.shape === 'round_log' || row.shape === 'square' ? (
                    <span className="text-stoneMuted">—</span>
                  ) : (
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={row.thickness}
                      onChange={(e) => updateRow(row.id, { thickness: Number(e.target.value) })}
                      className="w-16 rounded border border-[var(--color-border)] bg-transparent px-2 py-1 tabular-nums"
                    />
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={row.quantity}
                    onChange={(e) => updateRow(row.id, { quantity: Number(e.target.value) })}
                    className="w-14 rounded border border-[var(--color-border)] bg-transparent px-2 py-1 tabular-nums"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={row.ratePerCft}
                    onChange={(e) => updateRow(row.id, { ratePerCft: Number(e.target.value) })}
                    className="w-20 rounded border border-[var(--color-border)] bg-transparent px-2 py-1 tabular-nums"
                  />
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-charcoal tabular-nums">
                  {error ? (
                    <span className="text-crimson">{error}</span>
                  ) : (
                    result?.volumeCft.toFixed(4)
                  )}
                </td>
                <td className="px-3 py-2.5 text-right font-medium text-moss tabular-nums">
                  {result?.estimatedValue !== null && result?.estimatedValue !== undefined
                    ? formatINR(result.estimatedValue)
                    : '—'}
                </td>
                <td className="px-3 py-2.5 text-right print:hidden">
                  <div className="inline-flex items-center gap-1">
                    <button
                      onClick={() => duplicateRow(row)}
                      title="Duplicate row"
                      className="rounded p-1 text-stoneMuted hover:bg-ivory hover:text-charcoal"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => removeRow(row.id)}
                      title="Remove row"
                      className="rounded p-1 text-stoneMuted hover:bg-ivory hover:text-crimson"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
