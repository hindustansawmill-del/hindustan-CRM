# Hindustan Saw Mill ERP — Production Deployment, Admin & Backup Guide

## 1. Frontend Deployment (Vercel)
1. Connect the repository to **Vercel**.
2. Set **Root Directory** to `apps/web` (or configure build command at monorepo root):
   - **Build Command:** `cd ../.. && npm run build` (or `npm --workspace=@hindustan-erp/shared run build && npm --workspace=@hindustan-erp/ui run build && npm --workspace=@hindustan-erp/web run build`)
   - **Output Directory:** `dist`
3. Configure **Environment Variables** in Vercel:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_API_BASE_URL` (pointing to your production Express API, e.g., `https://api.hindustansawmill.in/api/v1`)
   - **NEVER** set `SUPABASE_SERVICE_ROLE_KEY` in Vercel frontend env vars.

---

## 2. Backend API Deployment (Node.js Hosting: Railway / Render / Fly.io)
1. Deploy from the monorepo root:
   - **Build Command:** `npm install && npm --workspace=@hindustan-erp/shared run build && npm --workspace=@hindustan-erp/api run build`
   - **Start Command:** `npm --workspace=@hindustan-erp/api run start`
2. Set **Environment Variables**:
   - `NODE_ENV=production`
   - `PORT=4000`
   - `CORS_ORIGIN=https://erp.hindustansawmill.in`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `RATE_LIMIT_WINDOW_MS=900000`
   - `RATE_LIMIT_MAX_REQUESTS=300`

---

## 3. Supabase Database & Administrator Setup
1. Run [full_setup.sql](file:///c:/Users/Admin/OneDrive/Desktop/tallycrm/supabase/full_setup.sql) and [grant_permissions_and_role_matrix.sql](file:///c:/Users/Admin/OneDrive/Desktop/tallycrm/supabase/grant_permissions_and_role_matrix.sql) in the Supabase SQL Editor.
2. Before going live with real Mysuru operations, remove demo rows (`is_demo = TRUE`):
   ```sql
   DELETE FROM public.expenses WHERE is_demo = TRUE;
   DELETE FROM public.customer_orders WHERE is_demo = TRUE;
   DELETE FROM public.finished_timber WHERE is_demo = TRUE;
   DELETE FROM public.production_orders WHERE is_demo = TRUE;
   DELETE FROM public.raw_logs WHERE is_demo = TRUE;
   DELETE FROM public.customers WHERE is_demo = TRUE;
   DELETE FROM public.suppliers WHERE is_demo = TRUE;
   DELETE FROM public.employees WHERE is_demo = TRUE;
   DELETE FROM public.machinery WHERE is_demo = TRUE;
   ```
3. Provision real staff accounts in **Supabase Auth → Users** and assign their `profiles` and `user_roles` rows.

---

## 4. Backup & Restoration Procedures
- **Automated Daily Backups:** Enable Supabase Point-in-Time Recovery (PITR) / daily snapshots in Supabase Project Settings.
- **Manual Logical Backup (`pg_dump`):**
  ```bash
  pg_dump "$SUPABASE_DB_CONNECTION_STRING" --format=custom --no-owner --file="hsm_backup_$(date +%Y%m%d).dump"
  ```
- **Restoration (`pg_restore`):**
  ```bash
  pg_restore --dbname="$SUPABASE_DB_CONNECTION_STRING" --clean --if-exists --no-owner hsm_backup_YYYYMMDD.dump
  ```
