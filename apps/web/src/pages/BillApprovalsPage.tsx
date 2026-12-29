import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Plus, Receipt, X, XCircle } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface PayoutBill {
  id: string;
  bill_number: string;
  payee_name: string;
  payee_type: string;
  purpose: string;
  amount: number;
  due_date: string | null;
  status: string;
  raised_by_email: string | null;
  rejection_reason: string | null;
  payment_method: string | null;
  reference_number: string | null;
  created_at: string;
}

export function BillApprovalsPage() {
  const qc = useQueryClient();
  const [openRaise, setOpenRaise] = useState(false);
  const [releaseBill, setReleaseBill] = useState<PayoutBill | null>(null);

  const [billForm, setBillForm] = useState({
    payee_name: '',
    payee_type: 'supplier',
    purpose: '',
    amount: 10000,
  });

  const [releaseForm, setReleaseForm] = useState({
    payment_method: 'bank_transfer',
    reference_number: '',
  });

  const query = useQuery({
    queryKey: ['payout-bills'],
    queryFn: () => apiFetch<{ data: PayoutBill[] }>('/bills'),
    retry: false,
  });

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () =>
      apiFetch<{ data: { userId: string; email: string; roles: string[] } }>('/organization/me'),
    retry: false,
  });

  const userRoles = meQuery.data?.data?.roles ?? [];
  const canApproveBills =
    userRoles.includes('owner') || userRoles.includes('super_admin');

  const raiseMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/bills', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payout-bills'] });
      qc.invalidateQueries({ queryKey: ['owner-oversight'] });
      setOpenRaise(false);
      setBillForm({ payee_name: '', payee_type: 'supplier', purpose: '', amount: 10000 });
    },
  });

  const decisionMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved_for_release' | 'rejected' }) =>
      apiFetch(`/bills/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payout-bills'] });
      qc.invalidateQueries({ queryKey: ['owner-oversight'] });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/bills/${id}/release`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payout-bills'] });
      qc.invalidateQueries({ queryKey: ['owner-oversight'] });
      setReleaseBill(null);
    },
  });

  const bills = query.data?.data ?? [];

  const handleRaise = (e: React.FormEvent) => {
    e.preventDefault();
    raiseMutation.mutate(billForm);
  };

  const handleRelease = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseBill) return;
    releaseMutation.mutate({
      id: releaseBill.id,
      payload: releaseForm,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Payout Bills &amp; Owner Approval
          </h1>
          <p className="text-sm text-stoneMuted">
            Accountant raises payout bills to the Owner. Funds can only be released after Owner
            approval.
          </p>
        </div>

        <button
          onClick={() => setOpenRaise(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-3.5 w-3.5" />
          Raise Bill to Owner
        </button>
      </div>

      {decisionMutation.isError && (
        <div className="rounded-md border border-crimson/30 bg-crimson/5 p-3 text-xs text-crimson">
          {decisionMutation.error instanceof Error
            ? decisionMutation.error.message
            : 'Only Owner can approve or reject bills'}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
            <tr>
              <th className="px-4 py-3">Bill No.</th>
              <th className="px-4 py-3">Payee &amp; Purpose</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {bills.map((b) => (
              <tr key={b.id} className="hover:bg-ivory/40">
                <td className="px-4 py-3 font-semibold text-walnut">{b.bill_number}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-charcoal">
                    {b.payee_name}{' '}
                    <span className="rounded bg-ivory px-1.5 py-0.5 text-[10px] capitalize text-stoneMuted">
                      {b.payee_type}
                    </span>
                  </div>
                  <div className="text-[11px] text-stoneMuted">{b.purpose}</div>
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                  {formatINR(b.amount)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold capitalize ${
                      b.status === 'released' || b.status === 'approved_for_release'
                        ? 'bg-moss/15 text-moss'
                        : b.status === 'rejected'
                          ? 'bg-crimson/10 text-crimson'
                          : 'bg-ivory text-walnut'
                    }`}
                  >
                    {b.status.replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {b.status === 'pending_owner_approval' &&
                      (canApproveBills ? (
                        <>
                          <button
                            onClick={() =>
                              decisionMutation.mutate({
                                id: b.id,
                                decision: 'approved_for_release',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded bg-moss px-2 py-1 text-[11px] font-medium text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Owner Approve
                          </button>
                          <button
                            onClick={() =>
                              decisionMutation.mutate({ id: b.id, decision: 'rejected' })
                            }
                            className="inline-flex items-center gap-1 rounded bg-crimson px-2 py-1 text-[11px] font-medium text-white"
                          >
                            <XCircle className="h-3 w-3" />
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-stoneMuted">
                          Awaiting Owner / Super Admin
                        </span>
                      ))}
                    {b.status === 'approved_for_release' && (
                      <button
                        onClick={() => setReleaseBill(b)}
                        className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        <Banknote className="h-3 w-3" />
                        Release Payment
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {openRaise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <Receipt className="h-4 w-4 text-walnut" />
                Raise Payout Bill to Owner
              </h2>
              <button onClick={() => setOpenRaise(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRaise} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Payee Name</label>
                  <input
                    required
                    value={billForm.payee_name}
                    onChange={(e) => setBillForm({ ...billForm, payee_name: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Payee Type</label>
                  <select
                    value={billForm.payee_type}
                    onChange={(e) => setBillForm({ ...billForm, payee_type: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="supplier">Supplier</option>
                    <option value="transporter">Transporter</option>
                    <option value="labour">Labour</option>
                    <option value="expense">Expense</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Purpose / Bill Details</label>
                <input
                  required
                  value={billForm.purpose}
                  onChange={(e) => setBillForm({ ...billForm, purpose: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={billForm.amount}
                  onChange={(e) => setBillForm({ ...billForm, amount: Number(e.target.value) })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenRaise(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={raiseMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Submit to Owner
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {releaseBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Release {formatINR(releaseBill.amount)} — {releaseBill.bill_number}
              </h2>
              <button onClick={() => setReleaseBill(null)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRelease} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Payment Method</label>
                <select
                  value={releaseForm.payment_method}
                  onChange={(e) =>
                    setReleaseForm({ ...releaseForm, payment_method: e.target.value })
                  }
                  className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">UTR / Cheque Reference</label>
                <input
                  value={releaseForm.reference_number}
                  onChange={(e) =>
                    setReleaseForm({ ...releaseForm, reference_number: e.target.value })
                  }
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReleaseBill(null)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={releaseMutation.isPending}
                  className="rounded bg-moss px-3 py-1.5 font-medium text-white"
                >
                  Confirm Release
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
