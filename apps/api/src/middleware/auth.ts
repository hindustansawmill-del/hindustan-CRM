import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { isSupabaseConfigured } from '../config/env.js';
import { AppError } from './errorHandler.js';

export interface AuthContext {
  userId: string;
  email: string;
  organizationId: string;
  defaultBranchId: string | null;
  roles: string[];
  permissions: Set<string>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export async function authenticateRequest(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header');
    }

    if (!isSupabaseConfigured) {
      throw new AppError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase authentication is not configured on the API server'
      );
    }

    const token = authHeader.slice(7).trim();
    const supabase = getSupabaseAdmin();
    const { data: userResult, error: userError } = await supabase.auth.getUser(token);

    if (userError || !userResult.user) {
      throw new AppError(401, 'INVALID_TOKEN', 'Session token is invalid or expired');
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, organization_id, default_branch_id, email, is_active')
      .eq('id', userResult.user.id)
      .single();

    if (profileError || !profile) {
      throw new AppError(403, 'PROFILE_NOT_FOUND', 'User profile is not provisioned');
    }

    if (!profile.is_active) {
      throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'Your account has been deactivated');
    }

    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('roles(code, role_permissions(permissions(module, action)))')
      .eq('user_id', profile.id);

    const roles: string[] = [];
    const permissions = new Set<string>();

    for (const row of roleRows ?? []) {
      const roleObj = (row as { roles?: { code?: string; role_permissions?: Array<{ permissions?: { module: string; action: string } }> } }).roles;
      if (!roleObj?.code) continue;
      roles.push(roleObj.code);
      if (roleObj.code === 'super_admin' || roleObj.code === 'owner') {
        permissions.add('*:*');
      }
      for (const rp of roleObj.role_permissions ?? []) {
        if (rp.permissions) {
          permissions.add(`${rp.permissions.module}:${rp.permissions.action}`);
        }
      }
    }

    req.auth = {
      userId: profile.id,
      email: profile.email,
      organizationId: profile.organization_id,
      defaultBranchId: profile.default_branch_id,
      roles,
      permissions,
    };

    next();
  } catch (err) {
    next(err);
  }
}
