-- ============================================================================
-- Hindustan Saw Mill — Purge All Demonstration / Seed Data (is_demo = TRUE)
-- Keeps Organization, Branches, Roles, Permissions, Master Data & Users intact.
-- ============================================================================

DELETE FROM public.payout_bills WHERE is_demo = TRUE;
DELETE FROM public.salesperson_collections WHERE is_demo = TRUE;
DELETE FROM public.expenses WHERE is_demo = TRUE;
DELETE FROM public.payment_records WHERE is_demo = TRUE;
DELETE FROM public.dispatches WHERE is_demo = TRUE;
DELETE FROM public.customer_orders WHERE is_demo = TRUE;
DELETE FROM public.leads WHERE is_demo = TRUE;
DELETE FROM public.customers WHERE is_demo = TRUE;
DELETE FROM public.finished_timber WHERE is_demo = TRUE;
DELETE FROM public.production_orders WHERE is_demo = TRUE;
DELETE FROM public.stock_movements WHERE is_demo = TRUE;
DELETE FROM public.raw_logs WHERE is_demo = TRUE;
DELETE FROM public.timber_batches WHERE is_demo = TRUE;
DELETE FROM public.goods_receipts WHERE is_demo = TRUE;
DELETE FROM public.purchase_orders WHERE is_demo = TRUE;
DELETE FROM public.purchase_requests WHERE is_demo = TRUE;
DELETE FROM public.suppliers WHERE is_demo = TRUE;
DELETE FROM public.employees WHERE is_demo = TRUE;
DELETE FROM public.attendance WHERE is_demo = TRUE;
DELETE FROM public.machinery WHERE is_demo = TRUE;
DELETE FROM public.tasks WHERE is_demo = TRUE;
