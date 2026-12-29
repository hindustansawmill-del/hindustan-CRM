import type { NextFunction, Request, Response } from 'express';
import { hasPermission, type ErpModule, type PermissionAction } from '@hindustan-erp/shared';
import { AppError } from './errorHandler.js';

export function requirePermission(module: ErpModule, action: PermissionAction) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    if (!hasPermission(req.auth.permissions, module, action)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Missing required permission: ${module}:${action}`
        )
      );
      return;
    }

    next();
  };
}
