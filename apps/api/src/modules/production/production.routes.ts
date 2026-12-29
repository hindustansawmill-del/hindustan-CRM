import { Router } from 'express';
import {
  ProductionCompleteSchema,
  ProductionOrderCreateSchema,
  ProductionStageTransitionSchema,
} from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { productionService } from './production.service.js';

export const productionRouter = Router();

productionRouter.use(authenticateRequest);

productionRouter.get('/orders', requirePermission('production', 'view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await productionService.listOrders(req.auth!.organizationId, branchId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

productionRouter.post(
  '/orders',
  requirePermission('production', 'create'),
  validateBody(ProductionOrderCreateSchema),
  async (req, res, next) => {
    try {
      const data = await productionService.createOrder(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.post(
  '/orders/:id/stage',
  requirePermission('production', 'edit'),
  validateBody(ProductionStageTransitionSchema),
  async (req, res, next) => {
    try {
      const data = await productionService.transitionStage(
        req.auth!.organizationId,
        req.auth!.userId,
        String(req.params.id),
        req.body
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.post(
  '/orders/:id/complete',
  requirePermission('production', 'edit'),
  validateBody(ProductionCompleteSchema),
  async (req, res, next) => {
    try {
      const data = await productionService.completeOrder(
        req.auth!.organizationId,
        req.auth!.userId,
        String(req.params.id),
        req.body
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);
