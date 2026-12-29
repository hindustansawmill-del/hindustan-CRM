import { Router } from 'express';
import { DispatchCreateSchema } from '@hindustan-erp/shared';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validateBody } from '../../middleware/validate.js';

export const dispatchRouter = Router();

dispatchRouter.use(authenticateRequest);

dispatchRouter.get('/', requirePermission('dispatch', 'view'), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('dispatches')
      .select('*, customer_orders(order_number, customers(name)), dispatch_items(*)')
      .eq('organization_id', req.auth!.organizationId)
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'DISPATCH_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

dispatchRouter.post(
  '/',
  requirePermission('dispatch', 'create'),
  validateBody(DispatchCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const body = req.body;

      const dispatchNumber = `HSM-DSP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

      const { data: dispatch, error: dspErr } = await supabase
        .from('dispatches')
        .insert({
          organization_id: orgId,
          branch_id: body.branch_id,
          dispatch_number: dispatchNumber,
          order_id: body.order_id,
          vehicle_number: body.vehicle_number,
          driver_name: body.driver_name,
          driver_phone: body.driver_phone ?? null,
          transporter_name: body.transporter_name ?? null,
          destination_address: body.destination_address,
          delivery_charges: body.delivery_charges,
          status: 'in_transit',
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (dspErr || !dispatch) {
        throw new AppError(400, 'DISPATCH_CREATE_FAILED', dspErr?.message ?? 'Failed to create dispatch');
      }

      await supabase.from('dispatch_items').insert(
        body.items.map(
          (i: {
            finished_timber_id?: string;
            raw_log_id?: string;
            dispatched_pieces: number;
            dispatched_volume_cft: number;
          }) => ({
            dispatch_id: dispatch.id,
            finished_timber_id: i.finished_timber_id ?? null,
            raw_log_id: i.raw_log_id ?? null,
            dispatched_pieces: i.dispatched_pieces,
            dispatched_volume_cft: i.dispatched_volume_cft,
          })
        )
      );

      // Link inventory reduction to dispatch transaction
      for (const item of body.items) {
        if (item.finished_timber_id) {
          const { data: fin } = await supabase
            .from('finished_timber')
            .select('id, warehouse_id, volume_cft, quantity_pieces')
            .eq('id', item.finished_timber_id)
            .single();

          if (fin) {
            const nextVol = Math.max(0, Number(fin.volume_cft) - Number(item.dispatched_volume_cft));
            const nextPcs = Math.max(0, Number(fin.quantity_pieces) - Number(item.dispatched_pieces));
            await supabase
              .from('finished_timber')
              .update({
                volume_cft: nextVol,
                quantity_pieces: nextPcs,
                status: nextVol === 0 ? 'dispatched' : 'available',
                updated_at: new Date().toISOString(),
              })
              .eq('id', fin.id);

            await supabase.from('stock_movements').insert({
              organization_id: orgId,
              branch_id: body.branch_id,
              warehouse_id: fin.warehouse_id,
              item_type: 'finished_timber',
              finished_timber_id: fin.id,
              movement_type: 'dispatch',
              quantity_delta: -item.dispatched_pieces,
              volume_cft_delta: -item.dispatched_volume_cft,
              reference_type: 'dispatches',
              reference_id: dispatch.id,
              reason: `Dispatched via ${dispatchNumber}`,
              created_by: req.auth!.userId,
            });
          }
        }
      }

      await supabase
        .from('customer_orders')
        .update({ status: 'Dispatched', updated_at: new Date().toISOString() })
        .eq('id', body.order_id);

      res.status(201).json({ data: dispatch });
    } catch (err) {
      next(err);
    }
  }
);
