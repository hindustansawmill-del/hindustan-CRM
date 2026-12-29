import { Router } from 'express';
import { z } from 'zod';
import {
  WhatsAppSendCustomSchema,
  WhatsAppTemplateCreateSchema,
} from '@hindustan-erp/shared';
import { resolveDefaultOrgId } from '../../config/org.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';
import {
  isWhatsAppBridgeConfigured,
  isWhatsAppConfigured,
  whatsappService,
} from './whatsapp.service.js';

export const whatsappRouter = Router();

// External cron trigger (secured with x-cron-secret header)
whatsappRouter.post('/cron/overdue-reminders', async (req, res, next) => {
  try {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret) {
      throw new AppError(503, 'CRON_NOT_CONFIGURED', 'CRON_SECRET is not configured on the server');
    }
    if (req.headers['x-cron-secret'] !== secret) {
      throw new AppError(401, 'INVALID_CRON_SECRET', 'Invalid x-cron-secret header');
    }
    const orgId = await resolveDefaultOrgId();
    const result = await whatsappService.runOverdueReminders(orgId);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

whatsappRouter.use(authenticateRequest);

whatsappRouter.get('/status', async (req, res, next) => {
  try {
    const reminderFrequencyHours = await whatsappService.getReminderFrequencyHours(
      req.auth!.organizationId
    );
    res.json({
      data: {
        configured: isWhatsAppConfigured(),
        provider: isWhatsAppBridgeConfigured() ? 'whatsapp_soft_bridge' : 'meta_cloud',
        apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
        defaultTemplate: process.env.WHATSAPP_DEFAULT_TEMPLATE || 'payment_overdue_reminder',
        cronEnabled: process.env.WHATSAPP_CRON_ENABLED === 'true',
        reminderFrequencyHours,
      },
    });
  } catch (err) {
    next(err);
  }
});

const ReminderSettingsSchema = z.object({
  frequencyHours: z.number().int().min(1).max(720),
});

whatsappRouter.patch(
  '/reminder-settings',
  validateBody(ReminderSettingsSchema),
  async (req, res, next) => {
    try {
      const { frequencyHours } = req.body as z.infer<typeof ReminderSettingsSchema>;
      const saved = await whatsappService.updateReminderFrequencyHours(
        req.auth!.organizationId,
        req.auth!.userId,
        frequencyHours
      );
      res.json({ data: { reminderFrequencyHours: saved } });
    } catch (err) {
      next(err);
    }
  }
);

whatsappRouter.get('/templates', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('whatsapp_templates')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) throw new AppError(500, 'TEMPLATES_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

whatsappRouter.post(
  '/templates',
  validateBody(WhatsAppTemplateCreateSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('whatsapp_templates')
        .insert({
          ...req.body,
          organization_id: req.auth!.organizationId,
          created_by: req.auth!.userId,
        })
        .select()
        .single();

      if (error || !data) {
        throw new AppError(400, 'TEMPLATE_CREATE_FAILED', error?.message ?? 'Failed to save template');
      }
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

whatsappRouter.get('/logs', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('whatsapp_message_logs')
      .select('*')
      .eq('organization_id', req.auth!.organizationId)
      .order('sent_at', { ascending: false })
      .limit(100);

    if (error) throw new AppError(500, 'LOGS_FETCH_FAILED', error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

whatsappRouter.post(
  '/send',
  validateBody(WhatsAppSendCustomSchema),
  async (req, res, next) => {
    try {
      const results = await whatsappService.sendCustomOrMarketing(
        req.auth!.organizationId,
        req.auth!.userId,
        req.body
      );
      res.json({ data: results });
    } catch (err) {
      next(err);
    }
  }
);

whatsappRouter.post('/run-overdue-reminders', async (req, res, next) => {
  try {
    const result = await whatsappService.runOverdueReminders(
      req.auth!.organizationId,
      req.auth!.userId
    );
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});
