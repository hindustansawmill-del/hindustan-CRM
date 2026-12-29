import {
  calculateRoundLogVolume,
  type GoodsReceiptCreate,
  type PurchaseOrderCreate,
} from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export class PurchasesService {
  async listOrders(organizationId: string, branchId?: string) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('purchase_orders')
      .select('*, suppliers(name, supplier_code), branches(code, name), purchase_order_items(*, wood_species(name, code))')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (branchId) {
      query = query.eq('branch_id', branchId);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'PO_FETCH_FAILED', error.message);
    return data ?? [];
  }

  async createOrder(organizationId: string, actorId: string, payload: PurchaseOrderCreate) {
    const supabase = getSupabaseAdmin();
    const poNumber = `HSM-PO-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

    const itemsTotal = payload.items.reduce(
      (acc, i) => acc + i.expected_volume_cft * i.unit_rate_per_cft,
      0
    );
    const totalAmount =
      itemsTotal +
      payload.transport_cost +
      payload.loading_unloading_cost +
      payload.other_cost;

    const { data: po, error: poErr } = await supabase
      .from('purchase_orders')
      .insert({
        organization_id: organizationId,
        branch_id: payload.branch_id,
        po_number: poNumber,
        supplier_id: payload.supplier_id,
        order_date: payload.order_date ?? new Date().toISOString().slice(0, 10),
        expected_delivery_date: payload.expected_delivery_date ?? null,
        vehicle_number: payload.vehicle_number ?? null,
        driver_name: payload.driver_name ?? null,
        driver_phone: payload.driver_phone ?? null,
        timber_source: payload.timber_source ?? null,
        transport_cost: payload.transport_cost,
        loading_unloading_cost: payload.loading_unloading_cost,
        other_cost: payload.other_cost,
        total_amount: Number(totalAmount.toFixed(2)),
        status: 'pending_approval',
        notes: payload.notes ?? null,
        created_by: actorId,
      })
      .select()
      .single();

    if (poErr || !po) {
      throw new AppError(400, 'PO_CREATE_FAILED', poErr?.message ?? 'Failed to create PO');
    }

    const poItems = payload.items.map((item) => ({
      purchase_order_id: po.id,
      species_id: item.species_id,
      expected_logs_count: item.expected_logs_count,
      expected_volume_cft: item.expected_volume_cft,
      unit_rate_per_cft: item.unit_rate_per_cft,
      line_total: Number((item.expected_volume_cft * item.unit_rate_per_cft).toFixed(2)),
    }));

    const { error: itemsErr } = await supabase.from('purchase_order_items').insert(poItems);
    if (itemsErr) {
      throw new AppError(400, 'PO_ITEMS_FAILED', itemsErr.message);
    }

    await supabase.from('approvals').insert({
      organization_id: organizationId,
      branch_id: payload.branch_id,
      entity_type: 'purchase_order',
      entity_id: po.id,
      requested_amount: po.total_amount,
      requested_by: actorId,
    });

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'purchase_order.created',
      entity_type: 'purchase_orders',
      entity_id: po.id,
      after_state: po,
    });

    return po;
  }

  async approveOrder(organizationId: string, actorId: string, poId: string) {
    const supabase = getSupabaseAdmin();
    const { data: po, error } = await supabase
      .from('purchase_orders')
      .update({
        status: 'approved',
        approved_by: actorId,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', poId)
      .eq('organization_id', organizationId)
      .in('status', ['draft', 'pending_approval'])
      .select()
      .single();

    if (error || !po) {
      throw new AppError(400, 'PO_APPROVE_FAILED', 'Purchase order cannot be approved');
    }

    await supabase
      .from('approvals')
      .update({
        status: 'approved',
        reviewed_by: actorId,
        reviewed_at: new Date().toISOString(),
      })
      .eq('entity_type', 'purchase_order')
      .eq('entity_id', poId)
      .eq('status', 'pending');

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'purchase_order.approved',
      entity_type: 'purchase_orders',
      entity_id: po.id,
    });

    return po;
  }

  async postGoodsReceipt(organizationId: string, actorId: string, payload: GoodsReceiptCreate) {
    const supabase = getSupabaseAdmin();

    // 1. Idempotency guard against duplicate goods receipts & stock additions
    const { data: existingGrn } = await supabase
      .from('goods_receipts')
      .select('id, grn_number')
      .eq('idempotency_key', payload.idempotency_key)
      .maybeSingle();

    if (existingGrn) {
      throw new AppError(
        409,
        'DUPLICATE_GOODS_RECEIPT',
        `Goods receipt already posted (${existingGrn.grn_number})`
      );
    }

    const { data: po, error: poErr } = await supabase
      .from('purchase_orders')
      .select('*')
      .eq('id', payload.purchase_order_id)
      .eq('organization_id', organizationId)
      .single();

    if (poErr || !po) {
      throw new AppError(404, 'PO_NOT_FOUND', 'Purchase order not found');
    }
    if (!['approved', 'partially_received'].includes(po.status)) {
      throw new AppError(400, 'PO_NOT_APPROVED', 'Purchase order must be approved before receiving');
    }

    const ts = String(Date.now()).slice(-5);
    const year = new Date().getFullYear();
    const grnNumber = `HSM-GRN-${year}-${ts}`;
    const batchCode = `HSM-BCH-${year}-${ts}`;

    const { data: grn, error: grnErr } = await supabase
      .from('goods_receipts')
      .insert({
        organization_id: organizationId,
        branch_id: po.branch_id,
        warehouse_id: payload.warehouse_id,
        grn_number: grnNumber,
        purchase_order_id: po.id,
        received_date: payload.received_date ?? new Date().toISOString().slice(0, 10),
        vehicle_number: payload.vehicle_number ?? po.vehicle_number,
        driver_details: payload.driver_details ?? po.driver_name,
        inspection_status: 'posted',
        idempotency_key: payload.idempotency_key,
        notes: payload.notes ?? null,
        received_by: actorId,
      })
      .select()
      .single();

    if (grnErr || !grn) {
      throw new AppError(400, 'GRN_CREATE_FAILED', grnErr?.message ?? 'Failed to post GRN');
    }

    const computedLogs = payload.logs.map((log, idx) => {
      const vol = calculateRoundLogVolume({
        length: log.length_value,
        lengthUnit: log.length_unit,
        girth: log.girth_value,
        crossSectionUnit: log.cross_section_unit,
        method: log.measurement_method,
      });
      return {
        ...log,
        volume_cft: vol.volumeCft,
        formula_version: vol.formulaVersion,
        log_code: `HSM-LOG-${year}-${ts}-${String(idx + 1).padStart(2, '0')}`,
      };
    });

    const totalVolume = computedLogs.reduce((acc, l) => acc + l.volume_cft, 0);

    const { data: batch, error: batchErr } = await supabase
      .from('timber_batches')
      .insert({
        organization_id: organizationId,
        branch_id: po.branch_id,
        batch_code: batchCode,
        supplier_id: po.supplier_id,
        goods_receipt_id: grn.id,
        species_id: computedLogs[0]!.species_id,
        purchase_date: grn.received_date,
        total_logs: computedLogs.length,
        total_volume_cft: Number(totalVolume.toFixed(4)),
      })
      .select()
      .single();

    if (batchErr || !batch) {
      throw new AppError(400, 'BATCH_CREATE_FAILED', batchErr?.message ?? 'Batch creation failed');
    }

    const rawLogsInsert = computedLogs.map((l) => ({
      organization_id: organizationId,
      branch_id: po.branch_id,
      warehouse_id: payload.warehouse_id,
      zone_id: l.zone_id ?? null,
      log_code: l.log_code,
      batch_id: batch.id,
      supplier_id: po.supplier_id,
      species_id: l.species_id,
      source_location: po.timber_source,
      purchase_date: grn.received_date,
      length_value: l.length_value,
      length_unit: l.length_unit,
      girth_value: l.girth_value,
      cross_section_unit: l.cross_section_unit,
      measurement_method: l.measurement_method,
      formula_version: l.formula_version,
      volume_cft: l.volume_cft,
      available_volume_cft: l.volume_cft,
      purchase_cost: l.purchase_cost,
      allocated_transport_cost: l.allocated_transport_cost,
      moisture_content_pct: l.moisture_content_pct ?? null,
      quality_condition: l.quality_condition,
      qr_code_payload: JSON.stringify({ log_code: l.log_code, batch: batchCode }),
      status: 'available',
      created_by: actorId,
    }));

    const { data: insertedLogs, error: logsErr } = await supabase
      .from('raw_logs')
      .insert(rawLogsInsert)
      .select();

    if (logsErr || !insertedLogs) {
      throw new AppError(400, 'RAW_LOGS_INSERT_FAILED', logsErr?.message ?? 'Failed to insert logs');
    }

    const movements = insertedLogs.map((log) => ({
      organization_id: organizationId,
      branch_id: po.branch_id,
      warehouse_id: payload.warehouse_id,
      item_type: 'raw_log',
      raw_log_id: log.id,
      movement_type: 'purchase_receipt',
      quantity_delta: 1,
      volume_cft_delta: log.volume_cft,
      reference_type: 'goods_receipts',
      reference_id: grn.id,
      reason: `GRN ${grnNumber} from PO ${po.po_number}`,
      created_by: actorId,
    }));

    await supabase.from('stock_movements').insert(movements);

    await supabase
      .from('purchase_orders')
      .update({ status: 'received', updated_at: new Date().toISOString() })
      .eq('id', po.id);

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'goods_receipt.posted',
      entity_type: 'goods_receipts',
      entity_id: grn.id,
      after_state: { grn_number: grnNumber, logs_added: insertedLogs.length, total_cft: totalVolume },
    });

    return { grn, batch, logsAdded: insertedLogs.length, totalVolumeCft: totalVolume };
  }
}

export const purchasesService = new PurchasesService();
