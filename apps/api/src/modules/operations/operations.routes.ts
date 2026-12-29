import { Router } from 'express';
import {
  ApprovalReviewSchema,
  TaskCreateSchema,
  TaskStatusUpdateSchema,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const operationsRouter = Router();

operationsRouter.use(authenticateRequest);

operationsRouter.get('/tasks', requirePermission('tasks', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'TASKS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

operationsRouter.post(
  '/tasks',
  requirePermission('tasks', 'create'),
  validateBody(TaskCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('tasks')
        .insert({
          ...req.body,
          organization_id: req.auth!.organizationId,
          assigned_to: req.auth!.userId,
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'TASK_CREATE_FAILED', error?.message ?? 'Failed to create task');
      }
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

operationsRouter.patch(
  '/tasks/:id/status',
  requirePermission('tasks', 'edit'),
  validateBody(TaskStatusUpdateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('tasks')
        .update({ status: req.body.status, updated_at: new Date().toISOString() })
        .eq('id', String(req.params.id))
        .eq('organization_id', req.auth!.organizationId)
        .select()
        .single();

      if (error || !data) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

operationsRouter.get(
  '/approvals',
  requirePermission('approvals', 'view'),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('approvals')
        .select('*')
        .eq('organization_id', req.auth!.organizationId)
        .order('created_at', { ascending: false });

      if (error) throw new AppError(500, 'APPROVALS_FETCH_FAILED', error.message);
      res.json({ data: data ?? [] });
    } catch (err) {
      next(err);
    }
  }
);

operationsRouter.post(
  '/approvals/:id/review',
  requirePermission('approvals', 'approve'),
  validateBody(ApprovalReviewSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const approvalId = String(req.params.id);

      const { data: approval, error } = await supabase
        .from('approvals')
        .update({
          status: req.body.status,
          comments: req.body.comments ?? null,
          reviewed_by: req.auth!.userId,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', approvalId)
        .eq('organization_id', req.auth!.organizationId)
        .eq('status', 'pending')
        .select()
        .single();

      if (error || !approval) {
        throw new AppError(400, 'APPROVAL_REVIEW_FAILED', 'Approval item not found or already reviewed');
      }

      // Sync target entity status
      if (approval.entity_type === 'purchase_order' && req.body.status === 'approved') {
        await supabase
          .from('purchase_orders')
          .update({ status: 'approved', approved_by: req.auth!.userId, approved_at: new Date().toISOString() })
          .eq('id', approval.entity_id);
      } else if (approval.entity_type === 'expense') {
        await supabase
          .from('expenses')
          .update({ approval_status: req.body.status, approved_by: req.auth!.userId })
          .eq('id', approval.entity_id);
      } else if (approval.entity_type === 'payroll' && req.body.status === 'approved') {
        await supabase
          .from('payroll_records')
          .update({ approval_status: 'approved' })
          .eq('id', approval.entity_id);
      }

      res.json({ data: approval });
    } catch (err) {
      next(err);
    }
  }
);
