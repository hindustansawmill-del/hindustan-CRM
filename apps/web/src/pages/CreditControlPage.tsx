import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Plus, Save, X, XCircle } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface CreditRequest {
  id: string;
  customer_name: string;
  customer_phone: string;
  requested_amount: number;
  requested_by_salesperson: string;
  request_type: string;
  status: string;
  approved_credit_limit: number | null;
  created_at: string;
}

interface CustomerCreditRow {
  id: string;
  customer_code: string;
  name: string;
  phone: string;
  credit_limit: number;
  outstanding_balance: number;
}

export function CreditControlPage() {
  const qc = useQueryClient();
  const [limitEdits, setLimitEdits] = useState<Record<string, number>>({});
  const [approveLimitEdits, setApproveLimitEdits] = useState<Record<string, number>>({});
  const [openCreate, setOpenCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    phone: '',
    company_name: '',
    credit_limit: 100000,
    credit_terms_days: 15,
  });

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () =>
      apiFetch<{ data: { roles: string[] } }>('/organization/me'),
    retry: false,
  });

  const requestsQuery = useQuery({
    queryKey: ['credit-requests'],
    queryFn: () => apiFetch<{ data: CreditRequest[] }>('/credit/requests'),
    retry: false,
  });

  const customersQuery = useQuery({
    queryKey: ['credit-customers'],
    queryFn: () => apiFetch<{ data: CustomerCreditRow[] }>('/credit/customers'),
    retry: false,
  });

  const decisionMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      approved_credit_limit,
    }: {
      id: string;
      decision: 'approved' | 'rejected';
      approved_credit_limit?: number;
    }) =>
      apiFetch(`/credit/requests/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, approved_credit_limit }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credit-requests'] });
      qc.invalidateQueries({ queryKey: ['credit-customers'] });
    },
  });

  const updateLimitMutation = useMutation({
    mutationFn: ({ id, credit_limit }: { id: string; credit_limit: number }) =>
      apiFetch(`/credit/customers/${id}/limit`, {
        method: 'PATCH',
        body: JSON.stringify({ credit_limit }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credit-customers'] });
    },
  });

  const createLimitMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/credit/customers', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credit-customers'] });
      setOpenCreate(false);
      setCreateForm({
        name: '',
        phone: '',
        company_name: '',
        credit_limit: 100000,
        credit_terms_days: 15,
      });
    },
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createLimitMutation.mutate(createForm);
  };

  const roles = meQuery.data?.data?.roles ?? [];
  const isOwner = roles.includes('owner') || roles.includes('super_admin');
  const requests = requestsQuery.data?.data ?? [];
  const customers = customersQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
          Credit Limits &amp; Owner Credit Approvals
        </h1>
        <p className="text-sm text-stoneMuted">
          Owner approves new-customer or over-limit credit requests from Hindustan. Accountant
          manages credit limits for all customers.
        </p>
      </div>

      {/* Owner Credit Approval Requests */}
      <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-charcoal">
          <CreditCard className="h-4 w-4 text-walnut" />
          Credit Approval Requests from Hindustan ({requests.length})
        </h2>

        {requests.length === 0 ? (
          <p className="text-xs text-stoneMuted">No credit approval requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
                <tr>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Salesperson</th>
                  <th className="px-3 py-2.5 text-right">Requested</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Owner Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {requests.map((r) => {
                  const defaultLimit = approveLimitEdits[r.id] ?? Number(r.requested_amount);
                  return (
                    <tr key={r.id} className="hover:bg-ivory/40">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-charcoal">{r.customer_name}</div>
                        <div className="text-[11px] text-stoneMuted">{r.customer_phone}</div>
                      </td>
                      <td className="px-3 py-2.5 capitalize">
                        {r.request_type.replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2.5">{r.requested_by_salesperson}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {formatINR(r.requested_amount)}
                      </td>
                      <td className="px-3 py-2.5 capitalize">{r.status.replace(/_/g, ' ')}</td>
                      <td className="px-3 py-2.5 text-right">
                        {r.status === 'pending_owner_approval' ? (
                          isOwner ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                value={defaultLimit}
                                onChange={(e) =>
                                  setApproveLimitEdits({
                                    ...approveLimitEdits,
                                    [r.id]: Number(e.target.value),
                                  })
                                }
                                title="Approved Credit Limit (₹)"
                                className="w-24 rounded border border-[var(--color-border)] px-2 py-1 text-right tabular-nums"
                              />
                              <button
                                onClick={() =>
                                  decisionMutation.mutate({
                                    id: r.id,
                                    decision: 'approved',
                                    approved_credit_limit: defaultLimit,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded bg-moss px-2 py-1 text-[11px] font-medium text-white"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Approve
                              </button>
                              <button
                                onClick={() =>
                                  decisionMutation.mutate({ id: r.id, decision: 'rejected' })
                                }
                                className="inline-flex items-center gap-1 rounded bg-crimson px-2 py-1 text-[11px] font-medium text-white"
                              >
                                <XCircle className="h-3 w-3" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-stoneMuted">
                              Awaiting Owner Approval
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] text-moss tabular-nums">
                            {r.approved_credit_limit !== null
                              ? `Limit: ${formatINR(r.approved_credit_limit)}`
                              : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Accountant Customer Credit Limits */}
      <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-charcoal">
            Accountant Customer Credit Limits ({customers.length})
          </h2>
          <button
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3 py-1.5 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Credit Limit
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Customer &amp; Phone</th>
                <th className="px-3 py-2.5 text-right">Used / Outstanding</th>
                <th className="px-3 py-2.5 text-right">Credit Limit (₹)</th>
                <th className="px-3 py-2.5 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {customers.map((c) => {
                const edited = limitEdits[c.id] ?? Number(c.credit_limit);
                return (
                  <tr key={c.id} className="hover:bg-ivory/40">
                    <td className="px-3 py-2.5 font-semibold text-walnut">{c.customer_code}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-charcoal">{c.name}</div>
                      <div className="text-[11px] text-stoneMuted">{c.phone}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-crimson tabular-nums">
                      {formatINR(c.outstanding_balance)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        min="0"
                        value={edited}
                        onChange={(e) =>
                          setLimitEdits({ ...limitEdits, [c.id]: Number(e.target.value) })
                        }
                        className="w-28 rounded border border-[var(--color-border)] px-2 py-1 text-right tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        onClick={() =>
                          updateLimitMutation.mutate({ id: c.id, credit_limit: edited })
                        }
                        className="inline-flex items-center gap-1 rounded bg-walnut px-2.5 py-1 text-[11px] font-medium text-white hover:bg-walnut/90"
                      >
                        <Save className="h-3 w-3" />
                        Save Limit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">
                Create Customer Credit Limit
              </h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Customer Name</label>
                  <input
                    required
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    placeholder="Raghavendra Rao"
                    className="w-full rounded border border-[var(--color-border)] bg-transparent px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Phone Number</label>
                  <input
                    required
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    placeholder="9845177889"
                    className="w-full rounded border border-[var(--color-border)] bg-transparent px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Company / Firm (Optional)</label>
                <input
                  value={createForm.company_name}
                  onChange={(e) => setCreateForm({ ...createForm, company_name: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] bg-transparent px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Credit Limit (₹)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={createForm.credit_limit}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, credit_limit: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-transparent px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Credit Terms (Days)</label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    required
                    value={createForm.credit_terms_days}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, credit_terms_days: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-transparent px-2.5 py-1.5"
                  />
                </div>
              </div>
              {createLimitMutation.isError && (
                <div className="text-crimson">
                  {createLimitMutation.error instanceof Error
                    ? createLimitMutation.error.message
                    : 'Error'}
                </div>
              )}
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
                  disabled={createLimitMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  {createLimitMutation.isPending ? 'Saving...' : 'Save Credit Limit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
