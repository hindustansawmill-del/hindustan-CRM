import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/services/api';

export interface PartyOpeningInfo {
  opening_amount: number;
  balance_type: 'dr' | 'cr';
  mode: 'fresh' | 'carry';
  as_of_date: string;
  notes?: string | null;
}

export function PartyOpeningBalanceModal({
  partyKey,
  partyName,
  existing,
  onClose,
}: {
  partyKey: string;
  partyName: string;
  existing?: PartyOpeningInfo | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);

  const [mode, setMode] = useState<'fresh' | 'carry'>(existing?.mode ?? 'carry');
  const [balanceType, setBalanceType] = useState<'dr' | 'cr'>(existing?.balance_type ?? 'dr');
  const [amount, setAmount] = useState<string>(
    existing ? String(Number(existing.opening_amount ?? 0)) : ''
  );
  const [asOfDate, setAsOfDate] = useState<string>(existing?.as_of_date || today);
  const [notes, setNotes] = useState<string>(existing?.notes ?? '');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['accounts-ledger'] });
    qc.invalidateQueries({ queryKey: ['accounts-ledger-detail'] });
    qc.invalidateQueries({ queryKey: ['party-full-profile'] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/accounts/ledger/${encodeURIComponent(partyKey)}/opening-balance`, {
        method: 'PUT',
        body: JSON.stringify({
          party_name: partyName,
          opening_amount: Number(amount) || 0,
          balance_type: balanceType,
          mode,
          as_of_date: asOfDate,
          notes: notes.trim() || null,
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      onClose();
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save opening balance');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/accounts/ledger/${encodeURIComponent(partyKey)}/opening-balance`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      invalidateAll();
      onClose();
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : 'Failed to remove opening balance');
    },
  });

  const numAmt = Math.max(0, Number(amount) || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl text-xs">
        <div className="flex items-start justify-between border-b border-[var(--color-border)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-charcoal">Set Ledger Opening Balance</h2>
            <p className="mt-0.5 text-[11px] text-stoneMuted">{partyName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-stoneMuted hover:text-charcoal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setErrMsg(null);
            saveMutation.mutate();
          }}
          className="mt-4 space-y-3.5"
        >
          {/* Clear mode choice */}
          <div>
            <label className="mb-1.5 block font-medium text-charcoal">Calculation Mode</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode('carry')}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  mode === 'carry'
                    ? 'border-walnut bg-walnut/20 text-charcoal'
                    : 'border-[var(--color-border)] bg-ivory/60 text-stoneMuted hover:text-charcoal'
                }`}
              >
                <div className="font-semibold">Carry Forward Balance</div>
                <div className="mt-0.5 text-[10px] opacity-80">
                  Keep existing bills &amp; add this old balance on top
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode('fresh')}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  mode === 'fresh'
                    ? 'border-walnut bg-walnut/20 text-charcoal'
                    : 'border-[var(--color-border)] bg-ivory/60 text-stoneMuted hover:text-charcoal'
                }`}
              >
                <div className="font-semibold">Start Fresh from Date</div>
                <div className="mt-0.5 text-[10px] opacity-80">
                  Ignore entries before this date &amp; start here
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-charcoal">Opening Amount (₹)</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 font-semibold text-charcoal tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-charcoal">Type</label>
              <select
                value={balanceType}
                onChange={(e) => setBalanceType(e.target.value as 'dr' | 'cr')}
                className="w-full rounded border border-[var(--color-border)] bg-ivory px-2 py-1.5 text-charcoal"
              >
                <option value="dr">Dr (To Receive)</option>
                <option value="cr">Cr (To Pay)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-charcoal">
              {mode === 'fresh' ? 'Start Fresh From Date' : 'Opening Balance As Of Date'}
            </label>
            <input
              type="date"
              required
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-charcoal">Notes (optional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Brought forward from FY 2025-26 Tally"
              className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
            />
          </div>

          {/* Live Preview Explanation */}
          <div className="rounded-lg border border-[var(--color-border)] bg-ivory/50 px-3 py-2 text-[11px] text-stoneMuted">
            {mode === 'carry' ? (
              <>
                Adds{' '}
                <strong className={balanceType === 'dr' ? 'text-crimson' : 'text-moss'}>
                  {formatINR(numAmt)} {balanceType.toUpperCase()}
                </strong>{' '}
                ({balanceType === 'dr' ? 'receivable' : 'payable'}) on top of all Tally-confirmed
                invoices &amp; payments for this party.
              </>
            ) : (
              <>
                Begins this ledger at exactly{' '}
                <strong className={balanceType === 'dr' ? 'text-crimson' : 'text-moss'}>
                  {formatINR(numAmt)} {balanceType.toUpperCase()}
                </strong>{' '}
                on <strong className="text-charcoal">{asOfDate}</strong>. All invoices &amp;
                vouchers before {asOfDate} will be ignored from the balance.
              </>
            )}
          </div>

          {errMsg && (
            <div className="rounded border border-crimson/30 bg-crimson/10 px-3 py-2 text-[11px] text-crimson">
              {errMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {existing ? (
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (window.confirm(`Remove the saved opening balance for ${partyName}?`)) {
                    deleteMutation.mutate();
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-crimson/40 px-3 py-2 font-medium text-crimson hover:bg-crimson/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-stoneMuted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="rounded-lg bg-walnut px-4 py-2 font-semibold text-white hover:bg-walnut/90 disabled:opacity-60"
              >
                {saveMutation.isPending ? 'Saving...' : 'Save Opening Balance'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
