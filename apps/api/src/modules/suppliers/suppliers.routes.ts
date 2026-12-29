import { Router } from 'express';
import { SupplierCreateSchema } from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { suppliersService } from './suppliers.service.js';

export const suppliersRouter = Router();

suppliersRouter.use(authenticateRequest);

suppliersRouter.get('/', requirePermission('suppliers', 'view'), async (req, res, next) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const data = await suppliersService.list(req.auth!.organizationId, search);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

suppliersRouter.post(
  '/',
  requirePermission('suppliers', 'create'),
  validateBody(SupplierCreateSchema),
  async (req, res, next) => {
    try {
      const data = await suppliersService.create(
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

suppliersRouter.delete(
  '/:id',
  requirePermission('suppliers', 'archive'),
  async (req, res, next) => {
    try {
      const data = await suppliersService.archive(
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
