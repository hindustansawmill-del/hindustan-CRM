import { Router } from 'express';
import {
  PayoutBillCreateSchema,
  PayoutBillDecisionSchema,
  PayoutBillReleaseSchema,
  roundTo,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const billsRouter = Router();

billsRouter.use(authenticateRequest);

billsRouter.get('/', requirePermission('finance', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('payout_bills')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'BILLS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Accountant raises a bill to the Owner for approval
billsRouter.post(
  '/',
  requirePermission('finance', 'create'),
  validateBody(PayoutBillCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const billNumber = `HSM-BILL-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;

      const { data: bill, error } = await supabase
        .from('payout_bills')
        .insert({
          organization_id: orgId,
          bill_number: billNumber,
          payee_name: req.body.payee_name,
          payee_type: req.body.payee_type,
          purpose: req.body.purpose,
          amount: roundTo(req.body.amount, 2),
          due_date: req.body.due_date || null,
          related_collection_id: req.body.related_collection_id || null,
          status: 'pending_owner_approval',
          raised_by: req.auth!.userId,
          raised_by_email: req.auth!.email,
        })
        .select()
        .single();

      if (error || !bill) {
        throw new AppError(400, 'BILL_CREATE_FAILED', error?.message ?? 'Failed to raise bill');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'bill.raised_to_owner',
        entity_type: 'payout_bills',
        entity_id: bill.id,
        after_state: { bill_number: bill.bill_number, amount: bill.amount, payee: bill.payee_name },
      });

      res.status(201).json({ data: bill });
    } catch (err) {
      next(err);
    }
  }
);

// ONLY Owner (or Super Admin) can approve or reject a payout bill
billsRouter.post(
  '/:id/decision',
  validateBody(PayoutBillDecisionSchema),
  async (req, res, next) => {
    try {
      const isOwner =
        req.auth!.roles.includes('owner') || req.auth!.roles.includes('super_admin');
      if (!isOwner) {
        throw new AppError(
          403,
          'OWNER_ONLY_APPROVAL',
          'Only the Owner can approve or reject payout bills'
        );
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const billId = String(req.params.id);

      const { data: bill, error } = await supabase
        .from('payout_bills')
        .update({
          status: req.body.decision,
          approved_by: req.auth!.userId,
          approved_at: new Date().toISOString(),
          rejection_reason:
            req.body.decision === 'rejected' ? req.body.rejection_reason ?? 'Rejected by Owner' : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', billId)
        .eq('organization_id', orgId)
        .eq('status', 'pending_owner_approval')
        .select()
        .single();

      if (error || !bill) {
        throw new AppError(400, 'BILL_DECISION_FAILED', 'Bill not found or already reviewed');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: `bill.${req.body.decision}`,
        entity_type: 'payout_bills',
        entity_id: bill.id,
        after_state: { bill_number: bill.bill_number, status: bill.status },
      });

      res.json({ data: bill });
    } catch (err) {
      next(err);
    }
  }
);

// Accountant can ONLY release funds AFTER Owner approval
billsRouter.post(
  '/:id/release',
  requirePermission('finance', 'create'),
  validateBody(PayoutBillReleaseSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const billId = String(req.params.id);

      const { data: existing } = await supabase
        .from('payout_bills')
        .select('*')
        .eq('id', billId)
        .eq('organization_id', orgId)
        .single();

      if (!existing) throw new AppError(404, 'BILL_NOT_FOUND', 'Bill not found');

      if (existing.status !== 'approved_for_release') {
        throw new AppError(
          403,
          'BILL_NOT_APPROVED_BY_OWNER',
          `Cannot release funds: bill status is "${existing.status}". Owner approval is mandatory.`
        );
      }

      const { data: released, error } = await supabase
        .from('payout_bills')
        .update({
          status: 'released',
          released_by: req.auth!.userId,
          released_at: new Date().toISOString(),
          payment_method: req.body.payment_method,
          reference_number: req.body.reference_number ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', billId)
        .select()
        .single();

      if (error || !released) {
        throw new AppError(400, 'BILL_RELEASE_FAILED', error?.message ?? 'Release failed');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'bill.released',
        entity_type: 'payout_bills',
        entity_id: released.id,
        after_state: {
          bill_number: released.bill_number,
          amount: released.amount,
          payment_method: released.payment_method,
        },
      });

      res.json({ data: released });
    } catch (err) {
      next(err);
    }
  }
);
