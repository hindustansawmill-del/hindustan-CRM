import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

describe('Hindustan Saw Mill API Foundation', () => {
  const app = createApp();

  it('GET /api/v1/health returns 200 OK', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('hindustan-erp-api');
  });

  it('GET /api/v1/dashboard/summary rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/dashboard/summary');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/v1/organization/settings rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/organization/settings');
    expect(res.status).toBe(401);
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('protects Phase 2 endpoints (suppliers, purchases, inventory, warehouses) with 401', async () => {
    const endpoints = [
      '/api/v1/suppliers',
      '/api/v1/purchases/orders',
      '/api/v1/inventory/raw',
      '/api/v1/inventory/movements',
      '/api/v1/warehouses',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('protects Phase 3 endpoints (production, processed inventory, quality) with 401', async () => {
    const endpoints = [
      '/api/v1/production/orders',
      '/api/v1/inventory/processed',
      '/api/v1/quality/inspections',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('protects Phase 4 endpoints (CRM, orders, dispatch) with 401', async () => {
    const endpoints = [
      '/api/v1/crm/customers',
      '/api/v1/crm/leads',
      '/api/v1/orders',
      '/api/v1/dispatch',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('protects Phase 5 endpoints (expenses, payments, cash/bank summary) with 401', async () => {
    const endpoints = [
      '/api/v1/finance/expense-categories',
      '/api/v1/finance/expenses',
      '/api/v1/finance/payments',
      '/api/v1/finance/summary',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('protects Phase 6 endpoints (HR, payroll, machinery, tasks, approvals) with 401', async () => {
    const endpoints = [
      '/api/v1/hr/employees',
      '/api/v1/hr/attendance',
      '/api/v1/hr/payroll',
      '/api/v1/machinery',
      '/api/v1/operations/tasks',
      '/api/v1/operations/approvals',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('protects Phase 7 BI reports endpoint with 401', async () => {
    const res = await request(app).get('/api/v1/reports/raw_stock');
    expect(res.status).toBe(401);
  });

  it('protects salesperson collections with 401 and validates Hindustan webhook payload', async () => {
    const colRes = await request(app).get('/api/v1/crm/collections');
    expect(colRes.status).toBe(401);

    const webhookRes = await request(app)
      .post('/api/v1/integrations/hindustan/order-confirmed')
      .send({});
    expect(webhookRes.status).toBe(400);
    expect(webhookRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('verifies HMAC signature on Hindustan bridge /api/v1/settings/public', async () => {
    const prevKey = process.env.CRM_API_KEY;
    const prevSecret = process.env.CRM_SHARED_SECRET;
    process.env.CRM_API_KEY = 'test-api-key';
    process.env.CRM_SHARED_SECRET = 'test-shared-secret';

    try {
      const unauth = await request(app).get('/api/v1/settings/public');
      expect(unauth.status).toBe(401);

      const ts = String(Math.floor(Date.now() / 1000));
      const sig = crypto
        .createHmac('sha256', process.env.CRM_SHARED_SECRET)
        .update(`${ts}.`)
        .digest('hex');

      const okRes = await request(app)
        .get('/api/v1/settings/public')
        .set('X-API-Key', process.env.CRM_API_KEY)
        .set('X-Timestamp', ts)
        .set('X-Signature', sig);

      expect(okRes.status).toBe(200);
      expect(okRes.body.min_advance_percent).toBe(20);
    } finally {
      if (prevKey === undefined) delete process.env.CRM_API_KEY;
      else process.env.CRM_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.CRM_SHARED_SECRET;
      else process.env.CRM_SHARED_SECRET = prevSecret;
    }
  });

  it('protects payout bills and owner oversight endpoints with 401', async () => {
    const billsRes = await request(app).get('/api/v1/bills');
    expect(billsRes.status).toBe(401);

    const ownerRes = await request(app).get('/api/v1/owner/oversight');
    expect(ownerRes.status).toBe(401);

    const creditRes = await request(app).get('/api/v1/credit/requests');
    expect(creditRes.status).toBe(401);
  });

  it('protects WhatsApp automation & marketing endpoints with 401', async () => {
    const statusRes = await request(app).get('/api/v1/whatsapp/status');
    expect(statusRes.status).toBe(401);

    const cronRes = await request(app)
      .post('/api/v1/whatsapp/cron/overdue-reminders')
      .set('x-cron-secret', 'wrong-secret');
    expect(cronRes.status).toBe(401);
  });
});
