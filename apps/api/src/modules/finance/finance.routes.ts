import { Router } from 'express';
import {
  ExpenseCreateSchema,
  PaymentRecordCreateSchema,
  PaymentReverseSchema,
} from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { financeService } from './finance.service.js';

export const financeRouter = Router();

financeRouter.use(authenticateRequest);

financeRouter.get(
  '/expense-categories',
  requirePermission('finance', 'view'),
  async (req, res, next) => {
    try {
      const data = await financeService.listExpenseCategories(req.auth!.organizationId);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

financeRouter.get('/expenses', requirePermission('finance', 'view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await financeService.listExpenses(req.auth!.organizationId, branchId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

financeRouter.post(
  '/expenses',
  requirePermission('finance', 'create'),
  validateBody(ExpenseCreateSchema),
  async (req, res, next) => {
    try {
      const data = await financeService.createExpense(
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

financeRouter.post(
  '/expenses/:id/approve',
  requirePermission('finance', 'approve'),
  async (req, res, next) => {
    try {
      const data = await financeService.approveExpense(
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

financeRouter.get('/payments', requirePermission('finance', 'view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await financeService.listPayments(req.auth!.organizationId, branchId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

financeRouter.post(
  '/payments',
  requirePermission('finance', 'create'),
  validateBody(PaymentRecordCreateSchema),
  async (req, res, next) => {
    try {
      const data = await financeService.createPayment(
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

financeRouter.post(
  '/payments/:id/reverse',
  requirePermission('finance', 'edit'),
  validateBody(PaymentReverseSchema),
  async (req, res, next) => {
    try {
      const data = await financeService.reversePayment(
        req.auth!.organizationId,
        req.auth!.userId,
        String(req.params.id),
        req.body
      );
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

financeRouter.get('/summary', requirePermission('finance', 'view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await financeService.getCashAndBankSummary(req.auth!.organizationId, branchId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});
