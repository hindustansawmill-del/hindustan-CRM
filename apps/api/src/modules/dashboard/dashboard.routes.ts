import { Router } from 'express';
import { DashboardFilterSchema } from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateQuery } from '../../middleware/validate.js';
import { dashboardService } from './dashboard.service.js';

export const dashboardRouter = Router();

dashboardRouter.use(authenticateRequest);

dashboardRouter.get(
  '/summary',
  requirePermission('dashboard', 'view'),
  validateQuery(DashboardFilterSchema),
  async (req, res, next) => {
    try {
      const filters = DashboardFilterSchema.parse(req.query);
      const data = await dashboardService.getExecutiveSummary(
        req.auth!.organizationId,
        filters,
        req.auth!.roles
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);
