import type { WarehouseZoneCreate } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class WarehousesService {
  async list(organizationId: string, branchId?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('warehouses')
      .select('*, branches(code, name), warehouse_zones(*)')
      .eq('organization_id', organizationId)
      .eq('is_archived', false)
      .order('name');

    if (branchId) {
      query = query.eq('branch_id', branchId);
    }

    const [whRes, utilRes] = await Promise.all([
      query,
      supabase
        .from('v_warehouse_utilization')
        .select('*')
        .eq('organization_id', organizationId),
    ]);

    if (whRes.error) throw new AppError(500, 'WAREHOUSES_FETCH_FAILED', whRes.error.message);

    const utilMap = new Map(
      (utilRes.data ?? []).map((u) => [u.warehouse_id, Number(u.occupied_cft ?? 0)])
    );

    return (whRes.data ?? []).map((w) => ({
      ...w,
      occupied_cft: utilMap.get(w.id) ?? 0,
    }));
  }

  async createZone(organizationId: string, actorId: string, payload: WarehouseZoneCreate) {
    const supabase = getSupabaseAdmin();

    const { data: wh } = await supabase
      .from('warehouses')
      .select('id')
      .eq('id', payload.warehouse_id)
      .eq('organization_id', organizationId)
      .single();

    if (!wh) {
      throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found in organization');
    }

    const { data, error } = await supabase
      .from('warehouse_zones')
      .insert(payload)
      .select()
      .single();

    if (error || !data) {
      throw new AppError(400, 'ZONE_CREATE_FAILED', error?.message ?? 'Failed to create zone');
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'warehouse_zone.created',
      entity_type: 'warehouse_zones',
      entity_id: data.id,
      after_state: data,
    });

    return data;
  }
}

export const warehousesService = new WarehousesService();
