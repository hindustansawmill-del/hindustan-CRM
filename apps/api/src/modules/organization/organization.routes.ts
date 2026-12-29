import { Router } from 'express';
import {
  BranchCreateSchema,
  OrganizationSettingsUpdateSchema,
  WoodSpeciesCreateSchema,
} from '@hindustan-erp/shared';
import { authenticateRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';
import { organizationService } from './organization.service.js';

export const organizationRouter = Router();

organizationRouter.use(authenticateRequest);

organizationRouter.get('/me', (req, res) => {
  res.json({
    data: {
      userId: req.auth!.userId,
      email: req.auth!.email,
      roles: req.auth!.roles,
    },
  });
});

organizationRouter.get(
  '/settings',
  requirePermission('settings', 'view'),
  async (req, res, next) => {
    try {
      const settings = await organizationService.getSettings(req.auth!.organizationId);
      res.json({ data: settings });
    } catch (err) {
      next(err);
    }
  }
);

organizationRouter.patch(
  '/settings',
  requirePermission('settings', 'edit'),
  validateBody(OrganizationSettingsUpdateSchema),
  async (req, res, next) => {
    try {
      const updated = await organizationService.updateSettings(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

organizationRouter.get('/branches', async (req, res, next) => {
  try {
    const branches = await organizationService.listBranches(req.auth!.organizationId);
    res.json({ data: branches });
  } catch (err) {
    next(err);
  }
});

organizationRouter.post(
  '/branches',
  requirePermission('settings', 'manage'),
  validateBody(BranchCreateSchema),
  async (req, res, next) => {
    try {
      const branch = await organizationService.createBranch(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.status(201).json({ data: branch });
    } catch (err) {
      next(err);
    }
  }
);

organizationRouter.get('/species', async (req, res, next) => {
  try {
    const species = await organizationService.listSpecies(req.auth!.organizationId);
    res.json({ data: species });
  } catch (err) {
    next(err);
  }
});

organizationRouter.post(
  '/species',
  requirePermission('settings', 'manage'),
  validateBody(WoodSpeciesCreateSchema),
  async (req, res, next) => {
    try {
      const item = await organizationService.createSpecies(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.status(201).json({ data: item });
    } catch (err) {
      next(err);
    }
  }
);

organizationRouter.get(
  '/roles',
  requirePermission('settings', 'view'),
  async (req, res, next) => {
    try {
      const roles = await organizationService.listRoles(req.auth!.organizationId);
      res.json({ data: roles });
    } catch (err) {
      next(err);
    }
  }
);
