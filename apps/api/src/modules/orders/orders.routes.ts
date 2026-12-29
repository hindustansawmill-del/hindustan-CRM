import { Router } from 'express';
import { CustomerOrderCreateSchema, StockReservationCreateSchema } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const ordersRouter = Router();

ordersRouter.use(authenticateRequest);

ordersRouter.get('/', requirePermission('orders', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('customer_orders')
      .select('*, customers(name, company_name, phone), customer_order_items(*, wood_species(code, name))')
      .eq('organization_id', req.auth!.organizationId)
      .order('created_at', { ascending: false });

    if (typeof req.query.branchId === 'string') {
      query = query.eq('branch_id', req.query.branchId);
    }

    const { data, error } = await query;
    if (error) throw new AppError(500, 'ORDERS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

ordersRouter.post(
  '/',
  requirePermission('orders', 'create'),
  validateBody(CustomerOrderCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const body = req.body;

      const totalVolumeCft = body.items.reduce(
        (acc: number, i: { required_volume_cft: number }) => acc + Number(i.required_volume_cft),
        0
      );
      const totalOrderValue = body.items.reduce(
        (acc: number, i: { required_volume_cft: number; agreed_rate_per_cft: number }) =>
          acc + Number(i.required_volume_cft) * Number(i.agreed_rate_per_cft),
        0
      );

      const orderNumber = `HSM-ORD-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

      const { data: order, error: ordErr } = await supabase
        .from('customer_orders')
        .insert({
          organization_id: orgId,
          branch_id: body.branch_id,
          order_number: orderNumber,
          customer_id: body.customer_id,
          lead_id: body.lead_id ?? null,
          expected_delivery_date: body.expected_delivery_date ?? null,
          status: 'Order Received',
          total_volume_cft: Number(totalVolumeCft.toFixed(4)),
          total_order_value: Number(totalOrderValue.toFixed(2)),
          advance_received: body.advance_received,
          delivery_address: body.delivery_address ?? null,
          special_requirements: body.special_requirements ?? null,
          assigned_salesperson_id: req.auth!.userId,
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (ordErr || !order) {
        throw new AppError(400, 'ORDER_CREATE_FAILED', ordErr?.message ?? 'Failed to create order');
      }

      const items = body.items.map(
        (i: {
          species_id: string;
          dimensions_spec?: string;
          quantity_pieces: number;
          required_volume_cft: number;
          agreed_rate_per_cft: number;
        }) => ({
          order_id: order.id,
          species_id: i.species_id,
          dimensions_spec: i.dimensions_spec ?? null,
          quantity_pieces: i.quantity_pieces,
          required_volume_cft: i.required_volume_cft,
          agreed_rate_per_cft: i.agreed_rate_per_cft,
          line_total: Number((i.required_volume_cft * i.agreed_rate_per_cft).toFixed(2)),
        })
      );

      await supabase.from('customer_order_items').insert(items);

      if (body.lead_id) {
        await supabase
          .from('leads')
          .update({ stage: 'Order Confirmed', updated_at: new Date().toISOString() })
          .eq('id', body.lead_id);
      }

      res.status(201).json({ data: order });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.post(
  '/:id/reserve',
  requirePermission('orders', 'edit'),
  validateBody(StockReservationCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const orderId = String(req.params.id);
      const body = req.body;

      const { data: order } = await supabase
        .from('customer_orders')
        .select('id, order_number, branch_id')
        .eq('id', orderId)
        .eq('organization_id', orgId)
        .single();

      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

      if (body.item_type === 'finished_timber' && body.finished_timber_id) {
        const { data: fin } = await supabase
          .from('finished_timber')
          .select('id, warehouse_id, volume_cft, status')
          .eq('id', body.finished_timber_id)
          .eq('organization_id', orgId)
          .single();

        if (!fin || Number(fin.volume_cft) < body.reserved_volume_cft) {
          throw new AppError(400, 'INSUFFICIENT_STOCK', 'Insufficient processed timber available');
        }

        await supabase
          .from('finished_timber')
          .update({ status: 'reserved', updated_at: new Date().toISOString() })
          .eq('id', fin.id);

        await supabase.from('stock_movements').insert({
          organization_id: orgId,
          branch_id: order.branch_id,
          warehouse_id: fin.warehouse_id,
          item_type: 'finished_timber',
          finished_timber_id: fin.id,
          movement_type: 'order_reservation',
          quantity_delta: 0,
          volume_cft_delta: -body.reserved_volume_cft,
          reference_type: 'customer_orders',
          reference_id: order.id,
          reason: `Reserved for ${order.order_number}`,
          created_by: req.auth!.userId,
        });
      }

      const { data: reservation, error: resErr } = await supabase
        .from('stock_reservations')
        .insert({
          organization_id: orgId,
          order_id: order.id,
          item_type: body.item_type,
          raw_log_id: body.raw_log_id ?? null,
          finished_timber_id: body.finished_timber_id ?? null,
          reserved_volume_cft: body.reserved_volume_cft,
          status: 'active',
          reserved_by: req.auth!.userId,
        })
        .select()
        .single();

      if (resErr) throw new AppError(400, 'RESERVATION_FAILED', resErr.message);

      await supabase
        .from('customer_orders')
        .update({ status: 'Stock Reserved', updated_at: new Date().toISOString() })
        .eq('id', order.id);

      res.status(201).json({ data: reservation });
    } catch (err) {
      next(err);
    }
  }
);
