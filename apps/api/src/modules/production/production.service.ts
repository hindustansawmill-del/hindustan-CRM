import type {
  ProductionComplete,
  ProductionOrderCreate,
  ProductionStageTransition,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class ProductionService {
  async listOrders(organizationId: string, branchId?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('production_orders')
      .select(
        '*, wood_species(code, name), machinery(machine_code, name), production_inputs(raw_log_id, consumed_volume_cft, raw_logs(log_code, total_landed_cost)), production_outputs(*)'
      )
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (branchId) query = query.eq('branch_id', branchId);

    const { data, error } = await query;
    if (error) throw new AppError(500, 'PRODUCTION_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async createOrder(organizationId: string, actorId: string, payload: ProductionOrderCreate) {
    const supabase = getSupabaseAdmin();

    // Verify all selected raw logs are available (prevent duplicate allocation/consumption)
    const { data: logs, error: logsErr } = await supabase
      .from('raw_logs')
      .select('id, log_code, available_volume_cft, status')
      .eq('organization_id', organizationId)
      .in('id', payload.raw_log_ids);

    if (logsErr || !logs || logs.length !== payload.raw_log_ids.length) {
      throw new AppError(400, 'INVALID_RAW_LOGS', 'One or more selected raw logs were not found');
    }

    const unavailable = logs.filter((l) => l.status !== 'available' || Number(l.available_volume_cft) <= 0);
    if (unavailable.length > 0) {
      throw new AppError(
        409,
        'LOGS_NOT_AVAILABLE',
        `Logs already allocated or unavailable: ${unavailable.map((u) => u.log_code).join(', ')}`
      );
    }

    const totalInputCft = logs.reduce((acc, l) => acc + Number(l.available_volume_cft), 0);
    const woNumber = `HSM-WO-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

    const { data: wo, error: woErr } = await supabase
      .from('production_orders')
      .insert({
        organization_id: organizationId,
        branch_id: payload.branch_id,
        work_order_number: woNumber,
        species_id: payload.species_id,
        assigned_machine_id: payload.assigned_machine_id ?? null,
        supervisor_id: actorId,
        priority: payload.priority,
        current_stage: 'Raw Timber Received',
        total_input_volume_cft: Number(totalInputCft.toFixed(4)),
        scheduled_start_date: payload.scheduled_start_date ?? new Date().toISOString().slice(0, 10),
        expected_completion_date: payload.expected_completion_date ?? null,
        status: 'planned',
        notes: payload.notes ?? null,
        created_by: actorId,
      })
      .select()
      .single();

    if (woErr || !wo) {
      throw new AppError(400, 'WO_CREATE_FAILED', woErr?.message ?? 'Failed to create work order');
    }

    // Lock raw logs to this work order
    await supabase
      .from('raw_logs')
      .update({ status: 'allocated_to_production', updated_at: new Date().toISOString() })
      .in('id', payload.raw_log_ids);

    await supabase.from('production_inputs').insert(
      logs.map((l) => ({
        production_order_id: wo.id,
        raw_log_id: l.id,
        consumed_volume_cft: Number(l.available_volume_cft),
      }))
    );

    await supabase.from('production_stage_history').insert({
      production_order_id: wo.id,
      from_stage: null,
      to_stage: 'Raw Timber Received',
      changed_by: actorId,
      notes: 'Work order created and raw logs allocated',
    });

    return wo;
  }

  async transitionStage(
    organizationId: string,
    actorId: string,
    woId: string,
    payload: ProductionStageTransition
  ) {
    const supabase = getSupabaseAdmin();
    const { data: wo } = await supabase
      .from('production_orders')
      .select('id, current_stage, status, actual_start_date')
      .eq('id', woId)
      .eq('organization_id', organizationId)
      .single();

    if (!wo) throw new AppError(404, 'WO_NOT_FOUND', 'Work order not found');
    if (wo.status === 'completed' || wo.status === 'cancelled') {
      throw new AppError(400, 'WO_CLOSED', 'Cannot change stage of a completed or cancelled work order');
    }

    const { data: updated, error } = await supabase
      .from('production_orders')
      .update({
        current_stage: payload.to_stage,
        status: 'in_progress',
        actual_start_date: wo.actual_start_date ?? new Date().toISOString().slice(0, 10),
        updated_at: new Date().toISOString(),
      })
      .eq('id', woId)
      .select()
      .single();

    if (error || !updated) {
      throw new AppError(400, 'STAGE_TRANSITION_FAILED', error?.message ?? 'Stage update failed');
    }

    await supabase.from('production_stage_history').insert({
      production_order_id: woId,
      from_stage: wo.current_stage,
      to_stage: payload.to_stage,
      changed_by: actorId,
      notes: payload.notes ?? null,
    });

    return updated;
  }

  async completeOrder(
    organizationId: string,
    actorId: string,
    woId: string,
    payload: ProductionComplete
  ) {
    const supabase = getSupabaseAdmin();

    const { data: wo } = await supabase
      .from('production_orders')
      .select('*, production_inputs(raw_log_id, consumed_volume_cft, raw_logs(id, branch_id, warehouse_id, total_landed_cost))')
      .eq('id', woId)
      .eq('organization_id', organizationId)
      .single();

    if (!wo) throw new AppError(404, 'WO_NOT_FOUND', 'Work order not found');
    if (wo.status === 'completed') {
      throw new AppError(409, 'WO_ALREADY_COMPLETED', 'Work order already completed; duplicate consumption prevented');
    }

    const inputs = (wo.production_inputs ?? []) as Array<{
      raw_log_id: string;
      consumed_volume_cft: number;
      raw_logs: { id: string; branch_id: string; warehouse_id: string; total_landed_cost: number };
    }>;

    const inputCft = Number(wo.total_input_volume_cft) || 1;
    const usableOutputCft = payload.finished_volume_cft + payload.reusable_offcuts_cft;
    const recoveryPct = Number(((usableOutputCft / inputCft) * 100).toFixed(2));

    const totalRawCost = inputs.reduce(
      (acc, i) => acc + Number(i.raw_logs?.total_landed_cost ?? 0),
      0
    );
    const totalBatchCost = totalRawCost + payload.processing_cost + payload.labour_cost;
    const unitCostPerCft = Number((totalBatchCost / payload.finished_volume_cft).toFixed(2));

    // 1. Mark raw logs as processed and deduct available volume + post stock movements
    const rawLogIds = inputs.map((i) => i.raw_log_id);
    if (rawLogIds.length > 0) {
      await supabase
        .from('raw_logs')
        .update({
          available_volume_cft: 0,
          status: 'processed',
          updated_at: new Date().toISOString(),
        })
        .in('id', rawLogIds);

      await supabase.from('stock_movements').insert(
        inputs.map((i) => ({
          organization_id: organizationId,
          branch_id: i.raw_logs.branch_id,
          warehouse_id: i.raw_logs.warehouse_id,
          item_type: 'raw_log',
          raw_log_id: i.raw_log_id,
          movement_type: 'production_consumption',
          quantity_delta: -1,
          volume_cft_delta: -Number(i.consumed_volume_cft),
          reference_type: 'production_orders',
          reference_id: wo.id,
          reason: `Consumed in ${wo.work_order_number}`,
          created_by: actorId,
        }))
      );
    }

    // 2. Record production outputs
    const outputsToInsert = [
      {
        production_order_id: wo.id,
        output_type: 'finished_timber',
        species_id: wo.species_id,
        length_ft: payload.length_ft,
        width_in: payload.width_in,
        thickness_in: payload.thickness_in,
        pieces_count: payload.pieces_count,
        volume_cft: payload.finished_volume_cft,
      },
      ...(payload.reusable_offcuts_cft > 0
        ? [
            {
              production_order_id: wo.id,
              output_type: 'reusable_offcut',
              species_id: wo.species_id,
              pieces_count: 0,
              volume_cft: payload.reusable_offcuts_cft,
            },
          ]
        : []),
      ...(payload.sawdust_cft > 0
        ? [
            {
              production_order_id: wo.id,
              output_type: 'sawdust',
              species_id: wo.species_id,
              pieces_count: 0,
              volume_cft: payload.sawdust_cft,
            },
          ]
        : []),
      ...(payload.scrap_cft > 0
        ? [
            {
              production_order_id: wo.id,
              output_type: 'scrap',
              species_id: wo.species_id,
              pieces_count: 0,
              volume_cft: payload.scrap_cft,
            },
          ]
        : []),
    ];

    await supabase.from('production_outputs').insert(outputsToInsert);

    // 3. Create finished_timber stock with source_raw_log_ids traceability
    const productCode = `HSM-FIN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    const { data: finished, error: finErr } = await supabase
      .from('finished_timber')
      .insert({
        organization_id: organizationId,
        branch_id: wo.branch_id,
        warehouse_id: payload.warehouse_id,
        product_code: productCode,
        production_order_id: wo.id,
        source_raw_log_ids: rawLogIds,
        species_id: wo.species_id,
        length_ft: payload.length_ft,
        width_in: payload.width_in,
        thickness_in: payload.thickness_in,
        quantity_pieces: payload.pieces_count,
        volume_cft: payload.finished_volume_cft,
        moisture_content_pct: payload.moisture_content_pct ?? null,
        unit_cost_per_cft: unitCostPerCft,
        selling_price_per_cft: payload.selling_price_per_cft,
        status: 'available',
      })
      .select()
      .single();

    if (finErr || !finished) {
      throw new AppError(400, 'FINISHED_CREATE_FAILED', finErr?.message ?? 'Failed to create finished stock');
    }

    await supabase.from('stock_movements').insert({
      organization_id: organizationId,
      branch_id: wo.branch_id,
      warehouse_id: payload.warehouse_id,
      item_type: 'finished_timber',
      finished_timber_id: finished.id,
      movement_type: 'production_output',
      quantity_delta: payload.pieces_count,
      volume_cft_delta: payload.finished_volume_cft,
      reference_type: 'production_orders',
      reference_id: wo.id,
      reason: `Produced from ${wo.work_order_number}`,
      created_by: actorId,
    });

    // 4. Mark work order completed
    const { data: completedWo } = await supabase
      .from('production_orders')
      .update({
        current_stage: 'Storage',
        status: 'completed',
        total_output_volume_cft: usableOutputCft,
        recovery_percentage: recoveryPct,
        processing_cost: payload.processing_cost,
        labour_cost: payload.labour_cost,
        actual_completion_date: new Date().toISOString().slice(0, 10),
        updated_at: new Date().toISOString(),
      })
      .eq('id', wo.id)
      .select()
      .single();

    await supabase.from('production_stage_history').insert({
      production_order_id: wo.id,
      from_stage: wo.current_stage,
      to_stage: 'Storage',
      changed_by: actorId,
      notes: `Completed with ${recoveryPct}% recovery`,
    });

    return { workOrder: completedWo, finishedTimber: finished, recoveryPercentage: recoveryPct };
  }
}

export const productionService = new ProductionService();
