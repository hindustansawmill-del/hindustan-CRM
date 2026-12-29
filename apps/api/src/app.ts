import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { accountsRouter } from './modules/accounts/accounts.routes.js';
import { billsRouter } from './modules/finance/bills.routes.js';
import { collectionsRouter } from './modules/crm/collections.routes.js';
import { creditRouter } from './modules/crm/credit.routes.js';
import { ownerOversightRouter } from './modules/owner/owner-oversight.routes.js';
import { whatsappRouter } from './modules/whatsapp/whatsapp.routes.js';
import { crmRouter } from './modules/crm/crm.routes.js';
import { customer360Router } from './modules/crm/customer360.routes.js';
import { publicEnquiryRouter } from './modules/crm/public-enquiry.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { dispatchRouter } from './modules/dispatch/dispatch.routes.js';
import { financeRouter } from './modules/finance/finance.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { hrRouter } from './modules/hr/hr.routes.js';
import { hindustanBridgeRouter } from './modules/integrations/hindustan-bridge.routes.js';
import { integrationsRouter } from './modules/integrations/hindustan.routes.js';
import { whatsappConnectRouter } from './modules/integrations/whatsapp-connect.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { machineryRouter } from './modules/machinery/machinery.routes.js';
import { operationsRouter } from './modules/operations/operations.routes.js';
import { priorityRouter } from './modules/operations/priority.routes.js';
import { stockRequestsRouter } from './modules/operations/stock-requests.routes.js';
import { tasksRouter } from './modules/operations/tasks.routes.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { organizationRouter } from './modules/organization/organization.routes.js';
import { productionRouter } from './modules/production/production.routes.js';
import { purchasesRouter } from './modules/purchases/purchases.routes.js';
import { qualityRouter } from './modules/quality/quality.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { searchRouter } from './modules/search/search.routes.js';
import { suppliersRouter } from './modules/suppliers/suppliers.routes.js';
import { warehousesRouter } from './modules/warehouses/warehouses.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );
  app.use(
    express.json({
      limit: '12mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  app.use((req, _res, next) => {
    logger.debug('Incoming request', { method: req.method, path: req.path });
    next();
  });

  // Active CRM & Hindustan Calcy Integration routes
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/organization', organizationRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/search', searchRouter);
  app.use('/api/v1/accounts', accountsRouter);
  app.use('/api/v1/crm', crmRouter);
  app.use('/api/v1/customers-360', customer360Router);
  app.use('/api/v1/public', publicEnquiryRouter);
  app.use('/api/v1/crm/collections', collectionsRouter);
  app.use('/api/v1/credit', creditRouter);
  app.use('/api/v1/bills', billsRouter);
  app.use('/api/v1/owner', ownerOversightRouter);
  app.use('/api/v1/whatsapp', whatsappRouter);
  app.use('/api/v1/integrations', integrationsRouter);
  app.use('/api/v1/integrations/whatsapp-connect', whatsappConnectRouter);
  app.use('/api/v1', hindustanBridgeRouter);
  app.use('/api/v1/priority', priorityRouter);
  app.use('/api/v1/stock-requests', stockRequestsRouter);
  app.use('/api/v1/tasks', tasksRouter);

  // Legacy ERP routes (auth-protected; not exposed in CRM navigation)
  app.use('/api/v1/suppliers', suppliersRouter);
  app.use('/api/v1/purchases', purchasesRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/warehouses', warehousesRouter);
  app.use('/api/v1/production', productionRouter);
  app.use('/api/v1/quality', qualityRouter);
  app.use('/api/v1/orders', ordersRouter);
  app.use('/api/v1/dispatch', dispatchRouter);
  app.use('/api/v1/finance', financeRouter);
  app.use('/api/v1/hr', hrRouter);
  app.use('/api/v1/machinery', machineryRouter);
  app.use('/api/v1/operations', operationsRouter);
  app.use('/api/v1/reports', reportsRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Requested API endpoint does not exist',
      },
    });
  });

  app.use(errorHandler);
  return app;
}
