import type { StockAdjustment, WarehouseTransfer } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class InventoryService {
  async listRawLogs(
    organizationId: string,
    filters: { branchId?: string; warehouseId?: string; speciesId?: string; status?: string; q?: string }
  ) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('raw_logs')
      .select('*, wood_species(code, name), warehouses(code, name), suppliers(name), warehouse_zones(code, name)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (filters.warehouseId) query = query.eq('warehouse_id', filters.warehouseId);
    if (filters.speciesId) query = query.eq('species_id', filters.speciesId);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.q && filters.q.trim()) {
      const pattern = `%${filters.q.trim()}%`;
      query = query.or(`log_code.ilike.${pattern},source_location.ilike.${pattern}`);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'RAW_LOGS_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async listProcessedTimber(
    organizationId: string,
    filters: { branchId?: string; speciesId?: string; status?: string; q?: string }
  ) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('finished_timber')
      .select('*, wood_species(code, name), warehouses(code, name), production_orders(work_order_number)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (filters.speciesId) query = query.eq('species_id', filters.speciesId);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.q && filters.q.trim()) {
      query = query.ilike('product_code', `%${filters.q.trim()}%`);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'PROCESSED_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async listMovements(organizationId: string, rawLogId?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('stock_movements')
      .select('*, raw_logs(log_code), warehouses(code, name)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (rawLogId) query = query.eq('raw_log_id', rawLogId);

    const { data, error } = await query;
    if (error) throw new AppError(500, 'MOVEMENTS_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async adjustStock(organizationId: string, actorId: string, payload: StockAdjustment) {
    const supabase = getSupabaseAdmin();
    const { data: log, error: logErr } = await supabase
      .from('raw_logs')
      .select('*')
      .eq('id', payload.raw_log_id)
      .eq('organization_id', organizationId)
      .single();

    if (logErr || !log) {
      throw new AppError(404, 'RAW_LOG_NOT_FOUND', 'Raw log not found');
    }

    const delta =
      payload.adjustment_type === 'adjustment_in'
        ? payload.volume_cft_delta
        : -payload.volume_cft_delta;

    const nextAvailable = Number((Number(log.available_volume_cft) + delta).toFixed(4));
    if (nextAvailable < 0) {
      throw new AppError(400, 'NEGATIVE_STOCK_PROHIBITED', 'Adjustment would result in negative inventory');
    }

    const { data: updated, error: updErr } = await supabase
      .from('raw_logs')
      .update({ available_volume_cft: nextAvailable, updated_at: new Date().toISOString() })
      .eq('id', log.id)
      .select()
      .single();

    if (updErr || !updated) {
      throw new AppError(400, 'ADJUSTMENT_FAILED', updErr?.message ?? 'Adjustment failed');
    }

    // Compensating ledger entry (never overwrite history)
    await supabase.from('stock_movements').insert({
      organization_id: organizationId,
      branch_id: log.branch_id,
      warehouse_id: log.warehouse_id,
      item_type: 'raw_log',
      raw_log_id: log.id,
      movement_type: payload.adjustment_type,
      quantity_delta: 0,
      volume_cft_delta: delta,
      reference_type: 'manual_adjustment',
      reason: payload.reason,
      created_by: actorId,
    });

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'raw_log.adjusted',
      entity_type: 'raw_logs',
      entity_id: log.id,
      before_state: { available_volume_cft: log.available_volume_cft },
      after_state: { available_volume_cft: nextAvailable, reason: payload.reason },
    });

    return updated;
  }

  async transferWarehouse(organizationId: string, actorId: string, payload: WarehouseTransfer) {
    const supabase = getSupabaseAdmin();
    const { data: log } = await supabase
      .from('raw_logs')
      .select('*')
      .eq('id', payload.raw_log_id)
      .eq('organization_id', organizationId)
      .single();

    if (!log) throw new AppError(404, 'RAW_LOG_NOT_FOUND', 'Raw log not found');

    const { data: targetWh } = await supabase
      .from('warehouses')
      .select('id, branch_id, name')
      .eq('id', payload.to_warehouse_id)
      .eq('organization_id', organizationId)
      .single();

    if (!targetWh) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Target warehouse not found');

    const vol = Number(log.available_volume_cft);
    const { data: updated, error: updErr } = await supabase
      .from('raw_logs')
      .update({
        warehouse_id: targetWh.id,
        branch_id: targetWh.branch_id,
        zone_id: payload.to_zone_id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', log.id)
      .select()
      .single();

    if (updErr || !updated) {
      throw new AppError(400, 'TRANSFER_FAILED', updErr?.message ?? 'Transfer failed');
    }

    await supabase.from('stock_movements').insert([
      {
        organization_id: organizationId,
        branch_id: log.branch_id,
        warehouse_id: log.warehouse_id,
        item_type: 'raw_log',
        raw_log_id: log.id,
        movement_type: 'warehouse_transfer_out',
        quantity_delta: -1,
        volume_cft_delta: -vol,
        reference_type: 'warehouse_transfer',
        reason: payload.reason,
        created_by: actorId,
      },
      {
        organization_id: organizationId,
        branch_id: targetWh.branch_id,
        warehouse_id: targetWh.id,
        item_type: 'raw_log',
        raw_log_id: log.id,
        movement_type: 'warehouse_transfer_in',
        quantity_delta: 1,
        volume_cft_delta: vol,
        reference_type: 'warehouse_transfer',
        reason: payload.reason,
        created_by: actorId,
      },
    ]);

    return updated;
  }
}

export const inventoryService = new InventoryService();
