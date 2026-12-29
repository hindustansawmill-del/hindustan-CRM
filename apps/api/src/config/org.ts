import { AppError } from '../middleware/errorHandler.js';
import { getSupabaseAdmin } from './supabase.js';

let cachedOrgId: string | null = null;
let cachedBranchByOrg = new Map<string, string>();

/**
 * Resolves the active organization ID without hardcoding a UUID.
 * Checks DEFAULT_ORGANIZATION_ID env var first, otherwise queries the first organization row.
 */
export async function resolveDefaultOrgId(): Promise<string> {
  const fromEnv = process.env.DEFAULT_ORGANIZATION_ID?.trim();
  if (fromEnv) return fromEnv;
  if (cachedOrgId) return cachedOrgId;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('organizations')
    .select('id')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !data?.id) {
    throw new AppError(
      503,
      'ORG_NOT_CONFIGURED',
      'No organization found in database. Set DEFAULT_ORGANIZATION_ID or create an organization.'
    );
  }

  const resolvedId: string = data.id;
  cachedOrgId = resolvedId;
  return resolvedId;
}

/**
 * Resolves the default branch ID for an organization (HQ first, then earliest created).
 * Checks DEFAULT_BRANCH_ID env var first.
 */
export async function resolveDefaultBranchId(organizationId: string): Promise<string> {
  const fromEnv = process.env.DEFAULT_BRANCH_ID?.trim();
  if (fromEnv) return fromEnv;

  const cached = cachedBranchByOrg.get(organizationId);
  if (cached) return cached;

  const supabase = getSupabaseAdmin();
  const { data: hq } = await supabase
    .from('branches')
    .select('id')
    .eq('organization_id', organizationId)
    .eq('is_headquarters', true)
    .limit(1)
    .maybeSingle();

  if (hq?.id) {
    cachedBranchByOrg.set(organizationId, hq.id);
    return hq.id;
  }

  const { data: first, error } = await supabase
    .from('branches')
    .select('id')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !first?.id) {
    throw new AppError(
      503,
      'BRANCH_NOT_CONFIGURED',
      'No branch found for organization. Set DEFAULT_BRANCH_ID or create a branch.'
    );
  }

  cachedBranchByOrg.set(organizationId, first.id);
  return first.id;
}
