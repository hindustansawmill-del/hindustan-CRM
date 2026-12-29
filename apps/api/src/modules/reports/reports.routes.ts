import { Router } from 'express';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';

export const reportsRouter = Router();

reportsRouter.use(authenticateRequest);

reportsRouter.get('/:reportType', requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const reportType = String(req.params.reportType);
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;

    if (reportType === 'raw_stock') {
      let q = supabase
        .from('raw_logs')
        .select('log_code, status, available_volume_cft, total_landed_cost, purchase_date, wood_species(name), warehouses(name)')
        .eq('organization_id', orgId)
        .order('purchase_date', { ascending: false });
      if (branchId) q = q.eq('branch_id', branchId);
      const { data, error } = await q;
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({
        data: (data ?? []).map((r) => ({
          log_code: r.log_code,
          species: (r.wood_species as { name?: string } | null)?.name ?? '—',
          warehouse: (r.warehouses as { name?: string } | null)?.name ?? '—',
          status: r.status,
          available_cft: Number(r.available_volume_cft),
          landed_cost_inr: Number(r.total_landed_cost),
          purchase_date: r.purchase_date,
        })),
      });
      return;
    }

    if (reportType === 'processed_stock') {
      let q = supabase
        .from('finished_timber')
        .select('product_code, length_ft, width_in, thickness_in, quantity_pieces, volume_cft, unit_cost_per_cft, selling_price_per_cft, status, wood_species(name)')
        .eq('organization_id', orgId);
      if (branchId) q = q.eq('branch_id', branchId);
      const { data, error } = await q;
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({
        data: (data ?? []).map((f) => ({
          product_code: f.product_code,
          species: (f.wood_species as { name?: string } | null)?.name ?? '—',
          dimensions: `${f.length_ft}ft x ${f.width_in}in x ${f.thickness_in}in`,
          pieces: f.quantity_pieces,
          volume_cft: Number(f.volume_cft),
          cost_per_cft: Number(f.unit_cost_per_cft),
          selling_per_cft: Number(f.selling_price_per_cft),
          status: f.status,
        })),
      });
      return;
    }

    if (reportType === 'species_analysis') {
      const { data, error } = await supabase
        .from('v_species_stock_summary')
        .select('*')
        .eq('organization_id', orgId);
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({ data: data ?? [] });
      return;
    }

    if (reportType === 'production_recovery') {
      let q = supabase
        .from('production_orders')
        .select('work_order_number, status, current_stage, total_input_volume_cft, total_output_volume_cft, recovery_percentage, wood_species(name)')
        .eq('organization_id', orgId);
      if (branchId) q = q.eq('branch_id', branchId);
      const { data, error } = await q;
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({
        data: (data ?? []).map((p) => ({
          work_order: p.work_order_number,
          species: (p.wood_species as { name?: string } | null)?.name ?? '—',
          stage: p.current_stage,
          status: p.status,
          input_cft: Number(p.total_input_volume_cft),
          output_cft: Number(p.total_output_volume_cft),
          recovery_pct: Number(p.recovery_percentage),
        })),
      });
      return;
    }

    if (reportType === 'order_performance') {
      let q = supabase
        .from('customer_orders')
        .select('order_number, order_date, status, total_volume_cft, total_order_value, advance_received, outstanding_amount, customers(name)')
        .eq('organization_id', orgId);
      if (branchId) q = q.eq('branch_id', branchId);
      const { data, error } = await q;
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({
        data: (data ?? []).map((o) => ({
          order_number: o.order_number,
          customer: (o.customers as { name?: string } | null)?.name ?? '—',
          order_date: o.order_date,
          status: o.status,
          volume_cft: Number(o.total_volume_cft),
          order_value_inr: Number(o.total_order_value),
          advance_inr: Number(o.advance_received),
          outstanding_inr: Number(o.outstanding_amount),
        })),
      });
      return;
    }

    if (reportType === 'expense_analysis') {
      let q = supabase
        .from('expenses')
        .select('expense_date, paid_to, amount, payment_method, approval_status, expense_categories(name)')
        .eq('organization_id', orgId);
      if (branchId) q = q.eq('branch_id', branchId);
      const { data, error } = await q;
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({
        data: (data ?? []).map((e) => ({
          date: e.expense_date,
          category: (e.expense_categories as { name?: string } | null)?.name ?? '—',
          paid_to: e.paid_to,
          method: e.payment_method,
          amount_inr: Number(e.amount),
          status: e.approval_status,
        })),
      });
      return;
    }

    if (reportType === 'supplier_performance') {
      const { data, error } = await supabase
        .from('suppliers')
        .select('supplier_code, name, source_location, quality_rating, delivery_score, payment_terms_days')
        .eq('organization_id', orgId)
        .eq('is_archived', false);
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({ data: data ?? [] });
      return;
    }

    if (reportType === 'warehouse_utilization') {
      const { data, error } = await supabase
        .from('v_warehouse_utilization')
        .select('*')
        .eq('organization_id', orgId);
      if (error) throw new AppError(500, 'REPORT_FAILED', error.message);
      res.json({ data: data ?? [] });
      return;
    }

    throw new AppError(400, 'UNKNOWN_REPORT_TYPE', `Unsupported report type: ${reportType}`);
  } catch (err) {
    next(err);
  }
});
