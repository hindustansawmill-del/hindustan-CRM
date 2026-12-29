import { Router } from 'express';
import { WarehouseZoneCreateSchema } from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { warehousesService } from './warehouses.service.js';

export const warehousesRouter = Router();

warehousesRouter.use(authenticateRequest);

warehousesRouter.get('/', requirePermission('warehouses', 'view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await warehousesService.list(req.auth!.organizationId, branchId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

warehousesRouter.post(
  '/zones',
  requirePermission('warehouses', 'create'),
  validateBody(WarehouseZoneCreateSchema),
  async (req, res, next) => {
    try {
      const data = await warehousesService.createZone(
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
