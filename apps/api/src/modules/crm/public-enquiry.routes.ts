import { Router } from 'express';
import { z } from 'zod';
import { resolveDefaultBranchId, resolveDefaultOrgId } from '../../config/org.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export const publicEnquiryRouter = Router();

const PublicEnquirySchema = z.object({
  contact_name: z.string().min(2).max(160),
  contact_phone: z.string().min(8).max(24),
  timber_requirement: z.string().min(2).max(500),
  required_volume_cft: z.coerce.number().nonnegative().optional(),
  notes: z.string().max(1000).optional(),
});

publicEnquiryRouter.post('/enquiry', async (req, res, next) => {
  try {
    const parsed = PublicEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_ENQUIRY', 'Please enter your name, phone, and timber requirement.');
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();

    const orgId = await resolveDefaultOrgId();
    const branchId = await resolveDefaultBranchId(orgId);

    const { data, error } = await supabase
      .from('leads')
      .insert({
        organization_id: orgId,
        branch_id: branchId,
        title: `QR Enquiry: ${input.timber_requirement.slice(0, 80)}`,
        contact_name: input.contact_name.trim(),
        contact_phone: input.contact_phone.trim(),
        stage: 'New Enquiry',
        source: 'QR Walk-In',
        required_volume_cft: input.required_volume_cft || null,
        estimated_value: 0,
        probability_pct: 40,
        notes: input.notes?.trim() || input.timber_requirement.trim(),
        is_demo: false,
      })
      .select('id, title, contact_name, stage')
      .single();

    if (error || !data) {
      throw new AppError(500, 'ENQUIRY_SAVE_FAILED', error?.message ?? 'Could not save enquiry');
    }

    await supabase.from('lead_activities').insert({
      lead_id: data.id,
      activity_type: 'qr_capture',
      summary: `QR Walk-In enquiry submitted by ${input.contact_name} (${input.contact_phone}): ${input.timber_requirement}`,
    });

    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});
