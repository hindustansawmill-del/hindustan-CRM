import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';

export const whatsappConnectRouter = Router();

const syncPayloadSchema = z.object({
  employees: z.array(
    z.object({
      email: z.string().email(),
      fullName: z.string(),
      whatsappPhone: z.string().nullable().optional(),
      totalAssigned: z.number().int(),
      contactedCount: z.number().int(),
      interestedCount: z.number().int(),
      convertedCount: z.number().int(),
      lostCount: z.number().int(),
      conversionRate: z.number().int(),
    })
  ),
  lead: z
    .object({
      externalContactId: z.string(),
      customerName: z.string(),
      phoneNumber: z.string(),
      companyName: z.string().nullable().optional(),
      city: z.string().nullable().optional(),
      product: z.string().nullable().optional(),
      employeeName: z.string().nullable().optional(),
      employeeEmail: z.string().nullable().optional(),
      leadStatus: z.string(),
      convertedAt: z.string().nullable().optional(),
    })
    .optional(),
});

whatsappConnectRouter.post('/sync', async (req, res, next) => {
  try {
    const expectedSecret = process.env.HINDUSTAN_WEBHOOK_SECRET;
    if (expectedSecret) {
      const provided = req.headers['x-hindustan-webhook-secret'];
      if (provided !== expectedSecret) {
        throw new AppError(401, 'INVALID_WEBHOOK_SECRET', 'Invalid webhook secret');
      }
    }

    const payload = syncPayloadSchema.parse(req.body);
    const supabase = getSupabaseAdmin();

    // Resolve target organization in TallyCRM (first active org)
    const { data: org } = await supabase
      .from('organizations')
      .select('id')
      .limit(1)
      .single();

    if (!org) throw new AppError(404, 'ORG_NOT_FOUND', 'No organization found in TallyCRM');

    const now = new Date().toISOString();
    if (payload.employees.length > 0) {
      const rows = payload.employees.map((e) => ({
        organization_id: org.id,
        employee_email: e.email.toLowerCase(),
        employee_name: e.fullName,
        whatsapp_phone: e.whatsappPhone ?? null,
        total_assigned: e.totalAssigned,
        contacted_count: e.contactedCount,
        interested_count: e.interestedCount,
        converted_count: e.convertedCount,
        lost_count: e.lostCount,
        conversion_rate: e.conversionRate,
        last_synced_at: now,
      }));

      await supabase
        .from('whatsapp_employee_conversions')
        .upsert(rows, { onConflict: 'organization_id,employee_email' });
    }

    if (payload.lead) {
      await supabase.from('whatsapp_converted_leads').upsert(
        {
          organization_id: org.id,
          external_contact_id: payload.lead.externalContactId,
          customer_name: payload.lead.customerName,
          phone_number: payload.lead.phoneNumber,
          company_name: payload.lead.companyName ?? null,
          city: payload.lead.city ?? null,
          product: payload.lead.product ?? null,
          employee_name: payload.lead.employeeName ?? null,
          employee_email: payload.lead.employeeEmail ?? null,
          lead_status: payload.lead.leadStatus,
          converted_at: payload.lead.convertedAt ?? null,
          updated_at: now,
        },
        { onConflict: 'organization_id,external_contact_id' }
      );
    }

    res.json({ synced: true });
  } catch (err) {
    next(err);
  }
});

whatsappConnectRouter.get('/conversions', authenticateRequest, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;

    const [empRes, leadsRes] = await Promise.all([
      supabase
        .from('whatsapp_employee_conversions')
        .select('*')
        .eq('organization_id', orgId)
        .order('converted_count', { ascending: false }),
      supabase
        .from('whatsapp_converted_leads')
        .select('*')
        .eq('organization_id', orgId)
        .order('updated_at', { ascending: false })
        .limit(25),
    ]);

    res.json({
      employees: empRes.data ?? [],
      recentLeads: leadsRes.data ?? [],
    });
  } catch (err) {
    next(err);
  }
});
