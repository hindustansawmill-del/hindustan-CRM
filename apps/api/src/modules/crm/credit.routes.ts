import { Router } from 'express';
import { z } from 'zod';
import {
  CreditRequestDecisionSchema,
  CustomerCreditLimitUpdateSchema,
  hasPermission,
  normalizePhoneKey,
  roundTo,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';

export const creditRouter = Router();

creditRouter.use(authenticateRequest);

creditRouter.get('/customers', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('customers')
      .select('id, customer_code, name, company_name, phone, credit_limit, outstanding_balance, credit_terms_days')
      .eq('organization_id', req.auth!.organizationId)
      .eq('is_archived', false)
      .order('name');

    if (error) throw new AppError(500, 'CUSTOMERS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

const CreditCustomerCreateSchema = z.object({
  name: z.string().min(2).max(150),
  phone: z.string().min(6).max(30),
  company_name: z.string().max(150).optional(),
  credit_limit: z.coerce.number().min(0),
  credit_terms_days: z.coerce.number().int().min(0).max(365).default(15),
});

// Accountant (or Owner/Super Admin) can create a customer with a credit limit
creditRouter.post(
  '/customers',
  validateBody(CreditCustomerCreateSchema),
  async (req, res, next) => {
    try {
      const allowed =
        hasPermission(req.auth!.permissions, 'finance', 'create') ||
        hasPermission(req.auth!.permissions, 'crm', 'create');
      if (!allowed) {
        throw new AppError(403, 'FORBIDDEN', 'Missing permission to create customer credit limit');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const phone = req.body.phone.trim();
      const phoneKeyVal = normalizePhoneKey(phone);
      const creditLimit = roundTo(req.body.credit_limit, 2);

      const { data: orgCustomers } = await supabase
        .from('customers')
        .select('id, phone')
        .eq('organization_id', orgId)
        .eq('is_archived', false);

      const existing = (orgCustomers ?? []).find((c) => normalizePhoneKey(c.phone) === phoneKeyVal);

      if (existing) {
        const { data: updated, error } = await supabase
          .from('customers')
          .update({
            name: req.body.name.trim(),
            company_name: req.body.company_name?.trim() || null,
            credit_limit: creditLimit,
            credit_terms_days: req.body.credit_terms_days,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (error || !updated) throw new AppError(400, 'CUSTOMER_UPDATE_FAILED', error?.message ?? 'Update failed');
        res.json({ data: updated });
        return;
      }

      const code = `CUST-${String(Date.now()).slice(-5)}`;
      const { data: created, error } = await supabase
        .from('customers')
        .insert({
          organization_id: orgId,
          customer_code: code,
          name: req.body.name.trim(),
          company_name: req.body.company_name?.trim() || null,
          phone,
          category: 'Regular Credit Customer',
          credit_limit: creditLimit,
          credit_terms_days: req.body.credit_terms_days,
          outstanding_balance: 0,
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !created) {
        throw new AppError(400, 'CUSTOMER_CREATE_FAILED', error?.message ?? 'Create failed');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'customer.credit_limit_created',
        entity_type: 'customers',
        entity_id: created.id,
        after_state: { name: created.name, phone: created.phone, credit_limit: created.credit_limit },
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  }
);

// Accountant (or Owner/Super Admin) can change any customer's credit limit
creditRouter.patch(
  '/customers/:id/limit',
  validateBody(CustomerCreditLimitUpdateSchema),
  async (req, res, next) => {
    try {
      const allowed =
        hasPermission(req.auth!.permissions, 'finance', 'create') ||
        hasPermission(req.auth!.permissions, 'crm', 'edit');
      if (!allowed) {
        throw new AppError(403, 'FORBIDDEN', 'Missing permission to update credit limit');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const customerId = String(req.params.id);

      const { data: updated, error } = await supabase
        .from('customers')
        .update({
          credit_limit: roundTo(req.body.credit_limit, 2),
          updated_at: new Date().toISOString(),
        })
        .eq('id', customerId)
        .eq('organization_id', orgId)
        .select()
        .single();

      if (error || !updated) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'customer.credit_limit_updated',
        entity_type: 'customers',
        entity_id: customerId,
        after_state: { name: updated.name, credit_limit: updated.credit_limit },
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

creditRouter.get('/requests', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('customer_credit_requests')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'CREDIT_REQUESTS_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// ONLY Owner or Super Admin can approve/reject credit requests; approval adds new customer to Accountant DB
creditRouter.post(
  '/requests/:id/decision',
  validateBody(CreditRequestDecisionSchema),
  async (req, res, next) => {
    try {
      const isOwner =
        req.auth!.roles.includes('owner') || req.auth!.roles.includes('super_admin');
      if (!isOwner) {
        throw new AppError(
          403,
          'OWNER_ONLY_APPROVAL',
          'Only the Owner or Super Admin can approve customer credit requests'
        );
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const reqId = String(req.params.id);

      const { data: creditReq, error: fetchErr } = await supabase
        .from('customer_credit_requests')
        .select('*')
        .eq('id', reqId)
        .eq('organization_id', orgId)
        .eq('status', 'pending_owner_approval')
        .single();

      if (fetchErr || !creditReq) {
        throw new AppError(404, 'CREDIT_REQUEST_NOT_FOUND', 'Pending credit request not found');
      }

      const approvedLimit = roundTo(
        req.body.approved_credit_limit ?? creditReq.requested_amount,
        2
      );

      const { data: updatedReq, error: updErr } = await supabase
        .from('customer_credit_requests')
        .update({
          status: req.body.decision,
          approved_credit_limit: req.body.decision === 'approved' ? approvedLimit : null,
          rejection_reason:
            req.body.decision === 'rejected'
              ? req.body.rejection_reason ?? 'Rejected by Owner'
              : null,
          reviewed_by: req.auth!.userId,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', reqId)
        .select()
        .single();

      if (updErr || !updatedReq) {
        throw new AppError(400, 'DECISION_FAILED', updErr?.message ?? 'Failed to update request');
      }

      // When Owner approves, add new customer to Accountant's customers DB (or update existing limit)
      if (req.body.decision === 'approved') {
        const reqPhoneKey = normalizePhoneKey(creditReq.customer_phone);
        const { data: orgCustomers } = await supabase
          .from('customers')
          .select('id, phone, credit_limit')
          .eq('organization_id', orgId)
          .eq('is_archived', false);

        const existingCust = (orgCustomers ?? []).find(
          (c) => normalizePhoneKey(c.phone) === reqPhoneKey
        );

        if (existingCust) {
          await supabase
            .from('customers')
            .update({
              credit_limit: Math.max(Number(existingCust.credit_limit ?? 0), approvedLimit),
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingCust.id);
        } else {
          const code = `CUST-${String(Date.now()).slice(-5)}`;
          await supabase.from('customers').insert({
            organization_id: orgId,
            customer_code: code,
            name: creditReq.customer_name,
            phone: creditReq.customer_phone,
            address: creditReq.customer_address ?? null,
            category: 'Approved Credit Customer',
            credit_limit: approvedLimit,
            credit_terms_days: 15,
            outstanding_balance: 0,
            created_by: req.auth!.userId,
          });
        }
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: `credit_request.${req.body.decision}`,
        entity_type: 'customer_credit_requests',
        entity_id: reqId,
        after_state: {
          customer_name: creditReq.customer_name,
          approved_credit_limit: approvedLimit,
        },
      });

      res.json({ data: updatedReq });
    } catch (err) {
      next(err);
    }
  }
);
