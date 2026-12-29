import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { resolveDefaultOrgId } from './config/org.js';
import { runDealDecayCheck } from './modules/crm/crm.routes.js';
import {
  calcySyncService,
  isCalcyApiConfigured,
} from './modules/integrations/calcy-sync.service.js';
import { isWhatsAppConfigured, whatsappService } from './modules/whatsapp/whatsapp.service.js';

const app = createApp();

app.listen(env.PORT, () => {
  logger.info('Hindustan Saw Mill CRM API listening', {
    port: env.PORT,
    env: env.NODE_ENV,
  });

  // Hourly Deal Decay check (scans open leads untouched for 24h-48h)
  setInterval(() => {
    void resolveDefaultOrgId()
      .then((orgId) => runDealDecayCheck(orgId))
      .catch(() => {});
  }, 3_600_000);

  // Automatic incremental Calcy sync (default every 3 minutes)
  if (process.env.CALCY_AUTO_SYNC_ENABLED === 'true' && isCalcyApiConfigured()) {
    const minutes = Math.max(1, Number(process.env.CALCY_SYNC_INTERVAL_MINUTES ?? 3));
    const intervalMs = minutes * 60_000;
    const runSync = () => {
      void resolveDefaultOrgId()
        .then((orgId) => calcySyncService.pullFromCalcy(orgId))
        .catch((err) =>
          logger.warn('Scheduled Calcy sync skipped/failed', {
            error: err instanceof Error ? err.message : 'Unknown error',
          })
        );
    };
    setTimeout(runSync, 10_000).unref();
    setInterval(runSync, intervalMs);
    logger.info('Scheduled Calcy auto-sync enabled', { intervalMinutes: minutes });
  }

  if (process.env.WHATSAPP_CRON_ENABLED === 'true' && isWhatsAppConfigured()) {
    setInterval(() => {
      void resolveDefaultOrgId()
        .then((orgId) => whatsappService.runOverdueReminders(orgId))
        .then((res) => logger.info('Scheduled WhatsApp overdue reminder run', res))
        .catch((err) =>
          logger.error('Scheduled WhatsApp overdue reminder error', {
            error: err instanceof Error ? err.message : 'Unknown error',
          })
        );
    }, 6 * 3_600_000);
  }
});
