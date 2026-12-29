import type { SupplierCreate } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class SuppliersService {
  async list(organizationId: string, search?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('suppliers')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_archived', false)
      .order('name');

    if (search && search.trim().length > 0) {
      const q = `%${search.trim()}%`;
      query = query.or(`name.ilike.${q},supplier_code.ilike.${q},source_location.ilike.${q}`);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'SUPPLIERS_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async create(organizationId: string, actorId: string, payload: SupplierCreate) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('suppliers')
      .insert({
        ...payload,
        email: payload.email || null,
        organization_id: organizationId,
        created_by: actorId,
      })
      .select()
      .single();

    if (error || !data) {
      throw new AppError(400, 'SUPPLIER_CREATE_FAILED', error?.message ?? 'Failed to create supplier');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'supplier.created',
      entity_type: 'suppliers',
      entity_id: data.id,
      after_state: data,
    });

    return data;
  }

  async archive(organizationId: string, actorId: string, supplierId: string) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('suppliers')
      .update({ is_archived: true, updated_at: new Date().toISOString() })
      .eq('id', supplierId)
      .eq('organization_id', organizationId)
      .select()
      .single();

    if (error || !data) {
      throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'supplier.archived',
      entity_type: 'suppliers',
      entity_id: data.id,
    });

    return data;
  }
}

export const suppliersService = new SuppliersService();
