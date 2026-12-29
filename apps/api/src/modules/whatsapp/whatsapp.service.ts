import { roundTo, type WhatsAppSendCustom } from '@hindustan-erp/shared';
import { logger } from '../../config/logger.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/errorHandler.js';

export function isWhatsAppBridgeConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_BRIDGE_URL?.trim());
}

export function isMetaWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim()
  );
}

export function isWhatsAppConfigured(): boolean {
  return isWhatsAppBridgeConfigured() || isMetaWhatsAppConfigured();
}

export function normalizeIndianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/[^0-9]/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export class WhatsAppService {
  async getReminderFrequencyHours(organizationId: string): Promise<number> {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('organization_settings')
      .select('notification_preferences')
      .eq('organization_id', organizationId)
      .maybeSingle();

    const prefs = (data?.notification_preferences ?? {}) as Record<string, unknown>;
    const hrs = Number(prefs.reminder_frequency_hours ?? 24);
    return Number.isFinite(hrs) && hrs >= 1 ? hrs : 24;
  }

  async updateReminderFrequencyHours(
    organizationId: string,
    actorId: string,
    frequencyHours: number
  ): Promise<number> {
    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase
      .from('organization_settings')
      .select('notification_preferences')
      .eq('organization_id', organizationId)
      .maybeSingle();

    const currentPrefs = (existing?.notification_preferences ?? {}) as Record<string, unknown>;
    const nextPrefs = { ...currentPrefs, reminder_frequency_hours: frequencyHours };

    const { error } = await supabase
      .from('organization_settings')
      .update({
        notification_preferences: nextPrefs,
        updated_by: actorId,
      })
      .eq('organization_id', organizationId);

    if (error) {
      throw new AppError(500, 'REMINDER_SETTINGS_FAILED', error.message);
    }

    await supabase.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'whatsapp.reminder_frequency_updated',
      entity_type: 'organization_settings',
      after_state: { reminder_frequency_hours: frequencyHours },
    });

    return frequencyHours;
  }

  private async callBridgeApi(toPhone: string, message: string): Promise<{ messageId: string }> {
    const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL?.trim();
    const bridgeKey = process.env.WHATSAPP_BRIDGE_KEY?.trim() || '';

    if (!bridgeUrl) {
      throw new AppError(503, 'WHATSAPP_NOT_CONFIGURED', 'WHATSAPP_BRIDGE_URL is not configured');
    }

    const res = await fetch(bridgeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-key': bridgeKey,
      },
      body: JSON.stringify({ phone: toPhone, message }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      messageId?: string;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(json?.error || `WhatsApp bridge error (${res.status})`);
    }

    return { messageId: json.messageId ?? 'bridge-sent' };
  }

  async sendMediaViaBridge(
    organizationId: string,
    input: {
      phone: string;
      customerName: string;
      caption: string;
      mediaBase64: string;
      mediaFilename: string;
    }
  ): Promise<{ messageId: string }> {
    const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL?.trim();
    const bridgeKey = process.env.WHATSAPP_BRIDGE_KEY?.trim() || '';
    if (!bridgeUrl) {
      throw new AppError(503, 'WHATSAPP_NOT_CONFIGURED', 'WHATSAPP_BRIDGE_URL is not configured');
    }

    const toPhone = normalizeIndianPhone(input.phone);
    const res = await fetch(bridgeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-key': bridgeKey,
      },
      body: JSON.stringify({
        phone: toPhone,
        message: input.caption,
        mediaBase64: input.mediaBase64,
        mediaFilename: input.mediaFilename,
        mediaMimeType: 'application/pdf',
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      messageId?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new AppError(502, 'WHATSAPP_SEND_FAILED', json?.error || `WhatsApp bridge error (${res.status})`);
    }

    const supabase = getSupabaseAdmin();
    await supabase.from('whatsapp_message_logs').insert({
      organization_id: organizationId,
      recipient_name: input.customerName,
      recipient_phone: toPhone,
      message_type: 'custom',
      template_name: 'calci_pdf_invoice',
      rendered_body: `[PDF: ${input.mediaFilename}] ${input.caption}`,
      status: 'sent',
      meta_message_id: json.messageId ?? 'bridge-pdf-sent',
    });

    return { messageId: json.messageId ?? 'bridge-pdf-sent' };
  }

  private async callMetaCloudApi(payload: Record<string, unknown>): Promise<{ messageId: string }> {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const version = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';

    if (!phoneNumberId || !accessToken) {
      throw new AppError(
        503,
        'WHATSAPP_NOT_CONFIGURED',
        'Meta WhatsApp Cloud API credentials (WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN) are not configured in .env'
      );
    }

    const res = await fetch(
      `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(json?.error?.message || `Meta API error (${res.status})`);
    }

    return { messageId: json.messages?.[0]?.id ?? 'accepted' };
  }

  async sendCustomOrMarketing(
    organizationId: string,
    actorId: string,
    input: WhatsAppSendCustom
  ) {
    if (!isWhatsAppConfigured()) {
      throw new AppError(
        503,
        'WHATSAPP_NOT_CONFIGURED',
        'Set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN in .env to send WhatsApp messages'
      );
    }

    const supabase = getSupabaseAdmin();
    const results: Array<{ phone: string; status: 'sent' | 'failed'; error?: string }> = [];

    for (const recipient of input.recipients) {
      const toPhone = normalizeIndianPhone(recipient.phone);
      const resolvedVars = input.variables.map((v) =>
        v.replace(/\{\{customer_name\}\}/gi, recipient.name)
      );

      let metaPayload: Record<string, unknown>;
      let renderedBody: string;

      if (input.mode === 'template') {
        const templateName =
          input.meta_template_name ||
          process.env.WHATSAPP_DEFAULT_TEMPLATE ||
          'payment_overdue_reminder';
        metaPayload = {
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: input.language_code || 'en' },
            ...(resolvedVars.length > 0
              ? {
                  components: [
                    {
                      type: 'body',
                      parameters: resolvedVars.map((text) => ({ type: 'text', text })),
                    },
                  ],
                }
              : {}),
          },
        };
        renderedBody = `Template: ${templateName} | Params: ${resolvedVars.join(', ')}`;
      } else {
        const textBody = (input.custom_text || '').replace(
          /\{\{customer_name\}\}/gi,
          recipient.name
        );
        if (!textBody.trim()) {
          throw new AppError(400, 'EMPTY_MESSAGE', 'custom_text is required for freeform_text mode');
        }
        metaPayload = {
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'text',
          text: { preview_url: false, body: textBody },
        };
        renderedBody = textBody;
      }

      try {
        let messageId: string;
        if (isWhatsAppBridgeConfigured()) {
          const bridgeText =
            input.mode === 'freeform_text'
              ? renderedBody
              : (input.custom_text?.trim()
                  ? input.custom_text.replace(/\{\{customer_name\}\}/gi, recipient.name)
                  : `Hello ${recipient.name}, ${resolvedVars.join(' | ') || 'Greetings from Hindustan Saw Mill, Mysuru.'}`);
          const res = await this.callBridgeApi(toPhone, bridgeText);
          messageId = res.messageId;
          renderedBody = bridgeText;
        } else {
          const res = await this.callMetaCloudApi(metaPayload);
          messageId = res.messageId;
        }
        await supabase.from('whatsapp_message_logs').insert({
          organization_id: organizationId,
          recipient_name: recipient.name,
          recipient_phone: toPhone,
          message_type: input.message_type,
          template_name: input.mode === 'template' ? input.meta_template_name ?? null : null,
          rendered_body: renderedBody,
          status: 'sent',
          meta_message_id: messageId,
          sent_by: actorId,
        });
        results.push({ phone: toPhone, status: 'sent' });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Send failed';
        await supabase.from('whatsapp_message_logs').insert({
          organization_id: organizationId,
          recipient_name: recipient.name,
          recipient_phone: toPhone,
          message_type: input.message_type,
          template_name: input.mode === 'template' ? input.meta_template_name ?? null : null,
          rendered_body: renderedBody,
          status: 'failed',
          error_message: errMsg,
          sent_by: actorId,
        });
        results.push({ phone: toPhone, status: 'failed', error: errMsg });
      }
    }

    return results;
  }

  async runOverdueReminders(organizationId: string, actorId?: string) {
    const supabase = getSupabaseAdmin();
    const frequencyHours = await this.getReminderFrequencyHours(organizationId);
    const todayIso = new Date().toISOString().slice(0, 10);
    const cutoffIso = new Date(Date.now() - frequencyHours * 3_600_000).toISOString();

    const { data: rows, error } = await supabase
      .from('salesperson_collections')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('auto_remind_customer', true)
      .lt('customer_due_date', todayIso);

    if (error) throw new AppError(500, 'OVERDUE_QUERY_FAILED', error.message);

    const dueRows = (rows ?? []).filter((c) => {
      const remaining = roundTo(
        Number(c.total_order_amount) -
          Number(c.amount_collected_by_salesperson) -
          Number(c.customer_amount_paid_direct ?? 0),
        2
      );
      const recentlyReminded =
        c.last_customer_reminder_at && c.last_customer_reminder_at > cutoffIso;
      return remaining > 0 && !recentlyReminded;
    });

    if (!isWhatsAppConfigured()) {
      return {
        configured: false,
        eligibleCount: dueRows.length,
        sentCount: 0,
        message:
          'Meta WhatsApp Cloud API credentials not configured. No messages were sent.',
      };
    }

    const templateName = process.env.WHATSAPP_DEFAULT_TEMPLATE || 'payment_overdue_reminder';
    let sentCount = 0;

    for (const c of dueRows) {
      const remaining = roundTo(
        Number(c.total_order_amount) -
          Number(c.amount_collected_by_salesperson) -
          Number(c.customer_amount_paid_direct ?? 0),
        2
      );
      const toPhone = normalizeIndianPhone(c.customer_phone);
      const params = [
        c.customer_name,
        c.external_order_id,
        remaining.toLocaleString('en-IN'),
        String(c.customer_due_date),
      ];

      const reminderText = `Hello ${c.customer_name}, reminder from Hindustan Saw Mill: your payment of ₹${remaining.toLocaleString('en-IN')} for Order ${c.external_order_id} was due on ${c.customer_due_date}. Please arrange settlement at your earliest convenience. Thank you.`;

      try {
        const { messageId } = isWhatsAppBridgeConfigured()
          ? await this.callBridgeApi(toPhone, reminderText)
          : await this.callMetaCloudApi({
              messaging_product: 'whatsapp',
              to: toPhone,
              type: 'template',
              template: {
                name: templateName,
                language: { code: 'en' },
                components: [
                  {
                    type: 'body',
                    parameters: params.map((text) => ({ type: 'text', text })),
                  },
                ],
              },
            });

        await supabase
          .from('salesperson_collections')
          .update({ last_customer_reminder_at: new Date().toISOString() })
          .eq('id', c.id);

        await supabase.from('whatsapp_message_logs').insert({
          organization_id: organizationId,
          collection_id: c.id,
          recipient_name: c.customer_name,
          recipient_phone: toPhone,
          message_type: 'overdue_reminder',
          template_name: isWhatsAppBridgeConfigured() ? 'whatsapp_soft_bridge' : templateName,
          rendered_body: isWhatsAppBridgeConfigured()
            ? reminderText
            : `Auto-Reminder: ${params.join(' | ')}`,
          status: 'sent',
          meta_message_id: messageId,
          sent_by: actorId ?? null,
        });

        await supabase.from('salesperson_follow_ups').insert({
          organization_id: organizationId,
          collection_id: c.id,
          channel: 'whatsapp',
          notes: `Automated WhatsApp overdue reminder sent (Remaining: ₹${remaining})`,
          logged_by: actorId ?? null,
        });

        sentCount += 1;
      } catch (err) {
        logger.error('Automated WhatsApp reminder failed', {
          collectionId: c.id,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    return {
      configured: true,
      eligibleCount: dueRows.length,
      sentCount,
    };
  }
}

export const whatsappService = new WhatsAppService();
