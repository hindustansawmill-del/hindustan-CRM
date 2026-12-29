import { Router } from 'express';
import { roundTo } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';

export const ownerOversightRouter = Router();

ownerOversightRouter.use(authenticateRequest);

ownerOversightRouter.get('/oversight', async (req, res, next) => {
  try {
    const allowed =
      req.auth!.roles.includes('owner') ||
      req.auth!.roles.includes('super_admin') ||
      req.auth!.roles.includes('general_manager');

    if (!allowed) {
      throw new AppError(
        403,
        'OWNER_OVERSIGHT_RESTRICTED',
        'Owner, General Manager, or Super Admin role required'
      );
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;

    const [colRes, fuRes, billsRes, auditRes] = await Promise.all([
      supabase.from('salesperson_collections').select('*').eq('organization_id', orgId),
      supabase.from('salesperson_follow_ups').select('collection_id').eq('organization_id', orgId),
      supabase.from('payout_bills').select('*').eq('organization_id', orgId),
      supabase
        .from('audit_logs')
        .select('id, action, entity_type, after_state, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);

    const collections = (colRes.data ?? []).filter(
      (c) => (c.voucher_type ?? 'sales') === 'sales' && (c.sheet_mode ?? 'billing') === 'billing'
    );
    const followUps = fuRes.data ?? [];
    const bills = billsRes.data ?? [];
    const todayIso = new Date().toISOString().slice(0, 10);

    const followUpCountMap = new Map<string, number>();
    for (const f of followUps) {
      followUpCountMap.set(f.collection_id, (followUpCountMap.get(f.collection_id) ?? 0) + 1);
    }

    // Automated Flaw & Bottleneck Detection
    const flaws: Array<{
      severity: 'high' | 'medium';
      category: string;
      title: string;
      detail: string;
      amount?: number;
    }> = [];

    for (const c of collections) {
      const dueFromSp = Number(c.balance_due_from_salesperson ?? 0);
      const ageHours = (Date.now() - new Date(c.confirmed_at).getTime()) / 3_600_000;
      const fuCount = followUpCountMap.get(c.id) ?? 0;

      if (dueFromSp > 0 && ageHours > 24) {
        flaws.push({
          severity: 'high',
          category: 'Cash Held Too Long',
          title: `${c.salesperson_name} holding ₹${dueFromSp.toLocaleString('en-IN')} (${c.external_order_id})`,
          detail: `Collected ${Math.round(ageHours)} hours ago and not yet handed over to Accountant.`,
          amount: dueFromSp,
        });
      }

      if (dueFromSp > 0 && fuCount === 0) {
        flaws.push({
          severity: 'medium',
          category: 'Zero Accountant Follow-up',
          title: `No follow-up logged for ${c.external_order_id} (${c.salesperson_name})`,
          detail: `₹${dueFromSp.toLocaleString('en-IN')} is pending from salesperson with 0 follow-ups recorded by Accountant.`,
          amount: dueFromSp,
        });
      }

      const custRemaining = roundTo(
        Number(c.total_order_amount) -
          Number(c.amount_collected_by_salesperson) -
          Number(c.customer_amount_paid_direct ?? 0),
        2
      );
      if (custRemaining > 0 && c.customer_due_date && c.customer_due_date < todayIso) {
        flaws.push({
          severity: 'high',
          category: 'Overdue Customer Balance',
          title: `${c.customer_name} overdue by ₹${custRemaining.toLocaleString('en-IN')} (${c.external_order_id})`,
          detail: `Due date was ${c.customer_due_date}. Auto-reminder: ${c.auto_remind_customer ? 'Enabled' : 'Disabled'}.`,
          amount: custRemaining,
        });
      }
    }

    for (const b of bills) {
      if (b.status === 'pending_owner_approval') {
        flaws.push({
          severity: 'medium',
          category: 'Pending Owner Bill Approval',
          title: `${b.bill_number} — ${b.payee_name} (₹${Number(b.amount).toLocaleString('en-IN')})`,
          detail: `Raised by ${b.raised_by_email ?? 'Accountant'}. Awaiting Owner decision before funds can be released.`,
          amount: Number(b.amount),
        });
      }
    }

    const totalConfirmedValue = roundTo(
      collections.reduce((s, c) => s + Number(c.total_order_amount ?? 0), 0),
      2
    );
    const totalHeldBySalespersons = roundTo(
      collections.reduce((s, c) => s + Number(c.balance_due_from_salesperson ?? 0), 0),
      2
    );
    const totalHandedToAccountant = roundTo(
      collections.reduce((s, c) => s + Number(c.amount_handed_over ?? 0), 0),
      2
    );
    const totalBillsPendingApproval = roundTo(
      bills
        .filter((b) => b.status === 'pending_owner_approval')
        .reduce((s, b) => s + Number(b.amount ?? 0), 0),
      2
    );
    const totalBillsReleased = roundTo(
      bills
        .filter((b) => b.status === 'released')
        .reduce((s, b) => s + Number(b.amount ?? 0), 0),
      2
    );

    res.json({
      data: {
        workflowFunnel: {
          confirmedOrdersCount: collections.length,
          totalConfirmedValue,
          totalHeldBySalespersons,
          totalHandedToAccountant,
          billsPendingApprovalCount: bills.filter((b) => b.status === 'pending_owner_approval').length,
          totalBillsPendingApproval,
          totalBillsReleased,
        },
        flaws,
        accountantAuditTrail: auditRes.data ?? [],
      },
    });
  } catch (err) {
    next(err);
  }
});
