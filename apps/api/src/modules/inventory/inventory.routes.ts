import { Router } from 'express';
import { StockAdjustmentSchema, WarehouseTransferSchema } from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { inventoryService } from './inventory.service.js';

export const inventoryRouter = Router();

inventoryRouter.use(authenticateRequest);

inventoryRouter.get('/raw', requirePermission('raw_inventory', 'view'), async (req, res, next) => {
  try {
    const data = await inventoryService.listRawLogs(req.auth!.organizationId, {
      branchId: typeof req.query.branchId === 'string' ? req.query.branchId : undefined,
      warehouseId: typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
      speciesId: typeof req.query.speciesId === 'string' ? req.query.speciesId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

inventoryRouter.get(
  '/processed',
  requirePermission('processed_inventory', 'view'),
  async (req, res, next) => {
    try {
      const data = await inventoryService.listProcessedTimber(req.auth!.organizationId, {
        branchId: typeof req.query.branchId === 'string' ? req.query.branchId : undefined,
        speciesId: typeof req.query.speciesId === 'string' ? req.query.speciesId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      });
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

inventoryRouter.get(
  '/movements',
  requirePermission('raw_inventory', 'view'),
  async (req, res, next) => {
    try {
      const rawLogId = typeof req.query.rawLogId === 'string' ? req.query.rawLogId : undefined;
      const data = await inventoryService.listMovements(req.auth!.organizationId, rawLogId);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

inventoryRouter.post(
  '/raw/adjust',
  requirePermission('raw_inventory', 'edit'),
  validateBody(StockAdjustmentSchema),
  async (req, res, next) => {
    try {
      const data = await inventoryService.adjustStock(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

inventoryRouter.post(
  '/raw/transfer',
  requirePermission('warehouses', 'edit'),
  validateBody(WarehouseTransferSchema),
  async (req, res, next) => {
    try {
      const data = await inventoryService.transferWarehouse(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);
