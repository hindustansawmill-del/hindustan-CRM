# Hindustan Saw Mill — Business Management System
## Architecture, Requirements Analysis, ERD, Route Map & Roadmap

**Organization:** Hindustan Saw Mill (Mysuru, India — Est. 1971)  
**Architecture:** Monorepo (`apps/web`, `apps/api`, `packages/shared`, `packages/ui`, `supabase/`)  
**Stack:** React + Vite + TypeScript + Tailwind CSS + shadcn/ui + Radix UI + Framer Motion | Node.js + Express + TypeScript + Zod | Supabase PostgreSQL + Auth + Storage + Realtime

---

## 1. Requirements Analysis & Scope Boundaries

### Core Purpose
A centralized, multi-branch, role-secured enterprise ERP & CRM operating system for daily sawmill and timber trading operations:
- **CRM & Orders:** Customer profiles, lead pipeline (table & Kanban), follow-ups, WhatsApp quick-links, customer orders, stock reservations, dispatch & proof of delivery.
- **Procurement & Raw Inventory:** Suppliers, purchase requests/orders, goods receipts (atomic stock entry), individual round-log & batch tracking, barcode/QR labels, stock movement ledger.
- **Timber Measurement:** Integrated multi-mode timber calculator (round logs with configurable commercial methods like Hoppus Quarter-Girth vs. Cylinder, square/rectangular/planks, batch rows, unit conversion, calculation history).
- **Production & Sawmill Processing:** Configurable production stages, work orders, Kanban stage board, raw-to-processed atomic conversion, recovery percentage, offcuts/sawdust/wastage, full batch traceability, processed timber catalog.
- **Warehouses & Quality:** Multi-warehouse & yard zone mapping, internal transfers with approvals, physical audits, incoming & processed QC inspections.
- **Internal Finance & HR:** Expense tracking, customer/supplier payment records, cash/bank books, ageing reports (explicitly distinguishing cash flow, order value, and estimated operational profit), employee profiles, attendance, payroll, machinery maintenance, tasks & configurable approvals.
- **BI & Smart Features:** Executive dashboard with real database aggregates, reporting centre with CSV/Excel/PDF exports, global search (`Ctrl/Cmd+K`), command palette, notifications, audit logs, and admin configuration.

### Explicit Scope Exclusions
- **No billing, invoice generation, GST management, GST returns, or tax filing modules.** Order summaries and payment receipts are strictly internal operational records.

---

## 2. Unresolved Business Rules (Requiring Stakeholder Confirmation / Configurable Defaults)

| # | Area | Question / Ambiguity | Configurable Default in Phase 1 |
|---|------|----------------------|---------------------------------|
| 1 | **Round-Log Volume Formula** | Indian timber trade commonly uses Hoppus Quarter-Girth `(G/4)^2 * L / 144` (CFT when girth in inches, length in feet) vs. true geometric cylinder `pi * r^2 * L`. | Support selectable `measurement_methods` in `organization_settings`; default to **Hoppus Quarter-Girth** and store method + version on every `measurement_records` and `raw_logs` row. Never mix methods silently. |
| 2 | **Negative Stock Policy** | Should any emergency dispatch or adjustment allow negative stock? | **Strictly prohibited** at the PostgreSQL function/trigger level; compensating adjustment transactions required. |
| 3 | **Approval Thresholds** | What monetary thresholds trigger General Manager / Owner approval for purchases, expenses, and payroll? | Configurable JSON rules in `approval_rules` by entity type, role, and `NUMERIC` amount threshold. |
| 4 | **Multi-Branch Stock Visibility** | Can Sales Executives in Branch A reserve stock in Branch B without a transfer? | Branch-scoped by default; cross-branch reservations require a warehouse transfer request + approval. |
| 5 | **Credit Limit Enforcement** | Should customer orders be blocked or warned when `outstanding_balance + order_value > credit_limit`? | Soft warning for Sales Executive; hard block unless Owner/GM overrides via approval. |
| 6 | **Demo vs. Live Data** | How is initial demonstration data separated from real Mysuru sawmill records? | `is_demo BOOLEAN DEFAULT false` on operational/master tables + admin filter & purge utility. |
| 7 | **Payroll Overtime & Daily Wage** | What overtime multiplier (1.5x vs 2.0x) and standard shift hours apply? | Configurable per `organization_settings` (default 8h shift, 1.5x overtime). |

---

## 3. Database Entity-Relationship Diagram

```mermaid
erDiagram
    organizations ||--o{ branches : has
    organizations ||--o{ organization_settings : configures
    organizations ||--o{ roles : defines
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : mapped_to
    organizations ||--o{ profiles : employs
    profiles ||--o{ user_roles : assigned

    branches ||--o{ warehouses : contains
    warehouses ||--o{ warehouse_zones : divides_into

    wood_species ||--o{ raw_logs : classifies
    timber_categories ||--o{ raw_logs : categorizes
    suppliers ||--o{ purchase_orders : supplies
    purchase_requests ||--o{ purchase_orders : converts_to
    purchase_orders ||--o{ purchase_order_items : contains
    purchase_orders ||--o{ goods_receipts : receives
    goods_receipts ||--o{ goods_receipt_items : records
    goods_receipt_items ||--o{ raw_logs : creates

    timber_batches ||--o{ raw_logs : groups
    warehouses ||--o{ raw_logs : stores
    raw_logs ||--o{ stock_movements : tracks

    production_orders ||--o{ production_inputs : consumes
    raw_logs ||--o{ production_inputs : fed_into
    production_orders ||--o{ production_outputs : produces
    production_orders ||--o{ production_stage_history : logs
    production_outputs ||--o{ finished_timber : creates

    customers ||--o{ leads : generates
    leads ||--o{ lead_activities : logs
    leads ||--o{ follow_ups : schedules
    customers ||--o{ customer_orders : places
    customer_orders ||--o{ customer_order_items : contains
    customer_orders ||--o{ stock_reservations : reserves
    customer_orders ||--o{ dispatches : ships
    dispatches ||--o{ dispatch_items : includes

    customers ||--o{ payment_records : pays
    suppliers ||--o{ payment_records : paid_to
    branches ||--o{ expenses : incurs
    employees ||--o{ attendance : logs
    employees ||--o{ payroll_records : paid
    machinery ||--o{ machine_maintenance : serviced
    profiles ||--o{ tasks : assigned
    profiles ||--o{ approvals : reviews
    organizations ||--o{ audit_logs : audits
```

---

## 4. Application Route Map

### Frontend Routes (`apps/web`)
- `/login`, `/forgot-password`, `/reset-password`, `/accept-invite` — Public Auth
- `/` — Executive Dashboard (KPIs, species/purchase/sales/expense/recovery charts, branch & date filters, alerts, recent activity)
- `/crm/customers` & `/crm/customers/:id` — Customer directory & 360° profile
- `/crm/leads` — Lead pipeline (Kanban & Table) + follow-ups
- `/suppliers` & `/suppliers/:id` — Supplier directory & comparison analytics
- `/purchases` — Purchase requests, purchase orders, goods receipts
- `/inventory/raw` & `/inventory/raw/:id` — Raw logs & batches, QR labels, stock ledger
- `/inventory/processed` — Finished & semi-finished timber (Table & Catalog)
- `/calculator` — Timber measurement & volume calculator
- `/production` & `/production/:id` — Work orders, Kanban stages, recovery & output
- `/orders` & `/orders/:id` — Customer orders, reservations, printable summary
- `/warehouses` — Multi-warehouse layout, zones, transfers, physical audits
- `/quality` — Incoming & processed quality inspections
- `/dispatch` — Delivery scheduling, vehicles, POD
- `/finance/expenses` — Expense tracking & approvals
- `/finance/payments` — Customer & supplier payments
- `/finance/reports` — Cash book, bank book, ageing, profitability
- `/hr/employees` — Employee directory
- `/hr/attendance` — Daily attendance & calendar
- `/hr/payroll` — Salary & daily-wage payroll
- `/machinery` — Equipment & preventive maintenance
- `/tasks` & `/approvals` — Task manager & centralized approval queue
- `/reports` — Business Intelligence & export centre
- `/settings` — Admin settings (company, branches, species, grades, roles, permissions, workflows, audit logs)

### Backend REST API Routes (`apps/api/src/modules`)
All prefixed with `/api/v1`:
- `GET /health` — Service & DB connectivity health check
- `/auth/*` — Session verification, profile, invite acceptance, MFA status
- `/organizations/*` — Org settings, branches, master data (species, categories, grades, units, methods, stages)
- `/roles/*` — Roles, permissions matrix, user role assignments
- `/dashboard/*` — Executive KPIs, charts, alerts, activity feed
- `/customers/*`, `/leads/*`, `/follow-ups/*` — CRM
- `/suppliers/*`, `/purchases/*`, `/goods-receipts/*` — Procurement
- `/inventory/raw/*`, `/inventory/processed/*`, `/stock-movements/*`, `/calculator/*` — Inventory & Calculator
- `/warehouses/*`, `/quality/*` — Warehouses & QC
- `/production/*` — Work orders, stage transitions, atomic completion
- `/orders/*`, `/dispatches/*` — Orders & logistics
- `/finance/*` — Expenses, payments, financial reports
- `/hr/*`, `/machinery/*`, `/tasks/*`, `/approvals/*`, `/reports/*`, `/notifications/*`, `/search/*`

---

## 5. Design System Specification

### Color Tokens (`packages/ui` & `apps/web/src/index.css`)
- `--color-primary-dark`: `#211D19` (Charcoal Bark — primary text, dark shell)
- `--color-walnut`: `#745039` (Walnut Brown — primary brand accent, active states)
- `--color-sandstone`: `#C4A477` (Sandstone — secondary accent, highlights, badges)
- `--color-ivory`: `#F6F3ED` (Ivory — light mode canvas background)
- `--color-surface`: `#FFFFFF` (White — elevated cards, tables, drawers)
- `--color-success`: `#49775A` (Forest Moss — positive metrics, accepted QC)
- `--color-muted`: `#78716C` (Stone — secondary labels, captions)
- `--color-error`: `#DC2626` (Crimson — alerts, rejections, destructive actions)

### Typography & Layout
- **Font:** `Inter` / `Geist` sans-serif; `tabular-nums` on all currency (`₹`), CFT, dimensions, and counts.
- **Shell:** Collapsible left sidebar (grouped by Operations, Commerce, Finance & HR, System), 56px top bar with breadcrumbs, `Ctrl/Cmd+K` global search trigger, branch selector, notification bell, theme toggle (Light/Dark), and user menu.
- **Motion:** Framer Motion with `useReducedMotion()` support; 150–220ms functional transitions.

---

## 6. Development Roadmap (7 Phases)

1. **Phase 1 — Foundation:** Monorepo, shared types/schemas, design system tokens, complete Supabase SQL schema + RLS + seed, Express API with JWT + RBAC + Zod + rate limiting, React App Shell + Auth + Executive Dashboard + Admin Settings + Vitest tests.
2. **Phase 2 — Core Timber Operations:** Suppliers, Purchase Requests/Orders, Atomic Goods Receipts, Round-Log Calculator, Raw Timber Inventory, Warehouses & Stock Movement Ledger.
3. **Phase 3 — Production:** Work Orders, Configurable Stage Kanban, Atomic Material Consumption & Output Generation, Processed Timber Inventory, Quality Control.
4. **Phase 4 — CRM & Orders:** Customers, Lead Kanban & Follow-ups, Customer Orders, Stock Reservations, Dispatch & Logistics.
5. **Phase 5 — Internal Finance:** Expenses, Payment Records, Cash/Bank Books, Ageing & Cost Analysis.
6. **Phase 6 — HR & Operations:** Employees, Attendance, Payroll, Machinery Maintenance, Tasks, Approvals, Notifications.
7. **Phase 7 — Reporting & Refinement:** BI Reports & Exports (CSV/Excel/PDF), Responsive Polish, Accessibility Audit, Playwright E2E, Deployment Guide.

---

## 7. Module Dependencies

```mermaid
flowchart TD
    Auth[Auth & RBAC] --> Settings[Org & Master Data Settings]
    Settings --> Warehouses[Warehouses & Zones]
    Settings --> Suppliers[Suppliers]
    Settings --> Customers[Customers & CRM]
    Suppliers --> Purchases[Purchases & Receiving]
    Warehouses --> Purchases
    Purchases --> RawInv[Raw Timber Inventory & Ledger]
    Calculator[Timber Calculator] --> RawInv
    RawInv --> Production[Production & Sawmill Processing]
    Production --> ProcessedInv[Processed Timber Inventory]
    Production --> QC[Quality Control]
    Customers --> Orders[Customer Orders & Reservations]
    ProcessedInv --> Orders
    RawInv --> Orders
    Orders --> Dispatch[Dispatch & Logistics]
    Purchases --> Finance[Internal Finance & Expenses]
    Orders --> Finance
    Production --> Finance
    Auth --> HR[HR, Attendance & Payroll]
    HR --> Finance
    Settings --> Machinery[Machinery & Maintenance]
    Auth --> Tasks[Tasks & Approvals]
    Finance --> BI[Reports & Executive Dashboard]
    RawInv --> BI
    Production --> BI
    Orders --> BI
```
