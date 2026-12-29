import { formatINR } from '@hindustan-erp/ui';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  HandCoins,
  IndianRupee,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Link } from 'react-router-dom';
import { apiFetch } from '@/services/api';

interface DashboardSummaryResponse {
  data: {
    accountantWallet: {
      totalReceivedByAccountant: number;
      totalSpentByAccountant: number;
      netBalanceWithAccountant: number;
    } | null;
    kpis: {
      activeCustomerOrders: number;
      pendingEnquiries: number;
      confirmedSalesTotal: number;
      confirmedSalesPaid: number;
      confirmedSalesDue: number;
      purchaseTotal: number;
      purchaseCount: number;
      unconfirmedQuotesCount: number;
      measurementSheetsCount: number;
      pendingCashWithSalespersons: number;
      conversionRatePercent: number;
      paymentSplitTotals: { cash: number; upi: number; bank: number };
      aging: {
        d0_7: { count: number; amount: number };
        d8_30: { count: number; amount: number };
        d30_plus: { count: number; amount: number };
      };
    };
    topCustomers: Array<{ name: string; phone: string; billed: number; paid: number; due: number; orders: number }>;
    topStaff: Array<{ staffName: string; confirmed: number; revenue: number; cashHeld: number }>;
    topSpecies: Array<{ species: string; volumeCft: number; amount: number; count: number }>;
  };
}

export function DashboardPage() {
  const query = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiFetch<DashboardSummaryResponse>('/dashboard/summary'),
  });

  const data = query.data?.data;
  const kpis = data?.kpis;

  const agingChart = kpis
    ? [
        { bucket: '0–7 days', amount: kpis.aging.d0_7.amount, count: kpis.aging.d0_7.count },
        { bucket: '8–30 days', amount: kpis.aging.d8_30.amount, count: kpis.aging.d8_30.count },
        { bucket: '30+ days', amount: kpis.aging.d30_plus.amount, count: kpis.aging.d30_plus.count },
      ]
    : [];

  const splitChart = kpis
    ? [
        { method: 'Cash', amount: kpis.paymentSplitTotals.cash },
        { method: 'UPI', amount: kpis.paymentSplitTotals.upi },
        { method: 'Bank', amount: kpis.paymentSplitTotals.bank },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Executive Dashboard
          </h1>
          <p className="text-sm text-stoneMuted">
            Live metrics synced from Hindustan Calcy — sales, purchases, payment splits, aging &amp; conversion.
          </p>
        </div>
        <button
          type="button"
          onClick={() => query.refetch()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-surface px-3 py-2 text-xs font-medium text-charcoal hover:bg-ivory"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Confirmed Sales</span>
            <IndianRupee className="h-4 w-4 text-moss" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-charcoal tabular-nums">
            {formatINR(kpis?.confirmedSalesTotal ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-moss tabular-nums">
            Collected: {formatINR(kpis?.confirmedSalesPaid ?? 0)} • {kpis?.activeCustomerOrders ?? 0} orders
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Outstanding Receivables</span>
            <Clock className="h-4 w-4 text-crimson" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-crimson tabular-nums">
            {formatINR(kpis?.confirmedSalesDue ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-stoneMuted tabular-nums">
            30+ days: {formatINR(kpis?.aging.d30_plus.amount ?? 0)} ({kpis?.aging.d30_plus.count ?? 0})
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Pending Cash w/ Staff</span>
            <HandCoins className="h-4 w-4 text-sandstone" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-walnut tabular-nums">
            {formatINR(kpis?.pendingCashWithSalespersons ?? 0)}
          </div>
          <Link
            to="/crm/collections"
            className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-medium text-walnut hover:underline"
          >
            Open EOD Handover <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-stoneMuted">
            <span>Order Conversion</span>
            <TrendingUp className="h-4 w-4 text-walnut" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-charcoal tabular-nums">
            {(kpis?.conversionRatePercent ?? 0).toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-stoneMuted tabular-nums">
            {kpis?.unconfirmedQuotesCount ?? 0} enquiries • {kpis?.measurementSheetsCount ?? 0} measure sheets
          </div>
        </div>
      </div>

      {/* Purchase & Owner Wallet strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-stoneMuted">
              <ShoppingCart className="h-3.5 w-3.5 text-walnut" />
              Confirmed Purchases
            </div>
            <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
              {formatINR(kpis?.purchaseTotal ?? 0)}
            </div>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-stoneMuted">
            {kpis?.purchaseCount ?? 0} bills
          </span>
        </div>

        {data?.accountantWallet ? (
          <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-stoneMuted">Accountant Net Cash Balance</div>
              <div className="mt-1 text-xl font-semibold text-moss tabular-nums">
                {formatINR(data.accountantWallet.netBalanceWithAccountant)}
              </div>
            </div>
            <div className="text-right text-[11px] text-stoneMuted tabular-nums">
              <div>Received: {formatINR(data.accountantWallet.totalReceivedByAccountant)}</div>
              <div>Spent: {formatINR(data.accountantWallet.totalSpentByAccountant)}</div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--color-border)] bg-surface p-4 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-stoneMuted">
                <AlertTriangle className="h-3.5 w-3.5 text-sandstone" />
                Open CRM Enquiries
              </div>
              <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
                {kpis?.pendingEnquiries ?? 0}
              </div>
            </div>
            <Link to="/accounts/followups" className="text-xs font-medium text-walnut hover:underline">
              Open Follow-up →
            </Link>
          </div>
        )}
      </div>

      {/* Charts: Cash/UPI/Bank Split + Receivables Aging */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
          <h2 className="text-sm font-semibold text-charcoal">
            Payment Split (Cash / UPI / Bank)
          </h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={splitChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="method" stroke="#9b9388" fontSize={12} />
                <YAxis stroke="#9b9388" fontSize={11} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Bar dataKey="amount" fill="#C4A477" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
          <h2 className="text-sm font-semibold text-charcoal">
            Receivables Aging (0–7 / 8–30 / 30+ Days)
          </h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agingChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="bucket" stroke="#9b9388" fontSize={12} />
                <YAxis stroke="#9b9388" fontSize={11} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Bar dataKey="amount" fill="#b45309" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Customers, Staff, Species */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-charcoal">Top Customers</h2>
          <div className="space-y-2 text-xs">
            {(data?.topCustomers ?? []).map((c) => (
              <div key={`${c.name}-${c.phone}`} className="flex items-center justify-between border-b border-[var(--color-border)]/50 pb-2">
                <div className="min-w-0 pr-2">
                  <div className="truncate font-medium text-charcoal">{c.name}</div>
                  <div className="text-[10px] text-stoneMuted">{c.orders} orders</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-semibold text-charcoal">{formatINR(c.billed)}</div>
                  {c.due > 0 && <div className="text-[10px] text-crimson">Due {formatINR(c.due)}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-charcoal">Top Staff</h2>
          <div className="space-y-2 text-xs">
            {(data?.topStaff ?? []).map((s) => (
              <div key={s.staffName} className="flex items-center justify-between border-b border-[var(--color-border)]/50 pb-2">
                <div>
                  <div className="font-medium text-charcoal">{s.staffName}</div>
                  <div className="text-[10px] text-stoneMuted">{s.confirmed} confirmed</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-semibold text-charcoal">{formatINR(s.revenue)}</div>
                  {s.cashHeld > 0 && <div className="text-[10px] text-sandstone">Cash {formatINR(s.cashHeld)}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-charcoal">Top Timber Species</h2>
          <div className="space-y-2 text-xs">
            {(data?.topSpecies ?? []).map((sp) => (
              <div key={sp.species} className="flex items-center justify-between border-b border-[var(--color-border)]/50 pb-2">
                <div>
                  <div className="font-medium text-charcoal">{sp.species}</div>
                  <div className="text-[10px] text-stoneMuted">{sp.count} lines</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-semibold text-charcoal">{formatINR(sp.amount)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
