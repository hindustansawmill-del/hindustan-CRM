import {
  roundTo,
  type ExpenseCreate,
  type PaymentRecordCreate,
  type PaymentReverse,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class FinanceService {
  async listExpenseCategories(organizationId: string) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('expense_categories')
      .select('*')
      .eq('organization_id', organizationId)
      .order('name');

    if (error) throw new AppError(500, 'EXPENSE_CATEGORIES_FAILED', error.message);
    return data ?? [];
  }

  async listExpenses(organizationId: string, branchId?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('expenses')
      .select('*, expense_categories(name), branches(code, name)')
      .eq('organization_id', organizationId)
      .order('expense_date', { ascending: false });

    if (branchId) query = query.eq('branch_id', branchId);

    const { data, error } = await query;
    if (error) throw new AppError(500, 'EXPENSES_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async createExpense(organizationId: string, actorId: string, payload: ExpenseCreate) {
    const supabase = getSupabaseAdmin();
    const { data: expense, error } = await supabase
      .from('expenses')
      .insert({
        organization_id: organizationId,
        branch_id: payload.branch_id,
        expense_date: payload.expense_date ?? new Date().toISOString().slice(0, 10),
        category_id: payload.category_id,
        amount: roundTo(payload.amount, 2),
        payment_method: payload.payment_method,
        paid_to: payload.paid_to,
        related_po_id: payload.related_po_id ?? null,
        related_production_id: payload.related_production_id ?? null,
        description: payload.description ?? null,
        approval_status: 'pending',
        recorded_by: actorId,
      })
      .select()
      .single();

    if (error || !expense) {
      throw new AppError(400, 'EXPENSE_CREATE_FAILED', error?.message ?? 'Failed to record expense');
    }

    await supabase.from('approvals').insert({
      organization_id: organizationId,
      branch_id: payload.branch_id,
      entity_type: 'expense',
      entity_id: expense.id,
      requested_amount: expense.amount,
      requested_by: actorId,
    });

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'expense.recorded',
      entity_type: 'expenses',
      entity_id: expense.id,
      after_state: expense,
    });

    return expense;
  }

  async approveExpense(organizationId: string, actorId: string, expenseId: string) {
    const supabase = getSupabaseAdmin();
    const { data: expense, error } = await supabase
      .from('expenses')
      .update({ approval_status: 'approved', approved_by: actorId })
      .eq('id', expenseId)
      .eq('organization_id', organizationId)
      .eq('approval_status', 'pending')
      .select()
      .single();

    if (error || !expense) {
      throw new AppError(400, 'EXPENSE_APPROVE_FAILED', 'Expense cannot be approved');
    }

    await supabase
      .from('approvals')
      .update({
        status: 'approved',
        reviewed_by: actorId,
        reviewed_at: new Date().toISOString(),
      })
      .eq('entity_type', 'expense')
      .eq('entity_id', expenseId)
      .eq('status', 'pending');

    return expense;
  }

  async listPayments(organizationId: string, branchId?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('payment_records')
      .select('*, customers(name), suppliers(name), customer_orders(order_number), purchase_orders(po_number)')
      .eq('organization_id', organizationId)
      .order('payment_date', { ascending: false });

    if (branchId) query = query.eq('branch_id', branchId);

    const { data, error } = await query;
    if (error) throw new AppError(500, 'PAYMENTS_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async createPayment(organizationId: string, actorId: string, payload: PaymentRecordCreate) {
    const supabase = getSupabaseAdmin();
    const amount = roundTo(payload.amount, 2);

    const { data: payment, error } = await supabase
      .from('payment_records')
      .insert({
        organization_id: organizationId,
        branch_id: payload.branch_id,
        payment_direction: payload.payment_direction,
        customer_id: payload.customer_id ?? null,
        supplier_id: payload.supplier_id ?? null,
        customer_order_id: payload.customer_order_id ?? null,
        purchase_order_id: payload.purchase_order_id ?? null,
        payment_date: payload.payment_date ?? new Date().toISOString().slice(0, 10),
        amount,
        payment_method: payload.payment_method,
        reference_number: payload.reference_number ?? null,
        notes: payload.notes ?? null,
        recorded_by: actorId,
      })
      .select()
      .single();

    if (error || !payment) {
      throw new AppError(400, 'PAYMENT_CREATE_FAILED', error?.message ?? 'Failed to record payment');
    }

    // Update customer order advance & customer outstanding balance when customer inflow is posted
    if (payload.payment_direction === 'inflow_customer' && payload.customer_order_id) {
      const { data: ord } = await supabase
        .from('customer_orders')
        .select('advance_received')
        .eq('id', payload.customer_order_id)
        .single();

      if (ord) {
        const nextAdvance = roundTo(Number(ord.advance_received) + amount, 2);
        await supabase
          .from('customer_orders')
          .update({ advance_received: nextAdvance, updated_at: new Date().toISOString() })
          .eq('id', payload.customer_order_id);
      }
    }

    if (payload.payment_direction === 'inflow_customer' && payload.customer_id) {
      const { data: cust } = await supabase
        .from('customers')
        .select('outstanding_balance')
        .eq('id', payload.customer_id)
        .single();

      if (cust) {
        const nextBal = Math.max(0, roundTo(Number(cust.outstanding_balance) - amount, 2));
        await supabase
          .from('customers')
          .update({ outstanding_balance: nextBal, updated_at: new Date().toISOString() })
          .eq('id', payload.customer_id);
      }
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'payment.recorded',
      entity_type: 'payment_records',
      entity_id: payment.id,
      after_state: payment,
    });

    return payment;
  }

  async reversePayment(
    organizationId: string,
    actorId: string,
    paymentId: string,
    payload: PaymentReverse
  ) {
    const supabase = getSupabaseAdmin();
    const { data: orig } = await supabase
      .from('payment_records')
      .select('*')
      .eq('id', paymentId)
      .eq('organization_id', organizationId)
      .single();

    if (!orig) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record not found');
    if (orig.is_reversed) {
      throw new AppError(409, 'ALREADY_REVERSED', 'Payment has already been reversed');
    }

    await supabase
      .from('payment_records')
      .update({ is_reversed: true })
      .eq('id', orig.id);

    const compensatingDirection =
      orig.payment_direction === 'inflow_customer' ? 'refund' : 'inflow_customer';

    const { data: reversal, error } = await supabase
      .from('payment_records')
      .insert({
        organization_id: organizationId,
        branch_id: orig.branch_id,
        payment_direction: compensatingDirection,
        customer_id: orig.customer_id,
        supplier_id: orig.supplier_id,
        customer_order_id: orig.customer_order_id,
        purchase_order_id: orig.purchase_order_id,
        payment_date: new Date().toISOString().slice(0, 10),
        amount: orig.amount,
        payment_method: orig.payment_method,
        reference_number: `REV-${orig.reference_number ?? orig.id.slice(0, 8)}`,
        notes: `Reversal: ${payload.reason}`,
        reverses_payment_id: orig.id,
        recorded_by: actorId,
      })
      .select()
      .single();

    if (error || !reversal) {
      throw new AppError(400, 'REVERSAL_FAILED', error?.message ?? 'Failed to post reversal');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'payment.reversed',
      entity_type: 'payment_records',
      entity_id: orig.id,
      after_state: { reversal_id: reversal.id, reason: payload.reason },
    });

    return reversal;
  }

  async getCashAndBankSummary(organizationId: string, branchId?: string) {
    const supabase = getSupabaseAdmin();

    let expQuery = supabase
      .from('expenses')
      .select('amount, payment_method')
      .eq('organization_id', organizationId)
      .eq('approval_status', 'approved');

    let payQuery = supabase
      .from('payment_records')
      .select('amount, payment_direction, payment_method, is_reversed')
      .eq('organization_id', organizationId)
      .eq('is_reversed', false);

    let ordQuery = supabase
      .from('customer_orders')
      .select('id, order_number, total_order_value, advance_received, outstanding_amount, customers(name)')
      .eq('organization_id', organizationId)
      .gt('outstanding_amount', 0);

    if (branchId) {
      expQuery = expQuery.eq('branch_id', branchId);
      payQuery = payQuery.eq('branch_id', branchId);
      ordQuery = ordQuery.eq('branch_id', branchId);
    }

    const [expRes, payRes, ordRes] = await Promise.all([expQuery, payQuery, ordQuery]);

    const expenses = expRes.data ?? [];
    const payments = payRes.data ?? [];

    const cashInflow = payments
      .filter((p) => p.payment_direction === 'inflow_customer' && p.payment_method === 'cash')
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const cashOutflow =
      payments
        .filter((p) => p.payment_direction !== 'inflow_customer' && p.payment_method === 'cash')
        .reduce((acc, p) => acc + Number(p.amount), 0) +
      expenses
        .filter((e) => e.payment_method === 'cash')
        .reduce((acc, e) => acc + Number(e.amount), 0);

    const bankInflow = payments
      .filter((p) => p.payment_direction === 'inflow_customer' && p.payment_method !== 'cash')
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const bankOutflow =
      payments
        .filter((p) => p.payment_direction !== 'inflow_customer' && p.payment_method !== 'cash')
        .reduce((acc, p) => acc + Number(p.amount), 0) +
      expenses
        .filter((e) => e.payment_method !== 'cash')
        .reduce((acc, e) => acc + Number(e.amount), 0);

    const totalExpenses = expenses.reduce((acc, e) => acc + Number(e.amount), 0);

    return {
      cashBook: {
        inflow: roundTo(cashInflow, 2),
        outflow: roundTo(cashOutflow, 2),
        netCashFlow: roundTo(cashInflow - cashOutflow, 2),
      },
      bankBook: {
        inflow: roundTo(bankInflow, 2),
        outflow: roundTo(bankOutflow, 2),
        netBankFlow: roundTo(bankInflow - bankOutflow, 2),
      },
      operationalSummary: {
        totalApprovedExpenses: roundTo(totalExpenses, 2),
        totalCustomerInflows: roundTo(cashInflow + bankInflow, 2),
        netOperationalCashFlow: roundTo(cashInflow + bankInflow - (cashOutflow + bankOutflow), 2),
        note: 'Operational cash flow summary (excludes statutory accounting P&L, billing, and GST).',
      },
      outstandingOrders: ordRes.data ?? [],
    };
  }
}

export const financeService = new FinanceService();
