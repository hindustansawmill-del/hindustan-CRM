import type {
  BranchCreate,
  OrganizationSettingsUpdate,
  WoodSpeciesCreate,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class OrganizationService {
  async getSettings(organizationId: string) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('organization_settings')
      .select('*')
      .eq('organization_id', organizationId)
      .single();

    if (error || !data) {
      throw new AppError(404, 'SETTINGS_NOT_FOUND', 'Organization settings not found');
    }
    return data;
  }

  async updateSettings(
    organizationId: string,
    actorId: string,
    payload: OrganizationSettingsUpdate
  ) {
    const supabase = getSupabaseAdmin();
    const { data: before } = await supabase
      .from('organization_settings')
      .select('*')
      .eq('organization_id', organizationId)
      .single();

    const { data, error } = await supabase
      .from('organization_settings')
      .update({ ...payload, updated_by: actorId, updated_at: new Date().toISOString() })
      .eq('organization_id', organizationId)
      .select()
      .single();

    if (error || !data) {
      throw new AppError(400, 'SETTINGS_UPDATE_FAILED', error?.message ?? 'Update failed');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'organization_settings.updated',
      entity_type: 'organization_settings',
      entity_id: data.id,
      before_state: before,
      after_state: data,
    });

    return data;
  }

  async listBranches(organizationId: string) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('branches')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_archived', false)
      .order('is_headquarters', { ascending: false });

    if (error) {
      throw new AppError(500, 'BRANCHES_FETCH_FAILED', error.message);
    }
    return data ?? [];
  }

  async createBranch(organizationId: string, actorId: string, payload: BranchCreate) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('branches')
      .insert({ ...payload, organization_id: organizationId })
      .select()
      .single();

    if (error || !data) {
      throw new AppError(400, 'BRANCH_CREATE_FAILED', error?.message ?? 'Failed to create branch');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'branch.created',
      entity_type: 'branches',
      entity_id: data.id,
      after_state: data,
    });

    return data;
  }

  async listSpecies(organizationId: string) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('wood_species')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_archived', false)
      .order('name');

    if (error) {
      throw new AppError(500, 'SPECIES_FETCH_FAILED', error.message);
    }
    return data ?? [];
  }

  async createSpecies(organizationId: string, actorId: string, payload: WoodSpeciesCreate) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('wood_species')
      .insert({ ...payload, organization_id: organizationId })
      .select()
      .single();

    if (error || !data) {
      throw new AppError(400, 'SPECIES_CREATE_FAILED', error?.message ?? 'Failed to create species');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'wood_species.created',
      entity_type: 'wood_species',
      entity_id: data.id,
      after_state: data,
    });

    return data;
  }

  async listRoles(organizationId: string) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('roles')
      .select('id, code, name, description, is_system')
      .eq('organization_id', organizationId)
      .order('name');

    if (error) {
      throw new AppError(500, 'ROLES_FETCH_FAILED', error.message);
    }
    return data ?? [];
  }
}

export const organizationService = new OrganizationService();
