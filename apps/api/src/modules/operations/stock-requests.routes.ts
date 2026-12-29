import { Router } from 'express';
import { z } from 'zod';
import { roundTo } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';

export const stockRequestsRouter = Router();

stockRequestsRouter.use(authenticateRequest);

const CreateStockRequestSchema = z.object({
  branch_id: z.string().uuid(),
  species_id: z.string().uuid(),
  requested_volume_cft: z.number().positive(),
  required_by_date: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

const DecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

function canViewGoods(roles: string[], permissions: Set<string>): boolean {
  return (
    roles.includes('general_manager') ||
    roles.includes('owner') ||
    roles.includes('super_admin') ||
    permissions.has('*:*') ||
    permissions.has('raw_inventory:view') ||
    permissions.has('purchases:view')
  );
}

function canCreateStockRequest(roles: string[], permissions: Set<string>): boolean {
  return (
    roles.includes('general_manager') ||
    roles.includes('owner') ||
    roles.includes('super_admin') ||
    permissions.has('*:*') ||
    permissions.has('purchases:create')
  );
}

function canApproveStockRequest(roles: string[], permissions: Set<string>): boolean {
  return (
    roles.includes('owner') ||
    roles.includes('super_admin') ||
    permissions.has('*:*') ||
    permissions.has('purchases:approve')
  );
}

stockRequestsRouter.get('/overview', async (req, res, next) => {
  try {
    if (!canViewGoods(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to view goods and stock requests');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const branchId = typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
      ? req.query.branchId
      : undefined;

    let rawQuery = supabase
      .from('raw_logs')
      .select(
        'id, log_code, status, volume_cft, length_ft, diameter_in, wood_grade, created_at, wood_species(name, code), warehouses(name)'
      )
      .eq('organization_id', orgId)
      .eq('is_demo', false)
      .order('created_at', { ascending: false })
      .limit(100);
    if (branchId) rawQuery = rawQuery.eq('branch_id', branchId);

    let procQuery = supabase
      .from('finished_timber')
      .select(
        'id, product_code, status, quantity, total_volume_cft, length_ft, width_in, thickness_in, wood_grade, created_at, wood_species(name, code), warehouses(name)'
      )
      .eq('organization_id', orgId)
      .eq('is_demo', false)
      .order('created_at', { ascending: false })
      .limit(100);
    if (branchId) procQuery = procQuery.eq('branch_id', branchId);

    let reqQuery = supabase
      .from('purchase_requests')
      .select(
        'id, request_number, requested_volume_cft, required_by_date, status, notes, created_at, wood_species(name, code), branches(name, code), profiles:requested_by(full_name, email)'
      )
      .eq('organization_id', orgId)
      .eq('is_demo', false)
      .order('created_at', { ascending: false })
      .limit(100);
    if (branchId) reqQuery = reqQuery.eq('branch_id', branchId);

    const [rawRes, procRes, reqRes, speciesRes, branchesRes] = await Promise.all([
      rawQuery,
      procQuery,
      reqQuery,
      supabase
        .from('wood_species')
        .select('id, name, code')
        .eq('organization_id', orgId)
        .eq('is_archived', false)
        .order('name'),
      supabase
        .from('branches')
        .select('id, name, code')
        .eq('organization_id', orgId)
        .eq('is_active', true)
        .order('name'),
    ]);

    if (rawRes.error) throw rawRes.error;
    if (procRes.error) throw procRes.error;
    if (reqRes.error) throw reqRes.error;

    const rawLogs = rawRes.data ?? [];
    const processedTimber = procRes.data ?? [];
    const requests = reqRes.data ?? [];

    const rawAvailableCft = rawLogs
      .filter((r) => r.status === 'available' || r.status === 'reserved')
      .reduce((acc, r) => acc + Number(r.volume_cft ?? 0), 0);

    const processedAvailableCft = processedTimber
      .filter((p) => p.status === 'available' || p.status === 'reserved')
      .reduce((acc, p) => acc + Number(p.total_volume_cft ?? 0), 0);

    const pendingRequestsCount = requests.filter((r) => r.status === 'pending').length;

    res.json({
      data: {
        summary: {
          rawLogsCount: rawLogs.length,
          rawAvailableCft,
          processedCount: processedTimber.length,
          processedAvailableCft,
          pendingRequestsCount,
        },
        rawLogs,
        processedTimber,
        requests,
        species: speciesRes.data ?? [],
        branches: branchesRes.data ?? [],
      },
    });
  } catch (err) {
    next(err);
  }
});

stockRequestsRouter.post(
  '/',
  validateBody(CreateStockRequestSchema),
  async (req, res, next) => {
    try {
      if (!canCreateStockRequest(req.auth!.roles, req.auth!.permissions)) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to request stock orders');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const body = req.body as z.infer<typeof CreateStockRequestSchema>;
      const requestNumber = `SR-${Date.now().toString().slice(-6)}`;

      const { data, error } = await supabase
        .from('purchase_requests')
        .insert({
          organization_id: orgId,
          branch_id: body.branch_id,
          request_number: requestNumber,
          requested_by: req.auth!.userId,
          species_id: body.species_id,
          requested_volume_cft: body.requested_volume_cft,
          required_by_date: body.required_by_date || null,
          status: 'pending',
          notes: body.notes?.trim() || null,
          is_demo: false,
        })
        .select('*')
        .single();

      if (error || !data) {
        throw new AppError(500, 'STOCK_REQUEST_FAILED', error?.message ?? 'Failed to create stock request');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: 'stock_request.created',
        entity_type: 'purchase_requests',
        entity_id: data.id,
        after_state: data,
      });

      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

stockRequestsRouter.post(
  '/:id/decision',
  validateBody(DecisionSchema),
  async (req, res, next) => {
    try {
      if (!canApproveStockRequest(req.auth!.roles, req.auth!.permissions)) {
        throw new AppError(403, 'FORBIDDEN', 'Only Owner or Super Admin can approve stock requests');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const id = String(req.params.id);
      const { decision } = req.body as z.infer<typeof DecisionSchema>;

      const { data, error } = await supabase
        .from('purchase_requests')
        .update({ status: decision })
        .eq('organization_id', orgId)
        .eq('id', id)
        .select('*')
        .single();

      if (error || !data) {
        throw new AppError(404, 'NOT_FOUND', 'Stock request not found');
      }

      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        actor_id: req.auth!.userId,
        action: `stock_request.${decision}`,
        entity_type: 'purchase_requests',
        entity_id: data.id,
        after_state: { status: decision },
      });

      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// YARD INVENTORY & REAL CALCY TIMBER FLOW (GM / Owner / Super Admin)
// ============================================================================

const InventoryCategorySchema = z.enum([
  'raw_logs',
  'sawn_timber',
  'plywood',
  'ready_board',
  'other',
]);
const InventoryUnitSchema = z.enum(['CFT', 'CBM', 'PCS', 'SQFT']);

const CreateInventoryItemSchema = z.object({
  item_name: z.string().trim().min(1).max(160),
  category: InventoryCategorySchema.default('sawn_timber'),
  unit: InventoryUnitSchema.default('CFT'),
  branch_id: z.string().uuid().optional().nullable(),
  current_qty: z.number().min(0).default(0),
  reorder_level: z.number().min(0).default(0),
  notes: z.string().max(1000).optional().nullable(),
});

const UpdateInventoryItemSchema = z.object({
  item_name: z.string().trim().min(1).max(160).optional(),
  category: InventoryCategorySchema.optional(),
  unit: InventoryUnitSchema.optional(),
  branch_id: z.string().uuid().optional().nullable(),
  reorder_level: z.number().min(0).optional(),
  notes: z.string().max(1000).optional().nullable(),
});

const AdjustInventorySchema = z.object({
  movement_type: z.enum(['in', 'out', 'adjustment', 'opening']),
  quantity: z.number().min(0),
  reference_no: z.string().max(120).optional().nullable(),
  reason: z.string().max(500).optional().nullable(),
});

function cleanSpeciesName(rawName: string): string {
  return rawName
    .replace(/\s*\((?:Above|Upto|Below)\s+[^)]+\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyCalcyItem(
  itemName: string,
  sku: string,
  logType: string | null | undefined,
  rawUnit: string,
  cftVal: number | null
): { category: z.infer<typeof InventoryCategorySchema>; unit: z.infer<typeof InventoryUnitSchema> } {
  if (/plywood/i.test(itemName)) return { category: 'plywood', unit: 'PCS' };
  if (/ready\s*board|k\s*board/i.test(itemName)) return { category: 'ready_board', unit: 'PCS' };
  const isRound = logType === 'round' || /^LOG-/i.test(sku) || /\((?:Above|Upto|Below)\s+\d+/i.test(itemName);
  if (isRound) return { category: 'raw_logs', unit: rawUnit.toLowerCase() === 'cbm' ? 'CBM' : 'CFT' };
  if (cftVal !== null && cftVal > 0) return { category: 'sawn_timber', unit: 'CFT' };
  if (rawUnit.toLowerCase() === 'pcs') return { category: 'sawn_timber', unit: 'PCS' };
  if (rawUnit.toLowerCase() === 'sqft') return { category: 'sawn_timber', unit: 'SQFT' };
  return { category: 'sawn_timber', unit: 'CFT' };
}

function computeCalcyFlow(collections: Array<Record<string, any>>) {
  interface FlowRow {
    key: string;
    item_name: string;
    category: z.infer<typeof InventoryCategorySchema>;
    unit: z.infer<typeof InventoryUnitSchema>;
    purchasedQty: number;
    soldQty: number;
    dispatchedQty: number;
    pendingCutQty: number;
    enquiryQty: number;
    sheetCount: number;
  }

  const flowMap = new Map<string, FlowRow>();
  const recentPurchases: Array<Record<string, unknown>> = [];
  const measurementSheets: Array<Record<string, unknown>> = [];
  let calcySalesCft = 0;
  let calcyPurchaseCft = 0;

  for (const col of collections) {
    const voucherType = String(col.voucher_type ?? 'sales');
    const sheetMode = String(col.sheet_mode ?? 'billing');
    const invoiceStatus = String(col.invoice_status ?? 'confirmed');
    const executionStatus = String(col.execution_status ?? 'queued');
    const items = Array.isArray(col.invoice_items_json) ? col.invoice_items_json : [];

    let sheetCft = 0;
    let sheetPcs = 0;
    const itemNames: string[] = [];

    for (const it of items) {
      const rawName = String(it?.name || '').trim();
      if (!rawName || rawName === '—') continue;
      const baseName = cleanSpeciesName(rawName);
      if (!baseName) continue;

      const cftNum = it?.cft !== null && it?.cft !== undefined && Number(it.cft) > 0 ? Number(it.cft) : null;
      const rawUnit = String(it?.unit || 'cft').trim();
      const { category, unit } = classifyCalcyItem(baseName, String(it?.sku || ''), col.log_type, rawUnit, cftNum);
      const qty =
        unit === 'CFT'
          ? cftNum ?? (rawUnit.toLowerCase() === 'cft' ? Number(it?.qty || 0) : 0)
          : unit === 'CBM'
            ? Number(it?.qty || 0)
            : Number(it?.pieces || it?.qty || 0);

      if (qty <= 0) continue;
      if (unit === 'CFT') sheetCft = roundTo(sheetCft + qty, 2);
      if (unit === 'PCS') sheetPcs += qty;
      if (!itemNames.includes(baseName)) itemNames.push(baseName);

      if (sheetMode !== 'billing') continue;

      const key = `${baseName.toLowerCase()}::${category}::${unit}`;
      const row = flowMap.get(key) ?? {
        key,
        item_name: baseName,
        category,
        unit,
        purchasedQty: 0,
        soldQty: 0,
        dispatchedQty: 0,
        pendingCutQty: 0,
        enquiryQty: 0,
        sheetCount: 0,
      };

      row.sheetCount += 1;
      if (voucherType === 'purchase') {
        row.purchasedQty = roundTo(row.purchasedQty + qty, 2);
        if (unit === 'CFT') calcyPurchaseCft = roundTo(calcyPurchaseCft + qty, 2);
      } else if (invoiceStatus === 'confirmed') {
        row.soldQty = roundTo(row.soldQty + qty, 2);
        if (unit === 'CFT') calcySalesCft = roundTo(calcySalesCft + qty, 2);
        if (executionStatus === 'dispatched') {
          row.dispatchedQty = roundTo(row.dispatchedQty + qty, 2);
        } else {
          row.pendingCutQty = roundTo(row.pendingCutQty + qty, 2);
        }
      } else {
        row.enquiryQty = roundTo(row.enquiryQty + qty, 2);
      }

      flowMap.set(key, row);
    }

    if (voucherType === 'purchase') {
      recentPurchases.push({
        id: col.id,
        external_order_id: col.external_order_id,
        customer_name: col.customer_name,
        confirmed_at: col.confirmed_at,
        order_summary: col.order_summary,
        log_type: col.log_type ?? 'cut',
        is_imported: Boolean(col.is_imported),
        boe_no: col.boe_no ?? null,
        container_no: col.container_no ?? null,
        vehicle_no: col.vehicle_no ?? null,
        invoice_url: col.invoice_url ?? null,
        total_cft: sheetCft,
        total_pcs: sheetPcs,
        items_label: itemNames.join(', '),
      });
    }

    if (sheetMode === 'measurement') {
      measurementSheets.push({
        id: col.id,
        external_order_id: col.external_order_id,
        customer_name: col.customer_name,
        confirmed_at: col.confirmed_at,
        order_summary: col.order_summary,
        log_type: col.log_type ?? 'cut',
        is_imported: Boolean(col.is_imported),
        boe_no: col.boe_no ?? null,
        vehicle_no: col.vehicle_no ?? null,
        permit_meta: col.permit_meta ?? null,
        invoice_url: col.invoice_url ?? null,
        total_cft: sheetCft,
        total_pcs: sheetPcs,
        items_label: itemNames.join(', '),
      });
    }
  }

  const calcyFlow = Array.from(flowMap.values()).sort(
    (a, b) => b.soldQty + b.purchasedQty - (a.soldQty + a.purchasedQty)
  );

  return {
    calcyFlow,
    recentPurchases,
    measurementSheets,
    calcySalesCft,
    calcyPurchaseCft,
  };
}

stockRequestsRouter.get('/inventory', async (req, res, next) => {
  try {
    if (!canViewGoods(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to view yard inventory');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const branchId =
      typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
        ? req.query.branchId
        : undefined;

    let itemQuery = supabase
      .from('yard_inventory_items')
      .select('*, branches(name, code), profiles:updated_by(full_name, email)')
      .eq('organization_id', orgId)
      .order('item_name', { ascending: true });
    if (branchId) itemQuery = itemQuery.eq('branch_id', branchId);

    const [itemsRes, movRes, colRes] = await Promise.all([
      itemQuery,
      supabase
        .from('yard_stock_movements')
        .select(
          '*, yard_inventory_items(item_name, category, unit), profiles:logged_by(full_name, email)'
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('salesperson_collections')
        .select(
          'id, external_order_id, customer_name, voucher_type, sheet_mode, log_type, invoice_status, execution_status, order_summary, invoice_items_json, is_imported, boe_no, container_no, vehicle_no, permit_meta, invoice_url, confirmed_at'
        )
        .eq('organization_id', orgId)
        .order('confirmed_at', { ascending: false }),
    ]);

    if (itemsRes.error) throw new AppError(500, 'INVENTORY_FETCH_FAILED', itemsRes.error.message);
    if (movRes.error) throw new AppError(500, 'MOVEMENTS_FETCH_FAILED', movRes.error.message);
    if (colRes.error) throw new AppError(500, 'CALCY_FLOW_FETCH_FAILED', colRes.error.message);

    const { calcyFlow, recentPurchases, measurementSheets, calcySalesCft, calcyPurchaseCft } =
      computeCalcyFlow(colRes.data ?? []);

    const flowByKey = new Map(calcyFlow.map((f) => [f.key, f]));

    const items = (itemsRes.data ?? []).map((it) => {
      const key = `${String(it.item_name).trim().toLowerCase()}::${it.category}::${it.unit}`;
      const flow = flowByKey.get(key) ?? null;
      const qty = Number(it.current_qty ?? 0);
      const reorder = Number(it.reorder_level ?? 0);
      return {
        ...it,
        current_qty: qty,
        reorder_level: reorder,
        low_stock: reorder > 0 && qty <= reorder,
        calcy_purchased_qty: flow?.purchasedQty ?? 0,
        calcy_sold_qty: flow?.soldQty ?? 0,
        calcy_pending_cut_qty: flow?.pendingCutQty ?? 0,
      };
    });

    const totalCftInStock = roundTo(
      items.filter((i) => i.unit === 'CFT').reduce((s, i) => s + i.current_qty, 0),
      2
    );
    const totalPcsInStock = roundTo(
      items.filter((i) => i.unit === 'PCS').reduce((s, i) => s + i.current_qty, 0),
      0
    );
    const lowStockCount = items.filter((i) => i.low_stock).length;

    res.json({
      data: {
        summary: {
          totalItems: items.length,
          totalCftInStock,
          totalPcsInStock,
          lowStockCount,
          calcySalesCft,
          calcyPurchaseCft,
          purchasesCount: recentPurchases.length,
          measurementSheetsCount: measurementSheets.length,
        },
        items,
        calcyFlow,
        recentPurchases,
        measurementSheets,
        movements: movRes.data ?? [],
      },
    });
  } catch (err) {
    next(err);
  }
});

stockRequestsRouter.post(
  '/inventory',
  validateBody(CreateInventoryItemSchema),
  async (req, res, next) => {
    try {
      if (!canCreateStockRequest(req.auth!.roles, req.auth!.permissions)) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to add inventory items');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const body = req.body as z.infer<typeof CreateInventoryItemSchema>;
      const qty = roundTo(body.current_qty, 4);

      const { data: item, error } = await supabase
        .from('yard_inventory_items')
        .insert({
          organization_id: orgId,
          branch_id: body.branch_id || null,
          item_name: body.item_name.trim(),
          category: body.category,
          unit: body.unit,
          current_qty: qty,
          reorder_level: roundTo(body.reorder_level, 4),
          notes: body.notes?.trim() || null,
          updated_by: req.auth!.userId,
        })
        .select('*')
        .single();

      if (error || !item) {
        if (error?.code === '23505') {
          throw new AppError(
            409,
            'DUPLICATE_ITEM',
            `"${body.item_name}" already exists in this category & unit. Use Stock In/Out to adjust it.`
          );
        }
        throw new AppError(500, 'INVENTORY_CREATE_FAILED', error?.message ?? 'Failed to add item');
      }

      if (qty > 0) {
        await supabase.from('yard_stock_movements').insert({
          organization_id: orgId,
          inventory_item_id: item.id,
          movement_type: 'opening',
          qty_change: qty,
          previous_qty: 0,
          new_qty: qty,
          reason: 'Opening stock added',
          logged_by: req.auth!.userId,
        });
      }

      res.status(201).json({ data: item });
    } catch (err) {
      next(err);
    }
  }
);

stockRequestsRouter.post(
  '/inventory/import-from-calcy',
  async (req, res, next) => {
    try {
      if (!canCreateStockRequest(req.auth!.roles, req.auth!.permissions)) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to import inventory species');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;

      const [colRes, existingRes] = await Promise.all([
        supabase
          .from('salesperson_collections')
          .select('voucher_type, sheet_mode, log_type, invoice_status, execution_status, invoice_items_json')
          .eq('organization_id', orgId),
        supabase
          .from('yard_inventory_items')
          .select('item_name, category, unit')
          .eq('organization_id', orgId),
      ]);

      if (colRes.error) throw new AppError(500, 'CALCY_FETCH_FAILED', colRes.error.message);
      const { calcyFlow } = computeCalcyFlow(colRes.data ?? []);

      const existingKeys = new Set(
        (existingRes.data ?? []).map(
          (i) => `${String(i.item_name).trim().toLowerCase()}::${i.category}::${i.unit}`
        )
      );

      const toInsert = calcyFlow
        .filter((f) => !existingKeys.has(f.key))
        .map((f) => ({
          organization_id: orgId,
          item_name: f.item_name,
          category: f.category,
          unit: f.unit,
          current_qty: 0,
          reorder_level: 0,
          notes: 'Imported from Calcy species list — set opening stock qty',
          updated_by: req.auth!.userId,
        }));

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('yard_inventory_items').insert(toInsert);
        if (insErr) throw new AppError(500, 'IMPORT_FAILED', insErr.message);
      }

      res.json({ data: { importedCount: toInsert.length, totalCalcySpecies: calcyFlow.length } });
    } catch (err) {
      next(err);
    }
  }
);

stockRequestsRouter.patch(
  '/inventory/:id',
  validateBody(UpdateInventoryItemSchema),
  async (req, res, next) => {
    try {
      if (!canCreateStockRequest(req.auth!.roles, req.auth!.permissions)) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to edit inventory items');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof UpdateInventoryItemSchema>;

      const patch: Record<string, unknown> = {
        updated_by: req.auth!.userId,
        updated_at: new Date().toISOString(),
      };
      if (body.item_name !== undefined) patch.item_name = body.item_name.trim();
      if (body.category !== undefined) patch.category = body.category;
      if (body.unit !== undefined) patch.unit = body.unit;
      if (body.branch_id !== undefined) patch.branch_id = body.branch_id || null;
      if (body.reorder_level !== undefined) patch.reorder_level = roundTo(body.reorder_level, 4);
      if (body.notes !== undefined) patch.notes = body.notes?.trim() || null;

      const { data, error } = await supabase
        .from('yard_inventory_items')
        .update(patch)
        .eq('organization_id', orgId)
        .eq('id', id)
        .select('*')
        .single();

      if (error || !data) {
        throw new AppError(404, 'NOT_FOUND', error?.message ?? 'Inventory item not found');
      }

      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

stockRequestsRouter.post(
  '/inventory/:id/adjust',
  validateBody(AdjustInventorySchema),
  async (req, res, next) => {
    try {
      if (!canCreateStockRequest(req.auth!.roles, req.auth!.permissions)) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to adjust yard stock');
      }

      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof AdjustInventorySchema>;

      const { data: existing, error: fetchErr } = await supabase
        .from('yard_inventory_items')
        .select('*')
        .eq('organization_id', orgId)
        .eq('id', id)
        .single();

      if (fetchErr || !existing) {
        throw new AppError(404, 'NOT_FOUND', 'Inventory item not found');
      }

      const prevQty = roundTo(Number(existing.current_qty ?? 0), 4);
      const inputQty = roundTo(body.quantity, 4);
      let newQty = prevQty;
      let delta = 0;

      if (body.movement_type === 'in') {
        newQty = roundTo(prevQty + inputQty, 4);
        delta = inputQty;
      } else if (body.movement_type === 'out') {
        if (inputQty > prevQty) {
          throw new AppError(
            400,
            'INSUFFICIENT_STOCK',
            `Cannot remove ${inputQty} ${existing.unit}; only ${prevQty} ${existing.unit} in stock.`
          );
        }
        newQty = roundTo(prevQty - inputQty, 4);
        delta = -inputQty;
      } else {
        // 'adjustment' or 'opening' sets exact physical count
        newQty = inputQty;
        delta = roundTo(inputQty - prevQty, 4);
      }

      const { data: updated, error: updErr } = await supabase
        .from('yard_inventory_items')
        .update({
          current_qty: newQty,
          updated_by: req.auth!.userId,
          updated_at: new Date().toISOString(),
        })
        .eq('organization_id', orgId)
        .eq('id', id)
        .select('*')
        .single();

      if (updErr || !updated) {
        throw new AppError(500, 'STOCK_ADJUST_FAILED', updErr?.message ?? 'Failed to update stock');
      }

      await supabase.from('yard_stock_movements').insert({
        organization_id: orgId,
        inventory_item_id: id,
        movement_type: body.movement_type,
        qty_change: delta,
        previous_qty: prevQty,
        new_qty: newQty,
        reference_no: body.reference_no?.trim() || null,
        reason: body.reason?.trim() || null,
        logged_by: req.auth!.userId,
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

stockRequestsRouter.delete('/inventory/:id', async (req, res, next) => {
  try {
    if (!canCreateStockRequest(req.auth!.roles, req.auth!.permissions)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to delete inventory items');
    }

    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const id = String(req.params.id);

    const { error } = await supabase
      .from('yard_inventory_items')
      .delete()
      .eq('organization_id', orgId)
      .eq('id', id);

    if (error) throw new AppError(500, 'INVENTORY_DELETE_FAILED', error.message);

    res.json({ data: { deleted: true, id } });
  } catch (err) {
    next(err);
  }
});
