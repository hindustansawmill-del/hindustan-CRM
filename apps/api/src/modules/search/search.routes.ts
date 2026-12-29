import { normalizePhoneKey } from '@hindustan-erp/shared';
import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';

export const searchRouter = Router();

searchRouter.use(authenticateRequest);

const SearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
});

searchRouter.get('/', async (req, res, next) => {
  try {
    const { q } = SearchQuerySchema.parse(req.query);
    const orgId = req.auth!.organizationId;
    const supabase = getSupabaseAdmin();
    const qLower = q.toLowerCase();
    const qPhone = normalizePhoneKey(q);
    const pattern = `%${q}%`;

    const [colRes, custRes, leadsRes] = await Promise.all([
      supabase
        .from('salesperson_collections')
        .select('*')
        .eq('organization_id', orgId)
        .order('confirmed_at', { ascending: false })
        .limit(500),
      supabase
        .from('customers')
        .select('id, customer_code, name, company_name, phone')
        .eq('organization_id', orgId)
        .or(`name.ilike.${pattern},company_name.ilike.${pattern},phone.ilike.${pattern}`)
        .limit(6),
      supabase
        .from('leads')
        .select('id, title, contact_name, contact_phone, stage')
        .eq('organization_id', orgId)
        .or(`title.ilike.${pattern},contact_name.ilike.${pattern},contact_phone.ilike.${pattern}`)
        .limit(6),
    ]);

    const invoices = (colRes.data ?? [])
      .filter((c) => {
        const permitPass = String((c.permit_meta as { passNumber?: string } | null)?.passNumber ?? '');
        return (
          String(c.external_order_id ?? '').toLowerCase().includes(qLower) ||
          String(c.calci_sheet_id ?? '').toLowerCase().includes(qLower) ||
          String(c.customer_name ?? '').toLowerCase().includes(qLower) ||
          String(c.customer_gstin ?? '').toLowerCase().includes(qLower) ||
          String(c.vehicle_no ?? '').toLowerCase().includes(qLower) ||
          String(c.boe_no ?? '').toLowerCase().includes(qLower) ||
          permitPass.toLowerCase().includes(qLower) ||
          (qPhone.length >= 4 && normalizePhoneKey(c.customer_phone).includes(qPhone))
        );
      })
      .slice(0, 8)
      .map((c) => ({
        id: c.id,
        external_order_id: c.external_order_id,
        customer_name: c.customer_name,
        customer_phone: c.customer_phone,
        customer_gstin: c.customer_gstin,
        voucher_type: c.voucher_type ?? 'sales',
        sheet_mode: c.sheet_mode ?? 'billing',
        total_order_amount: Number(c.total_order_amount ?? 0),
        vehicle_no: c.vehicle_no ?? null,
        invoice_url: c.invoice_url ?? null,
      }));

    res.json({
      data: {
        invoices,
        customers: custRes.data ?? [],
        leads: leadsRes.data ?? [],
        rawLogs: [],
        orders: [],
        suppliers: [],
        employees: [],
      },
    });
  } catch (err) {
    next(err);
  }
});
