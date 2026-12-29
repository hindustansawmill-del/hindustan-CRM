# Hindustan Saw Mill — Business Management System

Enterprise ERP & CRM built for **Hindustan Saw Mill** (Mysuru, Karnataka — Est. 1971).

## Architecture
- `apps/web` — React 18, Vite, TypeScript, Tailwind CSS, Radix UI, Framer Motion, TanStack Query, Zustand, Recharts
- `apps/api` — Node.js, Express, TypeScript, Zod, Helmet, CORS, Rate Limiting, Supabase JWT & RBAC middleware
- `packages/shared` — Shared Zod schemas, RBAC roles/permissions, and verified timber measurement formulas
- `packages/ui` — Timber-inspired design system tokens (`#211D19`, `#745039`, `#C4A477`, `#F6F3ED`) and formatters
- `supabase/` — Normalized PostgreSQL migrations (`0001_initial_schema.sql`, `0002_rls_and_functions.sql`) and Mysuru demo `seed.sql`

> **Scope Note:** Billing, invoice generation, GST management, GST returns, and tax filing are intentionally excluded per system requirements.

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment**
   Copy `.env.example` to `.env` and fill in your Supabase Project URL, Anon Key, and (server-only) Service Role Key.
3. **Apply Database Migrations & Seed**
   Run `supabase/migrations/0001_initial_schema.sql`, `supabase/migrations/0002_rls_and_functions.sql`, and `supabase/seed.sql` in your Supabase SQL Editor or via Supabase CLI.
4. **Run Development Servers**
   ```bash
   npm run dev:api
   npm run dev:web
   ```
5. **Run Typecheck, Build, and Tests**
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
