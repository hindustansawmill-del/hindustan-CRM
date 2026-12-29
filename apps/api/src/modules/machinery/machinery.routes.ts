import { Router } from 'express';
import { MaintenanceCreateSchema } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const machineryRouter = Router();

machineryRouter.use(authenticateRequest);

machineryRouter.get('/', requirePermission('machinery', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('machinery')
      .select('*, branches(code, name)')
      .eq('organization_id', req.auth!.organizationId)
      .eq('is_archived', false)
      .order('machine_code');

    if (error) throw new AppError(500, 'MACHINERY_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

machineryRouter.get(
  '/maintenance',
  requirePermission('machinery', 'view'),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('machine_maintenance')
        .select('*, machinery(machine_code, name)')
        .eq('organization_id', req.auth!.organizationId)
        .order('reported_date', { ascending: false });

      if (error) throw new AppError(500, 'MAINTENANCE_FETCH_FAILED', error.message);
      res.json({ data: data ?? [] });
    } catch (err) {
      next(err);
    }
  }
);

machineryRouter.post(
  '/maintenance',
  requirePermission('machinery', 'create'),
  validateBody(MaintenanceCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('machine_maintenance')
        .insert({
          ...req.body,
          organization_id: req.auth!.organizationId,
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'MAINTENANCE_CREATE_FAILED', error?.message ?? 'Failed to log maintenance');
      }

      if (req.body.completed_date) {
        await supabase
          .from('machinery')
          .update({
            last_maintenance_date: req.body.completed_date,
            status: 'operational',
          })
          .eq('id', req.body.machine_id);
      }

      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);
