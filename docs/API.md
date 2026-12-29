# Hindustan Saw Mill ERP — REST API Reference

Base URL: `/api/v1`  
All endpoints (except `GET /health`) require `Authorization: Bearer <supabase_jwt>` and enforce server-side RBAC permissions.

| Module | Endpoint | Method | Permission |
| :--- | :--- | :--- | :--- |
| Health | `/health` | `GET` | Public |
| Organization | `/organization/settings` | `GET`, `PATCH` | `settings:view` / `edit` |
| Organization | `/organization/branches`, `/species`, `/roles` | `GET`, `POST` | Authenticated / `settings:manage` |
| Dashboard | `/dashboard/summary` | `GET` | `dashboard:view` |
| Search | `/search?q=...` | `GET` | Authenticated |
| Suppliers | `/suppliers`, `/suppliers/:id` | `GET`, `POST`, `DELETE` | `suppliers:*` |
| Purchases | `/purchases/orders`, `/orders/:id/approve` | `GET`, `POST` | `purchases:*` |
| Goods Receipt | `/purchases/goods-receipts` | `POST` | `purchases:create` (Idempotent) |
| Raw Inventory | `/inventory/raw`, `/raw/adjust`, `/raw/transfer` | `GET`, `POST` | `raw_inventory:*` |
| Stock Ledger | `/inventory/movements` | `GET` | `raw_inventory:view` |
| Processed Timber | `/inventory/processed` | `GET` | `processed_inventory:view` |
| Warehouses | `/warehouses`, `/warehouses/zones` | `GET`, `POST` | `warehouses:*` |
| Production | `/production/orders`, `/:id/stage`, `/:id/complete` | `GET`, `POST` | `production:*` |
| Quality Control | `/quality/inspections` | `GET`, `POST` | `quality:*` |
| CRM | `/crm/customers`, `/crm/leads`, `/leads/:id/stage` | `GET`, `POST`, `PATCH` | `crm:*` |
| Orders | `/orders`, `/orders/:id/reserve` | `GET`, `POST` | `orders:*` |
| Dispatch | `/dispatch` | `GET`, `POST` | `dispatch:*` |
| Finance | `/finance/expenses`, `/expenses/:id/approve` | `GET`, `POST` | `finance:*` |
| Finance | `/finance/payments`, `/payments/:id/reverse`, `/summary` | `GET`, `POST` | `finance:*` |
| HR & Payroll | `/hr/employees`, `/hr/attendance`, `/hr/payroll` | `GET`, `POST` | `hr:*` / `payroll:*` |
| Machinery | `/machinery`, `/machinery/maintenance` | `GET`, `POST` | `machinery:*` |
| Operations | `/operations/tasks`, `/tasks/:id/status`, `/approvals`, `/approvals/:id/review` | `GET`, `POST`, `PATCH` | `tasks:*` / `approvals:*` |
| Reports | `/reports/:reportType` | `GET` | `reports:view` |
