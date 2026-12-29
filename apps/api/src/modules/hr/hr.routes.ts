import { Router } from 'express';
import {
  AttendanceMarkSchema,
  EmployeeCreateSchema,
  PayrollCreateSchema,
  roundTo,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const hrRouter = Router();

hrRouter.use(authenticateRequest);

hrRouter.get('/employees', requirePermission('hr', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('employees')
      .select('*, branches(code, name)')
      .eq('organization_id', req.auth!.organizationId)
      .order('full_name');

    if (error) throw new AppError(500, 'EMPLOYEES_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

hrRouter.post(
  '/employees',
  requirePermission('hr', 'create'),
  validateBody(EmployeeCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('employees')
        .insert({ ...req.body, organization_id: req.auth!.organizationId })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'EMPLOYEE_CREATE_FAILED', error?.message ?? 'Failed to add employee');
      }
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get('/attendance', requirePermission('hr', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const date =
      typeof req.query.date === 'string'
        ? req.query.date
        : new Date().toISOString().slice(0, 10);

    const { data, error } = await supabase
      .from('attendance')
      .select('*, employees(employee_code, full_name, department)')
      .eq('organization_id', req.auth!.organizationId)
      .eq('attendance_date', date)
      .order('employee_id');

    if (error) throw new AppError(500, 'ATTENDANCE_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

hrRouter.post(
  '/attendance',
  requirePermission('hr', 'edit'),
  validateBody(AttendanceMarkSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('attendance')
        .upsert(
          {
            ...req.body,
            organization_id: req.auth!.organizationId,
          },
          { onConflict: 'employee_id,attendance_date' }
        )
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'ATTENDANCE_MARK_FAILED', error?.message ?? 'Failed to mark attendance');
      }
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get('/payroll', requirePermission('payroll', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('payroll_records')
      .select('*, employees(employee_code, full_name, employment_type)')
      .eq('organization_id', req.auth!.organizationId)
      .order('pay_period_end', { ascending: false });

    if (error) throw new AppError(500, 'PAYROLL_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

hrRouter.post(
  '/payroll',
  requirePermission('payroll', 'create'),
  validateBody(PayrollCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const b = req.body;
      const netPayable = roundTo(
        b.base_earned + b.overtime_pay + b.bonuses - b.advances_deducted - b.other_deductions,
        2
      );

      const { data, error } = await supabase
        .from('payroll_records')
        .insert({
          ...b,
          organization_id: req.auth!.organizationId,
          net_payable: Math.max(0, netPayable),
          approval_status: 'pending',
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'PAYROLL_CREATE_FAILED', error?.message ?? 'Failed to create payroll');
      }

      await supabase.from('approvals').insert({
        organization_id: req.auth!.organizationId,
        branch_id: b.branch_id,
        entity_type: 'payroll',
        entity_id: data.id,
        requested_amount: data.net_payable,
        requested_by: req.auth!.userId,
      });

      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);
