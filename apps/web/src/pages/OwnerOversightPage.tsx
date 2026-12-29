import { formatINR } from '@hindustan-erp/ui';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface OversightResponse {
  data: {
    workflowFunnel: {
      confirmedOrdersCount: number;
      totalConfirmedValue: number;
      totalHeldBySalespersons: number;
      totalHandedToAccountant: number;
      billsPendingApprovalCount: number;
      totalBillsPendingApproval: number;
      totalBillsReleased: number;
    };
    flaws: Array<{
      severity: 'high' | 'medium';
      category: string;
      title: string;
      detail: string;
      amount?: number;
    }>;
    accountantAuditTrail: Array<{
      id: string;
      action: string;
      entity_type: string;
      created_at: string;
    }>;
  };
}

export function OwnerOversightPage() {
  const query = useQuery({
    queryKey: ['owner-oversight'],
    queryFn: () => apiFetch<OversightResponse>('/owner/oversight'),
    retry: false,
  });

  const waConvQuery = useQuery({
    queryKey: ['whatsapp-connect-conversions'],
    queryFn: () =>
      apiFetch<{
        employees: Array<{
          id: string;
          employee_name: string;
          employee_email: string;
          whatsapp_phone: string | null;
          total_assigned: number;
          contacted_count: number;
          interested_count: number;
          converted_count: number;
          conversion_rate: number;
        }>;
        recentLeads: Array<{
          id: string;
          customer_name: string;
          phone_number: string;
          employee_name: string | null;
          lead_status: string;
          updated_at: string;
        }>;
      }>('/integrations/whatsapp-connect/conversions'),
    retry: false,
  });

  const data = query.data?.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
          Owner Workflow &amp; Flaw Detection
        </h1>
        <p className="text-sm text-stoneMuted">
          End-to-end visibility across Hindustan sales, salesperson cash held, Accountant
          follow-ups, and payout bill approvals.
        </p>
      </div>

      {query.isError && (
        <div className="rounded-lg border border-sandstone bg-surface p-5 text-xs text-stoneMuted">
          Restricted to Owner, General Manager, or Super Admin. Sign in as Owner to view workflow
          flaws and Accountant accountability logs.
        </div>
      )}

      {data && (
        <>
          {/* Live Workflow Funnel */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
              <div className="text-xs text-stoneMuted">1. Confirmed in Hindustan</div>
              <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
                {formatINR(data.workflowFunnel.totalConfirmedValue)}
              </div>
              <div className="text-[11px] text-stoneMuted">
                {data.workflowFunnel.confirmedOrdersCount} orders
              </div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
              <div className="text-xs text-stoneMuted">2. Held by Salespersons</div>
              <div className="mt-1 text-xl font-semibold text-crimson tabular-nums">
                {formatINR(data.workflowFunnel.totalHeldBySalespersons)}
              </div>
              <div className="text-[11px] text-stoneMuted">Pending EOD handover</div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
              <div className="text-xs text-stoneMuted">3. Handed to Accountant</div>
              <div className="mt-1 text-xl font-semibold text-moss tabular-nums">
                {formatINR(data.workflowFunnel.totalHandedToAccountant)}
              </div>
              <div className="text-[11px] text-stoneMuted">Verified collections</div>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-surface p-4">
              <div className="text-xs text-stoneMuted">4. Bills Pending / Released</div>
              <div className="mt-1 text-xl font-semibold text-walnut tabular-nums">
                {formatINR(data.workflowFunnel.totalBillsPendingApproval)}
              </div>
              <div className="text-[11px] text-stoneMuted">
                {data.workflowFunnel.billsPendingApprovalCount} awaiting approval • Released:{' '}
                {formatINR(data.workflowFunnel.totalBillsReleased)}
              </div>
            </div>
          </div>

          {/* Detected Flaws & Bottlenecks */}
          <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-charcoal">
              <ShieldAlert className="h-4 w-4 text-crimson" />
              Detected Workflow Flaws &amp; Accountability Alerts ({data.flaws.length})
            </h2>

            {data.flaws.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-moss">
                <CheckCircle2 className="h-4 w-4" />
                No workflow flaws or overdue follow-ups detected.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.flaws.map((f, idx) => (
                  <div
                    key={idx}
                    className={`rounded-md border p-3 text-xs ${
                      f.severity === 'high'
                        ? 'border-crimson/30 bg-crimson/5'
                        : 'border-sandstone bg-ivory/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-charcoal">
                        <AlertTriangle
                          className={`h-3.5 w-3.5 ${
                            f.severity === 'high' ? 'text-crimson' : 'text-walnut'
                          }`}
                        />
                        {f.title}
                      </span>
                      <span className="rounded bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase text-stoneMuted">
                        {f.category}
                      </span>
                    </div>
                    <p className="mt-1 text-stoneMuted">{f.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* WhatsApp Lead Conversions (Hindustan Connect) */}
          <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-charcoal">
              WhatsApp Lead Conversions (Hindustan Connect)
            </h2>
            {(waConvQuery.data?.employees ?? []).length === 0 ? (
              <p className="text-xs text-stoneMuted">
                No WhatsApp conversion data synced yet. Updates automatically when employees update leads in Hindustan Connect.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-border)] text-stoneMuted">
                    <tr>
                      <th className="py-2 pr-3">Employee</th>
                      <th className="py-2 px-3">WhatsApp</th>
                      <th className="py-2 px-3">Assigned</th>
                      <th className="py-2 px-3">Contacted</th>
                      <th className="py-2 px-3">Interested</th>
                      <th className="py-2 px-3">Converted</th>
                      <th className="py-2 pl-3">Conv. Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {waConvQuery.data!.employees.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2.5 pr-3 font-medium text-charcoal">
                          {e.employee_name}
                          <span className="block text-[10px] text-stoneMuted">{e.employee_email}</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">{e.whatsapp_phone || '—'}</td>
                        <td className="py-2.5 px-3 font-semibold">{e.total_assigned}</td>
                        <td className="py-2.5 px-3">{e.contacted_count}</td>
                        <td className="py-2.5 px-3">{e.interested_count}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-700">{e.converted_count}</td>
                        <td className="py-2.5 pl-3 font-semibold">{e.conversion_rate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Accountant Audit Trail */}
          <div className="rounded-lg border border-[var(--color-border)] bg-surface p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-charcoal">
              Accountant &amp; System Accountability Trail
            </h2>
            <div className="space-y-1.5 text-xs">
              {data.accountantAuditTrail.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between border-b border-[var(--color-border)] py-1.5 last:border-0"
                >
                  <span className="font-medium text-charcoal">{a.action}</span>
                  <span className="text-stoneMuted tabular-nums">
                    {new Date(a.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
