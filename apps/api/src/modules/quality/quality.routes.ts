import { Router } from 'express';
import { QualityInspectionCreateSchema } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const qualityRouter = Router();

qualityRouter.use(authenticateRequest);

qualityRouter.get('/inspections', requirePermission('quality', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('quality_inspections')
      .select('*, wood_species(code, name)')
      .eq('organization_id', req.auth!.organizationId)
      .order('inspected_at', { ascending: false });

    if (error) throw new AppError(500, 'QC_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

qualityRouter.post(
  '/inspections',
  requirePermission('quality', 'create'),
  validateBody(QualityInspectionCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('quality_inspections')
        .insert({
          ...req.body,
          organization_id: req.auth!.organizationId,
          inspector_id: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'QC_CREATE_FAILED', error?.message ?? 'Failed to record QC');
      }
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);
