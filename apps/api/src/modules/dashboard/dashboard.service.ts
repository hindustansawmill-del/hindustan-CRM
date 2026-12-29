import { normalizePhoneKey, roundTo, type DashboardFilter } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';

export class DashboardService {
  async getExecutiveSummary(
    organizationId: string,
    _filters: DashboardFilter,
    roles: string[] = []
  ) {
    const supabase = getSupabaseAdmin();

    const [colRes, leadsRes, approvalsRes, auditRes, billsRes, expRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', organizationId),
      supabase
        .from('leads')
        .select('id, stage, estimated_value')
        .eq('organization_id', organizationId)
        .not('stage', 'in', '("Completed","Lost")'),
      supabase
        .from('approvals')
        .select('id, entity_type, requested_amount, status, created_at')
        .eq('organization_id', organizationId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('audit_logs')
        .select('id, action, entity_type, created_at')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('payout_bills')
        .select('id, bill_number, payee_name, payee_type, purpose, amount, payment_method, released_at, created_at, status')
        .eq('organization_id', organizationId),
      supabase
        .from('expenses')
        .select('id, expense_date, paid_to, amount, payment_method, description, approval_status, expense_categories(name)')
        .eq('organization_id', organizationId)
        .eq('approval_status', 'approved')
        .order('expense_date', { ascending: false }),
    ]);

    const allSheets = colRes.data ?? [];
    const billingSheets = allSheets.filter((s) => (s.sheet_mode ?? 'billing') === 'billing');
    const measurementSheets = allSheets.filter((s) => (s.sheet_mode ?? 'billing') === 'measurement');

    const salesSheets = billingSheets.filter((s) => (s.voucher_type ?? 'sales') === 'sales');
    const purchaseSheets = billingSheets.filter((s) => (s.voucher_type ?? 'sales') === 'purchase');

    const confirmedSales = salesSheets.filter((s) => (s.invoice_status ?? 'confirmed') === 'confirmed');
    const unconfirmedSales = salesSheets.filter((s) => (s.invoice_status ?? 'confirmed') !== 'confirmed');
    const confirmedPurchases = purchaseSheets.filter((s) => (s.invoice_status ?? 'confirmed') === 'confirmed');

    const confirmedSalesTotal = roundTo(
      confirmedSales.reduce((acc, s) => acc + Number(s.total_order_amount ?? 0), 0),
      2
    );
    const confirmedSalesPaid = roundTo(
      confirmedSales.reduce(
        (acc, s) =>
          acc +
          Number(s.amount_collected_by_salesperson ?? 0) +
          Number(s.customer_amount_paid_direct ?? 0),
        0
      ),
      2
    );
    const confirmedSalesDue = Math.max(0, roundTo(confirmedSalesTotal - confirmedSalesPaid, 2));
    const purchaseTotal = roundTo(
      confirmedPurchases.reduce((acc, s) => acc + Number(s.total_order_amount ?? 0), 0),
      2
    );

    const pendingCashWithSalespersons = roundTo(
      confirmedSales.reduce((acc, s) => acc + Number(s.balance_due_from_salesperson ?? 0), 0),
      2
    );

    // Payment method split (Cash / UPI / Bank)
    const paymentSplitTotals = { cash: 0, upi: 0, bank: 0 };
    for (const s of confirmedSales) {
      const split = (s.payment_split ?? {}) as { cash?: number; upi?: number; bank?: number };
      const sum = Number(split.cash ?? 0) + Number(split.upi ?? 0) + Number(split.bank ?? 0);
      if (sum > 0) {
        paymentSplitTotals.cash = roundTo(paymentSplitTotals.cash + Number(split.cash ?? 0), 2);
        paymentSplitTotals.upi = roundTo(paymentSplitTotals.upi + Number(split.upi ?? 0), 2);
        paymentSplitTotals.bank = roundTo(paymentSplitTotals.bank + Number(split.bank ?? 0), 2);
      } else {
        paymentSplitTotals.cash = roundTo(
          paymentSplitTotals.cash + Number(s.amount_collected_by_salesperson ?? 0),
          2
        );
        paymentSplitTotals.upi = roundTo(
          paymentSplitTotals.upi + Number(s.customer_amount_paid_direct ?? 0),
          2
        );
      }
    }

    // Receivables aging (0-7 / 8-30 / 30+ days)
    const nowMs = Date.now();
    const aging = {
      d0_7: { count: 0, amount: 0 },
      d8_30: { count: 0, amount: 0 },
      d30_plus: { count: 0, amount: 0 },
    };

    const customerMap = new Map<string, { name: string; phone: string; billed: number; paid: number; due: number; orders: number }>();
    const staffMap = new Map<string, { staffName: string; confirmed: number; revenue: number; cashHeld: number }>();
    const speciesMap = new Map<string, { species: string; volumeCft: number; amount: number; count: number }>();

    for (const s of confirmedSales) {
      const total = Number(s.total_order_amount ?? 0);
      const paid =
        Number(s.amount_collected_by_salesperson ?? 0) +
        Number(s.customer_amount_paid_direct ?? 0);
      const due = Math.max(0, roundTo(total - paid, 2));

      if (due > 0) {
        const refDate = s.customer_due_date || s.confirmed_at || s.created_at;
        const ageDays = Math.max(0, Math.floor((nowMs - new Date(refDate).getTime()) / 86_400_000));
        if (ageDays <= 7) {
          aging.d0_7.count += 1;
          aging.d0_7.amount = roundTo(aging.d0_7.amount + due, 2);
        } else if (ageDays <= 30) {
          aging.d8_30.count += 1;
          aging.d8_30.amount = roundTo(aging.d8_30.amount + due, 2);
        } else {
          aging.d30_plus.count += 1;
          aging.d30_plus.amount = roundTo(aging.d30_plus.amount + due, 2);
        }
      }

      // Top customers
      const custKey = normalizePhoneKey(s.customer_phone) || String(s.customer_name ?? 'walk-in').toLowerCase();
      const prevCust = customerMap.get(custKey) ?? {
        name: s.customer_name || 'Walk-in Customer',
        phone: s.customer_phone || 'N/A',
        billed: 0,
        paid: 0,
        due: 0,
        orders: 0,
      };
      prevCust.billed = roundTo(prevCust.billed + total, 2);
      prevCust.paid = roundTo(prevCust.paid + paid, 2);
      prevCust.due = roundTo(prevCust.due + due, 2);
      prevCust.orders += 1;
      customerMap.set(custKey, prevCust);

      // Staff summary
      const staffKey = String(s.salesperson_name || 'Unassigned').trim();
      const prevStaff = staffMap.get(staffKey) ?? {
        staffName: staffKey,
        confirmed: 0,
        revenue: 0,
        cashHeld: 0,
      };
      prevStaff.confirmed += 1;
      prevStaff.revenue = roundTo(prevStaff.revenue + total, 2);
      prevStaff.cashHeld = roundTo(prevStaff.cashHeld + Number(s.balance_due_from_salesperson ?? 0), 2);
      staffMap.set(staffKey, prevStaff);

      // Species summary from line items
      const items = Array.isArray(s.invoice_items_json) ? s.invoice_items_json : [];
      for (const it of items) {
        const sp = String(it.sku || it.name || 'TIMBER').replace(/^LOG-/, '').trim();
        const prevSp = speciesMap.get(sp) ?? { species: sp, volumeCft: 0, amount: 0, count: 0 };
        prevSp.volumeCft = roundTo(prevSp.volumeCft + Number(it.cft ?? 0), 2);
        prevSp.amount = roundTo(prevSp.amount + Number(it.amount ?? 0) / 100, 2);
        prevSp.count += 1;
        speciesMap.set(sp, prevSp);
      }
    }

    const conversionRatePercent =
      salesSheets.length > 0
        ? roundTo((confirmedSales.length / salesSheets.length) * 100, 1)
        : 0;

    const totalRawCft = roundTo(
      allSheets
        .filter((s) => (s.log_type ?? 'cut') === 'round')
        .reduce((acc, s) => acc + Number(s.total_cft ?? 0), 0),
      2
    );
    const totalProcessedCft = roundTo(
      allSheets
        .filter((s) => (s.log_type ?? 'cut') !== 'round')
        .reduce((acc, s) => acc + Number(s.total_cft ?? 0), 0),
      2
    );

    const expenses = expRes.data ?? [];
    const monthlyExpenses = roundTo(
      expenses.reduce((acc, e) => acc + Number(e.amount ?? 0), 0),
      2
    );

    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.billed - a.billed)
      .slice(0, 6);
    const topStaff = Array.from(staffMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
    const topSpecies = Array.from(speciesMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    let accountantWallet: {
      totalReceivedByAccountant: number;
      totalSpentByAccountant: number;
      netBalanceWithAccountant: number;
      spendBreakdown: Array<{
        id: string;
        date: string;
        ref: string;
        paidTo: string;
        category: string;
        reason: string;
        method: string;
        amount: number;
      }>;
    } | null = null;

    if (roles.includes('owner') || roles.includes('super_admin')) {
      const totalReceived = roundTo(
        allSheets.reduce(
          (acc, c) =>
            acc + Number(c.amount_handed_over ?? 0) + Number(c.customer_amount_paid_direct ?? 0),
          0
        ),
        2
      );

      const releasedBills = (billsRes.data ?? [])
        .filter((b) => b.status === 'released')
        .map((b) => ({
          id: b.id,
          date: (b.released_at ?? b.created_at).slice(0, 10),
          ref: b.bill_number,
          paidTo: b.payee_name,
          category: b.payee_type,
          reason: b.purpose,
          method: b.payment_method ?? 'cash',
          amount: Number(b.amount ?? 0),
        }));

      const approvedExp = expenses.map((e) => ({
        id: e.id,
        date: e.expense_date,
        ref: 'EXPENSE',
        paidTo: e.paid_to,
        category: (e.expense_categories as { name?: string } | null)?.name ?? 'Expense',
        reason: e.description || 'Operational expense',
        method: e.payment_method,
        amount: Number(e.amount ?? 0),
      }));

      const spendBreakdown = [...releasedBills, ...approvedExp].sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      const totalSpent = roundTo(
        spendBreakdown.reduce((acc, s) => acc + s.amount, 0),
        2
      );

      accountantWallet = {
        totalReceivedByAccountant: totalReceived,
        totalSpentByAccountant: totalSpent,
        netBalanceWithAccountant: roundTo(totalReceived - totalSpent, 2),
        spendBreakdown,
      };
    }

    return {
      accountantWallet,
      kpis: {
        // Legacy-compatible fields now powered by live Calcy data
        totalRawTimberCft: totalRawCft,
        processedWoodCft: totalProcessedCft,
        totalTimberVolumeCft: roundTo(totalRawCft + totalProcessedCft, 2),
        inventoryValuation: confirmedSalesTotal,
        activeCustomerOrders: confirmedSales.length,
        pendingEnquiries: (leadsRes.data ?? []).length,
        outstandingReceivables: confirmedSalesDue,
        monthlyExpenses,
        avgRecoveryPercentage: conversionRatePercent,
        lowStockAlertCount: unconfirmedSales.length,
        // Live Calcy executive metrics
        confirmedSalesTotal,
        confirmedSalesPaid,
        confirmedSalesDue,
        purchaseTotal,
        purchaseCount: confirmedPurchases.length,
        unconfirmedQuotesCount: unconfirmedSales.length,
        measurementSheetsCount: measurementSheets.length,
        pendingCashWithSalespersons,
        conversionRatePercent,
        paymentSplitTotals,
        aging,
      },
      topCustomers,
      topStaff,
      topSpecies,
      speciesBreakdown: topSpecies.map((s) => ({
        species_name: s.species,
        raw_available_cft: s.volumeCft,
        processed_available_cft: s.count,
      })),
      lowStockAlerts: [],
      warehouseUtilization: [],
      pendingApprovals: approvalsRes.data ?? [],
      recentActivity: auditRes.data ?? [],
    };
  }
}

export const dashboardService = new DashboardService();
