import { Router } from 'express';
import { GoodsReceiptCreateSchema, PurchaseOrderCreateSchema } from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { purchasesService } from './purchases.service.js';

export const purchasesRouter = Router();

purchasesRouter.use(authenticateRequest);

purchasesRouter.get('/orders', requirePermission('purchases', 'view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await purchasesService.listOrders(req.auth!.organizationId, branchId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

purchasesRouter.post(
  '/orders',
  requirePermission('purchases', 'create'),
  validateBody(PurchaseOrderCreateSchema),
  async (req, res, next) => {
    try {
      const data = await purchasesService.createOrder(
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

purchasesRouter.post(
  '/orders/:id/approve',
  requirePermission('purchases', 'approve'),
  async (req, res, next) => {
    try {
      const data = await purchasesService.approveOrder(
        req.auth!.organizationId,
        req.auth!.userId,
        String(req.params.id)
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

purchasesRouter.post(
  '/goods-receipts',
  requirePermission('purchases', 'create'),
  validateBody(GoodsReceiptCreateSchema),
  async (req, res, next) => {
    try {
      const data = await purchasesService.postGoodsReceipt(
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
