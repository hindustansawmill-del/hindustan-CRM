-- ============================================================================
-- COMBINED FULL SETUP: 0001_initial_schema + 0002_rls_and_functions + seed.sql
-- ============================================================================

-- ============================================================================
-- Hindustan Saw Mill â€” Business Management System (Mysuru, Est. 1971)
-- Migration 0001: Normalized Core Relational Schema
-- Notes:
--   * Strictly excludes billing, invoicing, GST, and tax filing tables.
--   * Uses NUMERIC for all monetary, measurement, and volume columns.
--   * Prohibits silent overwrites of stock movements & financial postings.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Trigger helper for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. ORGANIZATIONS & SETTINGS
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  established_year INTEGER DEFAULT 1971,
  headquarters_city TEXT NOT NULL DEFAULT 'Mysuru',
  headquarters_state TEXT NOT NULL DEFAULT 'Karnataka',
  logo_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.organization_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL DEFAULT 'Hindustan Saw Mill',
  tagline TEXT NOT NULL DEFAULT 'Timber & Sawmill Operations â€” Mysuru (Est. 1971)',
  financial_year_start_month SMALLINT NOT NULL DEFAULT 4 CHECK (financial_year_start_month BETWEEN 1 AND 12),
  default_round_log_method TEXT NOT NULL DEFAULT 'hoppus_quarter_girth' CHECK (default_round_log_method IN ('hoppus_quarter_girth', 'geometric_cylinder')),
  default_length_unit TEXT NOT NULL DEFAULT 'feet' CHECK (default_length_unit IN ('inches', 'feet', 'cm', 'meters')),
  overtime_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.50,
  standard_shift_hours NUMERIC(4,2) NOT NULL DEFAULT 8.00,
  allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE CHECK (allow_negative_stock = FALSE),
  primary_color TEXT NOT NULL DEFAULT '#211D19',
  accent_color TEXT NOT NULL DEFAULT '#745039',
  numbering_formats JSONB NOT NULL DEFAULT '{"log":"HSM-LOG-{YYYY}-{SEQ}","batch":"HSM-BCH-{YYYY}-{SEQ}","po":"HSM-PO-{YYYY}-{SEQ}","grn":"HSM-GRN-{YYYY}-{SEQ}","wo":"HSM-WO-{YYYY}-{SEQ}","order":"HSM-ORD-{YYYY}-{SEQ}","dispatch":"HSM-DSP-{YYYY}-{SEQ}"}'::jsonb,
  production_stages JSONB NOT NULL DEFAULT '["Raw Timber Received","Inspection","Debarking","Sawing & Cutting","Drying & Seasoning","Processing & Finishing","Quality Inspection","Storage"]'::jsonb,
  order_stages JSONB NOT NULL DEFAULT '["Order Received","Approved","Stock Reserved","Processing Required","Ready for Dispatch","Dispatched","Delivered","Completed"]'::jsonb,
  notification_preferences JSONB NOT NULL DEFAULT '{"low_stock":true,"overdue_payments":true,"maintenance_due":true,"pending_approvals":true}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID
);

CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Mysuru',
  state TEXT NOT NULL DEFAULT 'Karnataka',
  address TEXT,
  phone TEXT,
  is_headquarters BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

-- 2. RBAC: ROLES, PERMISSIONS, PROFILES
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('view', 'create', 'edit', 'archive', 'approve', 'export', 'manage')),
  description TEXT,
  UNIQUE (module, action)
);

CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  default_branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  dashboard_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by UUID REFERENCES public.profiles(id),
  UNIQUE (user_id, role_id, branch_id)
);

-- 3. MASTER DATA: SPECIES, CATEGORIES, GRADES, WAREHOUSES
CREATE TABLE public.wood_species (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  scientific_name TEXT,
  origin_region TEXT,
  default_density_kg_m3 NUMERIC(8,2),
  low_stock_threshold_cft NUMERIC(12,4) NOT NULL DEFAULT 100,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE TABLE public.timber_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, name)
);

CREATE TABLE public.quality_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (organization_id, code)
);

CREATE TABLE public.warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  capacity_cft NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (capacity_cft >= 0),
  address TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE TABLE public.warehouse_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  zone_type TEXT NOT NULL CHECK (zone_type IN ('raw_timber', 'processed_timber', 'drying', 'reserved_orders', 'scrap', 'general')),
  capacity_cft NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (capacity_cft >= 0),
  layout_coords JSONB DEFAULT '{"x":0,"y":0,"w":1,"h":1}'::jsonb,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (warehouse_id, code)
);

-- 4. SUPPLIERS & PROCUREMENT
CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  supplier_code TEXT NOT NULL,
  name TEXT NOT NULL,
  company_name TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  source_location TEXT,
  species_supplied TEXT[] DEFAULT '{}',
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  quality_rating NUMERIC(3,2) DEFAULT 4.50 CHECK (quality_rating BETWEEN 0 AND 5),
  delivery_score NUMERIC(5,2) DEFAULT 95.00 CHECK (delivery_score BETWEEN 0 AND 100),
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, supplier_code)
);

CREATE TABLE public.purchase_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  request_number TEXT NOT NULL,
  requested_by UUID REFERENCES public.profiles(id),
  species_id UUID REFERENCES public.wood_species(id),
  requested_volume_cft NUMERIC(12,4) NOT NULL CHECK (requested_volume_cft > 0),
  required_by_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'converted')),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, request_number)
);

CREATE TABLE public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  po_number TEXT NOT NULL,
  purchase_request_id UUID REFERENCES public.purchase_requests(id),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_delivery_date DATE,
  vehicle_number TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  timber_source TEXT,
  transport_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (transport_cost >= 0),
  loading_unloading_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (loading_unloading_cost >= 0),
  other_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('draft', 'pending_approval', 'approved', 'partially_received', 'received', 'completed', 'cancelled')),
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, po_number)
);

CREATE TABLE public.purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  category_id UUID REFERENCES public.timber_categories(id),
  expected_logs_count INTEGER NOT NULL DEFAULT 1 CHECK (expected_logs_count > 0),
  expected_volume_cft NUMERIC(12,4) NOT NULL CHECK (expected_volume_cft > 0),
  unit_rate_per_cft NUMERIC(14,2) NOT NULL CHECK (unit_rate_per_cft >= 0),
  line_total NUMERIC(14,2) NOT NULL CHECK (line_total >= 0),
  received_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (received_volume_cft >= 0)
);

CREATE TABLE public.goods_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  grn_number TEXT NOT NULL,
  purchase_order_id UUID NOT NULL REFERENCES public.purchase_orders(id),
  received_date DATE NOT NULL DEFAULT CURRENT_DATE,
  vehicle_number TEXT,
  driver_details TEXT,
  inspection_status TEXT NOT NULL DEFAULT 'pending' CHECK (inspection_status IN ('pending', 'inspected', 'posted')),
  idempotency_key TEXT UNIQUE,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  received_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, grn_number)
);

CREATE TABLE public.goods_receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goods_receipt_id UUID NOT NULL REFERENCES public.goods_receipts(id) ON DELETE CASCADE,
  po_item_id UUID REFERENCES public.purchase_order_items(id),
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  accepted_logs_count INTEGER NOT NULL DEFAULT 0 CHECK (accepted_logs_count >= 0),
  rejected_logs_count INTEGER NOT NULL DEFAULT 0 CHECK (rejected_logs_count >= 0),
  accepted_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (accepted_volume_cft >= 0),
  rejected_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (rejected_volume_cft >= 0),
  rejection_reason TEXT
);

-- 5. RAW TIMBER INVENTORY, CALCULATOR & STOCK LEDGER
CREATE TABLE public.timber_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  batch_code TEXT NOT NULL,
  supplier_id UUID REFERENCES public.suppliers(id),
  goods_receipt_id UUID REFERENCES public.goods_receipts(id),
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_logs INTEGER NOT NULL DEFAULT 0,
  total_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (total_volume_cft >= 0),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, batch_code)
);

CREATE TABLE public.raw_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  zone_id UUID REFERENCES public.warehouse_zones(id),
  log_code TEXT NOT NULL,
  batch_id UUID REFERENCES public.timber_batches(id),
  supplier_id UUID REFERENCES public.suppliers(id),
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  category_id UUID REFERENCES public.timber_categories(id),
  grade_id UUID REFERENCES public.quality_grades(id),
  source_location TEXT,
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  length_value NUMERIC(10,4) NOT NULL CHECK (length_value > 0),
  length_unit TEXT NOT NULL DEFAULT 'feet',
  girth_value NUMERIC(10,4),
  diameter_value NUMERIC(10,4),
  cross_section_unit TEXT NOT NULL DEFAULT 'inches',
  measurement_method TEXT NOT NULL DEFAULT 'hoppus_quarter_girth',
  formula_version TEXT NOT NULL DEFAULT '1.0.0',
  volume_cft NUMERIC(12,4) NOT NULL CHECK (volume_cft > 0),
  available_volume_cft NUMERIC(12,4) NOT NULL CHECK (available_volume_cft >= 0),
  purchase_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (purchase_cost >= 0),
  allocated_transport_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (allocated_transport_cost >= 0),
  total_landed_cost NUMERIC(14,2) GENERATED ALWAYS AS (purchase_cost + allocated_transport_cost) STORED,
  moisture_content_pct NUMERIC(5,2),
  quality_condition TEXT DEFAULT 'Good',
  photo_url TEXT,
  qr_code_payload TEXT,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'reserved', 'allocated_to_production', 'in_processing', 'processed', 'rejected', 'damaged', 'dispatched')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, log_code)
);

CREATE TABLE public.measurement_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id),
  shape TEXT NOT NULL CHECK (shape IN ('round_log', 'square', 'rectangular', 'plank')),
  measurement_method TEXT NOT NULL,
  formula_version TEXT NOT NULL DEFAULT '1.0.0',
  inputs_json JSONB NOT NULL,
  total_volume_cft NUMERIC(12,4) NOT NULL CHECK (total_volume_cft >= 0),
  total_volume_cbm NUMERIC(12,4) NOT NULL CHECK (total_volume_cbm >= 0),
  rate_per_cft NUMERIC(14,2),
  estimated_value NUMERIC(14,2),
  linked_raw_log_id UUID REFERENCES public.raw_logs(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable Stock Movement Ledger
CREATE TABLE public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  item_type TEXT NOT NULL CHECK (item_type IN ('raw_log', 'finished_timber')),
  raw_log_id UUID REFERENCES public.raw_logs(id),
  finished_timber_id UUID, -- FK added after finished_timber table
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase_receipt', 'warehouse_transfer_out', 'warehouse_transfer_in', 'production_consumption', 'production_output', 'order_reservation', 'order_release', 'dispatch', 'adjustment_in', 'adjustment_out', 'return')),
  quantity_delta NUMERIC(12,4) NOT NULL DEFAULT 0,
  volume_cft_delta NUMERIC(12,4) NOT NULL,
  reference_type TEXT,
  reference_id UUID,
  reason TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. PRODUCTION & PROCESSED TIMBER
CREATE TABLE public.machinery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  machine_code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  manufacturer TEXT,
  installation_date DATE,
  status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'under_maintenance', 'breakdown', 'inactive')),
  last_maintenance_date DATE,
  next_service_date DATE,
  operating_hours NUMERIC(10,2) NOT NULL DEFAULT 0,
  assigned_operator_id UUID REFERENCES public.profiles(id),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, machine_code)
);

CREATE TABLE public.production_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  work_order_number TEXT NOT NULL,
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  assigned_machine_id UUID REFERENCES public.machinery(id),
  supervisor_id UUID REFERENCES public.profiles(id),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  current_stage TEXT NOT NULL DEFAULT 'Raw Timber Received',
  required_output_specs JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_input_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0,
  total_output_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0,
  recovery_percentage NUMERIC(6,2) NOT NULL DEFAULT 0,
  processing_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  labour_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  scheduled_start_date DATE,
  actual_start_date DATE,
  expected_completion_date DATE,
  actual_completion_date DATE,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'cancelled')),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, work_order_number)
);

CREATE TABLE public.production_inputs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  production_order_id UUID NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  raw_log_id UUID NOT NULL REFERENCES public.raw_logs(id),
  consumed_volume_cft NUMERIC(12,4) NOT NULL CHECK (consumed_volume_cft > 0),
  consumed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (production_order_id, raw_log_id)
);

CREATE TABLE public.production_outputs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  production_order_id UUID NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  output_type TEXT NOT NULL CHECK (output_type IN ('finished_timber', 'reusable_offcut', 'sawdust', 'scrap', 'rejected')),
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  grade_id UUID REFERENCES public.quality_grades(id),
  length_ft NUMERIC(10,4),
  width_in NUMERIC(10,4),
  thickness_in NUMERIC(10,4),
  pieces_count INTEGER NOT NULL DEFAULT 0,
  volume_cft NUMERIC(12,4) NOT NULL CHECK (volume_cft >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.production_stage_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  production_order_id UUID NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles(id),
  notes TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.finished_timber (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  zone_id UUID REFERENCES public.warehouse_zones(id),
  product_code TEXT NOT NULL,
  production_order_id UUID REFERENCES public.production_orders(id),
  source_raw_log_ids UUID[] DEFAULT '{}',
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  grade_id UUID REFERENCES public.quality_grades(id),
  length_ft NUMERIC(10,4) NOT NULL CHECK (length_ft > 0),
  width_in NUMERIC(10,4) NOT NULL CHECK (width_in > 0),
  thickness_in NUMERIC(10,4) NOT NULL CHECK (thickness_in > 0),
  quantity_pieces INTEGER NOT NULL DEFAULT 0 CHECK (quantity_pieces >= 0),
  reserved_pieces INTEGER NOT NULL DEFAULT 0 CHECK (reserved_pieces >= 0),
  volume_cft NUMERIC(12,4) NOT NULL CHECK (volume_cft >= 0),
  moisture_content_pct NUMERIC(5,2),
  unit_cost_per_cft NUMERIC(14,2) NOT NULL DEFAULT 0,
  selling_price_per_cft NUMERIC(14,2) NOT NULL DEFAULT 0,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'partially_reserved', 'reserved', 'dispatched')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, product_code)
);

ALTER TABLE public.stock_movements
  ADD CONSTRAINT fk_stock_movements_finished_timber
  FOREIGN KEY (finished_timber_id) REFERENCES public.finished_timber(id);

CREATE TABLE public.quality_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  inspection_type TEXT NOT NULL CHECK (inspection_type IN ('incoming_raw', 'processed_timber')),
  reference_id UUID NOT NULL,
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  grade_id UUID REFERENCES public.quality_grades(id),
  moisture_content_pct NUMERIC(5,2),
  has_cracks BOOLEAN NOT NULL DEFAULT FALSE,
  has_warping BOOLEAN NOT NULL DEFAULT FALSE,
  has_insect_damage BOOLEAN NOT NULL DEFAULT FALSE,
  surface_defects TEXT,
  accepted_qty NUMERIC(12,4) NOT NULL DEFAULT 0,
  rejected_qty NUMERIC(12,4) NOT NULL DEFAULT 0,
  inspector_id UUID REFERENCES public.profiles(id),
  notes TEXT,
  inspected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. CRM, ORDERS & DISPATCH
CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_code TEXT NOT NULL,
  name TEXT NOT NULL,
  company_name TEXT,
  category TEXT NOT NULL DEFAULT 'Individual customer',
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  contact_person TEXT,
  preferred_species TEXT[] DEFAULT '{}',
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
  credit_terms_days INTEGER NOT NULL DEFAULT 15,
  outstanding_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  assigned_sales_exec_id UUID REFERENCES public.profiles(id),
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, customer_code)
);

CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  customer_id UUID REFERENCES public.customers(id),
  title TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'New Enquiry' CHECK (stage IN ('New Enquiry', 'Contacted', 'Requirements Collected', 'Price Discussed', 'Negotiation', 'Order Confirmed', 'Completed', 'Lost', 'On Hold')),
  required_species_id UUID REFERENCES public.wood_species(id),
  required_volume_cft NUMERIC(12,4),
  required_dimensions TEXT,
  estimated_value NUMERIC(14,2) DEFAULT 0,
  source TEXT,
  probability_pct SMALLINT DEFAULT 25 CHECK (probability_pct BETWEEN 0 AND 100),
  expected_closing_date DATE,
  next_follow_up_date DATE,
  assigned_to UUID REFERENCES public.profiles(id),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES public.profiles(id),
  channel TEXT NOT NULL CHECK (channel IN ('call', 'meeting', 'whatsapp', 'email', 'site_visit')),
  due_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'overdue', 'cancelled')),
  notes TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.customer_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  order_number TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  lead_id UUID REFERENCES public.leads(id),
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_delivery_date DATE,
  status TEXT NOT NULL DEFAULT 'Order Received' CHECK (status IN ('Order Received', 'Approved', 'Stock Reserved', 'Processing Required', 'Ready for Dispatch', 'Dispatched', 'Delivered', 'Completed', 'Cancelled')),
  total_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0,
  total_order_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  advance_received NUMERIC(14,2) NOT NULL DEFAULT 0,
  outstanding_amount NUMERIC(14,2) GENERATED ALWAYS AS (GREATEST(total_order_value - advance_received, 0)) STORED,
  delivery_address TEXT,
  assigned_salesperson_id UUID REFERENCES public.profiles(id),
  special_requirements TEXT,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, order_number)
);

CREATE TABLE public.customer_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.customer_orders(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES public.wood_species(id),
  dimensions_spec TEXT,
  quantity_pieces INTEGER NOT NULL DEFAULT 1,
  required_volume_cft NUMERIC(12,4) NOT NULL CHECK (required_volume_cft > 0),
  agreed_rate_per_cft NUMERIC(14,2) NOT NULL CHECK (agreed_rate_per_cft >= 0),
  line_total NUMERIC(14,2) NOT NULL CHECK (line_total >= 0),
  fulfilled_volume_cft NUMERIC(12,4) NOT NULL DEFAULT 0
);

CREATE TABLE public.stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.customer_orders(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('raw_log', 'finished_timber')),
  raw_log_id UUID REFERENCES public.raw_logs(id),
  finished_timber_id UUID REFERENCES public.finished_timber(id),
  reserved_volume_cft NUMERIC(12,4) NOT NULL CHECK (reserved_volume_cft > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fulfilled', 'released')),
  reserved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  dispatch_number TEXT NOT NULL,
  order_id UUID NOT NULL REFERENCES public.customer_orders(id),
  dispatch_date DATE NOT NULL DEFAULT CURRENT_DATE,
  vehicle_number TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  driver_phone TEXT,
  transporter_name TEXT,
  destination_address TEXT NOT NULL,
  delivery_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_transit', 'delivered', 'partial_return')),
  pod_url TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, dispatch_number)
);

CREATE TABLE public.dispatch_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id UUID NOT NULL REFERENCES public.dispatches(id) ON DELETE CASCADE,
  order_item_id UUID REFERENCES public.customer_order_items(id),
  finished_timber_id UUID REFERENCES public.finished_timber(id),
  raw_log_id UUID REFERENCES public.raw_logs(id),
  dispatched_pieces INTEGER NOT NULL DEFAULT 0,
  dispatched_volume_cft NUMERIC(12,4) NOT NULL CHECK (dispatched_volume_cft > 0)
);

-- 8. INTERNAL FINANCE (NO BILLING/INVOICING/GST)
CREATE TABLE public.expense_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (organization_id, name)
);

CREATE TABLE public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category_id UUID NOT NULL REFERENCES public.expense_categories(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'upi', 'cheque')),
  paid_to TEXT NOT NULL,
  related_po_id UUID REFERENCES public.purchase_orders(id),
  related_production_id UUID REFERENCES public.production_orders(id),
  description TEXT,
  receipt_url TEXT,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  approved_by UUID REFERENCES public.profiles(id),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  payment_direction TEXT NOT NULL CHECK (payment_direction IN ('inflow_customer', 'outflow_supplier', 'refund')),
  customer_id UUID REFERENCES public.customers(id),
  supplier_id UUID REFERENCES public.suppliers(id),
  customer_order_id UUID REFERENCES public.customer_orders(id),
  purchase_order_id UUID REFERENCES public.purchase_orders(id),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'upi', 'cheque')),
  reference_number TEXT,
  notes TEXT,
  is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  reverses_payment_id UUID REFERENCES public.payment_records(id),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. HR, ATTENDANCE, PAYROLL & MAINTENANCE
CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  profile_id UUID REFERENCES public.profiles(id),
  employee_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  department TEXT NOT NULL,
  designation TEXT NOT NULL,
  joining_date DATE NOT NULL,
  employment_type TEXT NOT NULL CHECK (employment_type IN ('monthly_salary', 'daily_wage', 'contract')),
  base_pay_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  emergency_contact TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, employee_code)
);

CREATE TABLE public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'leave')),
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  overtime_hours NUMERIC(5,2) NOT NULL DEFAULT 0,
  correction_approved BOOLEAN DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (employee_id, attendance_date)
);

CREATE TABLE public.payroll_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  employee_id UUID NOT NULL REFERENCES public.employees(id),
  pay_period_start DATE NOT NULL,
  pay_period_end DATE NOT NULL,
  base_earned NUMERIC(14,2) NOT NULL DEFAULT 0,
  overtime_pay NUMERIC(14,2) NOT NULL DEFAULT 0,
  bonuses NUMERIC(14,2) NOT NULL DEFAULT 0,
  advances_deducted NUMERIC(14,2) NOT NULL DEFAULT 0,
  other_deductions NUMERIC(14,2) NOT NULL DEFAULT 0,
  net_payable NUMERIC(14,2) NOT NULL DEFAULT 0,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'paid')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.machine_maintenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  machine_id UUID NOT NULL REFERENCES public.machinery(id) ON DELETE CASCADE,
  maintenance_type TEXT NOT NULL CHECK (maintenance_type IN ('preventive', 'breakdown', 'repair')),
  reported_date DATE NOT NULL DEFAULT CURRENT_DATE,
  completed_date DATE,
  downtime_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  spare_parts_used TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. TASKS, APPROVALS, NOTIFICATIONS, ATTACHMENTS, AUDIT LOGS
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id),
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'done')),
  due_date DATE,
  assigned_to UUID REFERENCES public.profiles(id),
  created_by UUID REFERENCES public.profiles(id),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('purchase_order', 'expense', 'stock_adjustment', 'warehouse_transfer', 'customer_order', 'payroll', 'attendance_correction')),
  entity_id UUID NOT NULL,
  requested_amount NUMERIC(14,2),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by UUID REFERENCES public.profiles(id),
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  comments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('low_stock', 'overdue_payment', 'maintenance_due', 'pending_approval', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link_path TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  file_name TEXT NOT NULL,
  storage_bucket TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT,
  uploaded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  before_state JSONB,
  after_state JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES FOR HIGH-FREQUENCY QUERIES
CREATE INDEX idx_raw_logs_org_status ON public.raw_logs(organization_id, status);
CREATE INDEX idx_raw_logs_species ON public.raw_logs(species_id);
CREATE INDEX idx_finished_timber_org_status ON public.finished_timber(organization_id, status);
CREATE INDEX idx_stock_movements_org_created ON public.stock_movements(organization_id, created_at DESC);
CREATE INDEX idx_customer_orders_org_status ON public.customer_orders(organization_id, status);
CREATE INDEX idx_leads_org_stage ON public.leads(organization_id, stage);
CREATE INDEX idx_expenses_org_date ON public.expenses(organization_id, expense_date DESC);
CREATE INDEX idx_payment_records_org_date ON public.payment_records(organization_id, payment_date DESC);
CREATE INDEX idx_audit_logs_org_created ON public.audit_logs(organization_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);


-- ============================================================================
-- Hindustan Saw Mill â€” Migration 0002: RLS Policies, Immutable Ledger Triggers,
-- Transactional Functions & Analytical Reporting Views
-- ============================================================================

-- 1. SECURITY DEFINER HELPERS FOR RLS
CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.user_has_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid()
      AND (
        r.code IN ('super_admin', 'owner')
        OR (p.module = p_module AND p.action IN (p_action, 'manage'))
      )
  );
$$;

-- 2. IMMUTABILITY TRIGGERS (Prevent silent deletion/overwrites of ledgers)
CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Ledger records in % are immutable. Create a compensating transaction instead.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_stock_movements_immutable
  BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

-- Prevent negative available volume on raw_logs
CREATE OR REPLACE FUNCTION public.enforce_non_negative_raw_log()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.available_volume_cft < 0 THEN
    RAISE EXCEPTION 'Negative raw timber inventory is prohibited (log_code: %)', NEW.log_code;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_raw_logs_non_negative
  BEFORE INSERT OR UPDATE ON public.raw_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_non_negative_raw_log();

-- 3. ANALYTICAL VIEWS FOR EXECUTIVE DASHBOARD
CREATE OR REPLACE VIEW public.v_species_stock_summary AS
SELECT
  ws.organization_id,
  ws.id AS species_id,
  ws.code AS species_code,
  ws.name AS species_name,
  ws.low_stock_threshold_cft,
  COALESCE(SUM(rl.available_volume_cft) FILTER (WHERE rl.status IN ('available', 'reserved')), 0) AS raw_available_cft,
  COALESCE(SUM(rl.total_landed_cost) FILTER (WHERE rl.status IN ('available', 'reserved')), 0) AS raw_valuation,
  COALESCE((
    SELECT SUM(ft.volume_cft)
    FROM public.finished_timber ft
    WHERE ft.species_id = ws.id AND ft.status IN ('available', 'partially_reserved', 'reserved')
  ), 0) AS processed_available_cft
FROM public.wood_species ws
LEFT JOIN public.raw_logs rl ON rl.species_id = ws.id
WHERE ws.is_archived = FALSE
GROUP BY ws.organization_id, ws.id, ws.code, ws.name, ws.low_stock_threshold_cft;

CREATE OR REPLACE VIEW public.v_low_stock_alerts AS
SELECT
  organization_id,
  species_id,
  species_code,
  species_name,
  raw_available_cft,
  low_stock_threshold_cft
FROM public.v_species_stock_summary
WHERE raw_available_cft < low_stock_threshold_cft;

CREATE OR REPLACE VIEW public.v_warehouse_utilization AS
SELECT
  w.organization_id,
  w.branch_id,
  w.id AS warehouse_id,
  w.code,
  w.name,
  w.capacity_cft,
  COALESCE(SUM(rl.available_volume_cft) FILTER (WHERE rl.status IN ('available', 'reserved', 'in_processing')), 0)
    + COALESCE((SELECT SUM(ft.volume_cft) FROM public.finished_timber ft WHERE ft.warehouse_id = w.id AND ft.status <> 'dispatched'), 0) AS occupied_cft
FROM public.warehouses w
LEFT JOIN public.raw_logs rl ON rl.warehouse_id = w.id
WHERE w.is_archived = FALSE
GROUP BY w.organization_id, w.branch_id, w.id, w.code, w.name, w.capacity_cft;

-- 4. ENABLE ROW LEVEL SECURITY ON ALL CORE TABLES
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'organizations','organization_settings','branches','roles','profiles','user_roles',
    'wood_species','timber_categories','quality_grades','warehouses','warehouse_zones',
    'suppliers','purchase_requests','purchase_orders','purchase_order_items',
    'goods_receipts','goods_receipt_items','timber_batches','raw_logs','measurement_records',
    'stock_movements','stock_reservations','machinery','production_orders','production_inputs',
    'production_outputs','production_stage_history','finished_timber','quality_inspections',
    'customers','leads','lead_activities','follow_ups','customer_orders','customer_order_items',
    'dispatches','dispatch_items','expense_categories','expenses','payment_records',
    'employees','attendance','payroll_records','machine_maintenance','tasks','approvals',
    'notifications','attachments','audit_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Organization-level isolation policies
CREATE POLICY org_select ON public.organizations
  FOR SELECT USING (id = public.current_user_org_id());

CREATE POLICY org_settings_select ON public.organization_settings
  FOR SELECT USING (organization_id = public.current_user_org_id());

CREATE POLICY org_settings_update ON public.organization_settings
  FOR UPDATE USING (
    organization_id = public.current_user_org_id()
    AND public.user_has_permission('settings', 'edit')
  );

CREATE POLICY branches_org_isolation ON public.branches
  FOR ALL USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

CREATE POLICY profiles_org_isolation ON public.profiles
  FOR SELECT USING (organization_id = public.current_user_org_id());

CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE USING (id = auth.uid());

-- Generic org-scoped read/write policies for primary operational tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'wood_species','timber_categories','quality_grades','warehouses',
    'suppliers','purchase_requests','purchase_orders','goods_receipts',
    'timber_batches','raw_logs','measurement_records','stock_movements',
    'stock_reservations','machinery','production_orders','finished_timber',
    'quality_inspections','customers','leads','follow_ups','customer_orders',
    'dispatches','expense_categories','expenses','payment_records',
    'employees','attendance','payroll_records','machine_maintenance',
    'tasks','approvals','notifications','attachments','audit_logs'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I_org_read ON public.%I FOR SELECT USING (organization_id = public.current_user_org_id());',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_org_insert ON public.%I FOR INSERT WITH CHECK (organization_id = public.current_user_org_id());',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_org_update ON public.%I FOR UPDATE USING (organization_id = public.current_user_org_id());',
      tbl, tbl
    );
  END LOOP;
END $$;


-- ============================================================================
-- Hindustan Saw Mill â€” Realistic Mysuru Sawmill Demo Seed Data
-- Note: Operational demo rows are flagged with is_demo = TRUE so administrators
--       can distinguish and purge demonstration records before go-live.
-- ============================================================================

DO $$
DECLARE
  v_org_id UUID := '11111111-1111-1111-1111-111111111101';
  v_branch_hq UUID := '22222222-2222-2222-2222-222222222201';
  v_branch_ind UUID := '22222222-2222-2222-2222-222222222202';
  v_wh_main UUID := '33333333-3333-3333-3333-333333333301';
  v_wh_dry UUID := '33333333-3333-3333-3333-333333333302';
  v_sp_teak UUID := '44444444-4444-4444-4444-444444444401';
  v_sp_honne UUID := '44444444-4444-4444-4444-444444444402';
  v_sp_nandi UUID := '44444444-4444-4444-4444-444444444403';
  v_sp_sal UUID := '44444444-4444-4444-4444-444444444404';
  v_sp_silver UUID := '44444444-4444-4444-4444-444444444405';
  v_sup_1 UUID := '55555555-5555-5555-5555-555555555501';
  v_sup_2 UUID := '55555555-5555-5555-5555-555555555502';
  v_cust_1 UUID := '66666666-6666-6666-6666-666666666601';
  v_cust_2 UUID := '66666666-6666-6666-6666-666666666602';
  v_exp_cat_1 UUID := '77777777-7777-7777-7777-777777777701';
  v_exp_cat_2 UUID := '77777777-7777-7777-7777-777777777702';
  v_exp_cat_3 UUID := '77777777-7777-7777-7777-777777777703';
  v_machine_1 UUID := '88888888-8888-8888-8888-888888888801';
BEGIN
  -- Organization
  INSERT INTO public.organizations (id, name, slug, established_year, headquarters_city, headquarters_state)
  VALUES (v_org_id, 'Hindustan Saw Mill', 'hindustan-saw-mill', 1971, 'Mysuru', 'Karnataka')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.organization_settings (organization_id, company_name, tagline)
  VALUES (v_org_id, 'Hindustan Saw Mill', 'Precision Timber & Sawmill Operations â€” Mysuru (Est. 1971)')
  ON CONFLICT (organization_id) DO NOTHING;

  -- Branches
  INSERT INTO public.branches (id, organization_id, code, name, city, state, address, phone, is_headquarters)
  VALUES
    (v_branch_hq, v_org_id, 'MYS-HQ', 'Mysuru Main Yard â€” Bannimantap', 'Mysuru', 'Karnataka', 'Bamboo Bazar, Bannimantap, Mysuru 570015', '+91 821 249 1971', TRUE),
    (v_branch_ind, v_org_id, 'MYS-IND', 'Hebbal Industrial Sawmill Unit', 'Mysuru', 'Karnataka', 'Plot 42, Hebbal Industrial Area, Mysuru 570016', '+91 821 240 1971', FALSE)
  ON CONFLICT (id) DO NOTHING;

  -- Roles
  INSERT INTO public.roles (organization_id, code, name, description, is_system) VALUES
    (v_org_id, 'super_admin', 'Super Admin', 'Full platform and security administration', TRUE),
    (v_org_id, 'owner', 'Owner', 'Business owner with full operational and financial authority', TRUE),
    (v_org_id, 'general_manager', 'General Manager', 'Overall operations, approvals, and branch management', TRUE),
    (v_org_id, 'accountant', 'Accountant', 'Expenses, payments, cash/bank books, and financial reports', TRUE),
    (v_org_id, 'sales_executive', 'Sales Executive', 'CRM, leads, follow-ups, and customer orders', TRUE),
    (v_org_id, 'purchase_manager', 'Purchase Manager', 'Suppliers, purchase requests, POs, and goods receiving', TRUE),
    (v_org_id, 'inventory_manager', 'Inventory Manager', 'Raw & processed timber stock, audits, and adjustments', TRUE),
    (v_org_id, 'production_supervisor', 'Production Supervisor', 'Sawmill work orders, stages, and recovery tracking', TRUE),
    (v_org_id, 'warehouse_manager', 'Warehouse Manager', 'Yard zones, transfers, and dispatch loading', TRUE),
    (v_org_id, 'hr_manager', 'HR Manager', 'Employees, attendance, and payroll preparation', TRUE),
    (v_org_id, 'employee', 'Employee', 'Standard operational staff access', TRUE),
    (v_org_id, 'read_only_auditor', 'Read-only Auditor', 'View and export audit trail across modules', TRUE)
  ON CONFLICT (organization_id, code) DO NOTHING;

  -- Permissions Catalog
  INSERT INTO public.permissions (module, action, description)
  SELECT m, a, m || ' - ' || a
  FROM unnest(ARRAY[
    'dashboard','crm','suppliers','purchases','raw_inventory','processed_inventory',
    'calculator','production','orders','warehouses','quality','dispatch',
    'finance','hr','payroll','machinery','tasks','approvals','reports','settings','audit_logs'
  ]) AS m
  CROSS JOIN unnest(ARRAY['view','create','edit','archive','approve','export','manage']) AS a
  ON CONFLICT (module, action) DO NOTHING;

  -- Wood Species
  INSERT INTO public.wood_species (id, organization_id, code, name, scientific_name, origin_region, default_density_kg_m3, low_stock_threshold_cft)
  VALUES
    (v_sp_teak, v_org_id, 'TEAK', 'Nilambur & Burma Teak', 'Tectona grandis', 'Nilambur / Myanmar', 660, 250),
    (v_sp_honne, v_org_id, 'HONNE', 'Indian Kino (Honne)', 'Pterocarpus marsupium', 'Western Ghats, Karnataka', 750, 200),
    (v_sp_nandi, v_org_id, 'NANDI', 'Nandi Timber', 'Lagerstroemia microcarpa', 'Coorg / Kodagu', 670, 150),
    (v_sp_sal, v_org_id, 'SAL', 'Sal Wood', 'Shorea robusta', 'Central & South India', 850, 180),
    (v_sp_silver, v_org_id, 'SILVER', 'Silver Oak', 'Grevillea robusta', 'Chikmagalur / Coorg Estates', 560, 300)
  ON CONFLICT (id) DO NOTHING;

  -- Timber Categories & Grades
  INSERT INTO public.timber_categories (organization_id, name, description) VALUES
    (v_org_id, 'Round Logs', 'Unprocessed timber logs from forest depots & estates'),
    (v_org_id, 'Structural Beams', 'Heavy sawn beams and pillars'),
    (v_org_id, 'Furniture Planks', 'Seasoned planks and boards for joinery')
  ON CONFLICT (organization_id, name) DO NOTHING;

  INSERT INTO public.quality_grades (organization_id, code, name) VALUES
    (v_org_id, 'A1', 'Grade A1 â€” Clear Heartwood'),
    (v_org_id, 'A', 'Grade A â€” Premium Joinery'),
    (v_org_id, 'B', 'Grade B â€” Structural Standard'),
    (v_org_id, 'COM', 'Commercial â€” Utility & Shuttering')
  ON CONFLICT (organization_id, code) DO NOTHING;

  -- Warehouses & Zones
  INSERT INTO public.warehouses (id, organization_id, branch_id, code, name, capacity_cft, address) VALUES
    (v_wh_main, v_org_id, v_branch_hq, 'WH-BAN-01', 'Bannimantap Main Log Yard', 25000, 'Bamboo Bazar, Mysuru'),
    (v_wh_dry, v_org_id, v_branch_ind, 'WH-HEB-02', 'Hebbal Seasoning & Finished Shed', 15000, 'Hebbal Industrial Area, Mysuru')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.warehouse_zones (warehouse_id, code, name, zone_type, capacity_cft) VALUES
    (v_wh_main, 'Z-RAW-A', 'Teak & Honne Round Log Bay', 'raw_timber', 15000),
    (v_wh_main, 'Z-RAW-B', 'Sal & Nandi Yard Section', 'raw_timber', 10000),
    (v_wh_dry, 'Z-DRY-01', 'Solar & Kiln Seasoning Bay', 'drying', 6000),
    (v_wh_dry, 'Z-FIN-01', 'Finished Planks & Beams Rack', 'processed_timber', 9000)
  ON CONFLICT (warehouse_id, code) DO NOTHING;

  -- Demo Suppliers
  INSERT INTO public.suppliers (id, organization_id, supplier_code, name, company_name, phone, source_location, species_supplied, quality_rating, delivery_score, is_demo)
  VALUES
    (v_sup_1, v_org_id, 'SUP-001', 'Kaveri Forest Timber Depot', 'Kaveri Timber Traders', '+91 98450 11223', 'Hunsur & Nagarahole Belt', ARRAY['TEAK','HONNE','NANDI'], 4.80, 96.50, TRUE),
    (v_sup_2, v_org_id, 'SUP-002', 'Kodagu Estate Timbers', 'Kodagu Agro Forestry LLP', '+91 94481 33445', 'Virajpet, Kodagu', ARRAY['SILVER','NANDI'], 4.50, 92.00, TRUE)
  ON CONFLICT (id) DO NOTHING;

  -- Demo Raw Logs
  INSERT INTO public.raw_logs (organization_id, branch_id, warehouse_id, log_code, supplier_id, species_id, source_location, length_value, length_unit, girth_value, cross_section_unit, measurement_method, volume_cft, available_volume_cft, purchase_cost, allocated_transport_cost, moisture_content_pct, status, is_demo)
  VALUES
    (v_org_id, v_branch_hq, v_wh_main, 'HSM-LOG-2026-0001', v_sup_1, v_sp_teak, 'Hunsur', 12, 'feet', 54, 'inches', 'hoppus_quarter_girth', 15.1875, 15.1875, 51637.50, 2200.00, 18.5, 'available', TRUE),
    (v_org_id, v_branch_hq, v_wh_main, 'HSM-LOG-2026-0002', v_sup_1, v_sp_honne, 'Hunsur', 14, 'feet', 48, 'inches', 'hoppus_quarter_girth', 14.0000, 14.0000, 30800.00, 1800.00, 20.0, 'available', TRUE),
    (v_org_id, v_branch_hq, v_wh_main, 'HSM-LOG-2026-0003', v_sup_2, v_sp_silver, 'Virajpet', 16, 'feet', 44, 'inches', 'hoppus_quarter_girth', 13.4444, 13.4444, 12100.00, 1500.00, 24.0, 'available', TRUE),
    (v_org_id, v_branch_hq, v_wh_main, 'HSM-LOG-2026-0004', v_sup_1, v_sp_nandi, 'Nagarahole', 10, 'feet', 50, 'inches', 'hoppus_quarter_girth', 10.8507, 10.8507, 18446.00, 1200.00, 19.2, 'reserved', TRUE)
  ON CONFLICT (organization_id, log_code) DO NOTHING;

  -- Demo Machinery
  INSERT INTO public.machinery (id, organization_id, branch_id, machine_code, name, category, manufacturer, status, last_maintenance_date, next_service_date, operating_hours, is_demo)
  VALUES
    (v_machine_1, v_org_id, v_branch_ind, 'MCH-BS-01', 'Heavy Vertical Band Saw 48"', 'Primary Breakdown Saw', 'Mysuru Engineering Works', 'operational', CURRENT_DATE - INTERVAL '25 days', CURRENT_DATE + INTERVAL '5 days', 1842.50, TRUE)
  ON CONFLICT (id) DO NOTHING;

  -- Demo Production Order & Finished Timber
  INSERT INTO public.production_orders (organization_id, branch_id, work_order_number, species_id, assigned_machine_id, priority, current_stage, total_input_volume_cft, total_output_volume_cft, recovery_percentage, processing_cost, labour_cost, status, is_demo)
  VALUES
    (v_org_id, v_branch_ind, 'HSM-WO-2026-0001', v_sp_teak, v_machine_1, 'high', 'Sawing & Cutting', 42.0000, 29.4000, 70.00, 4500.00, 3200.00, 'in_progress', TRUE)
  ON CONFLICT (organization_id, work_order_number) DO NOTHING;

  INSERT INTO public.finished_timber (organization_id, branch_id, warehouse_id, product_code, species_id, length_ft, width_in, thickness_in, quantity_pieces, volume_cft, moisture_content_pct, unit_cost_per_cft, selling_price_per_cft, status, is_demo)
  VALUES
    (v_org_id, v_branch_ind, v_wh_dry, 'HSM-FIN-2026-0001', v_sp_teak, 8.0, 6.0, 2.0, 45, 30.0000, 12.0, 3850.00, 4600.00, 'available', TRUE),
    (v_org_id, v_branch_ind, v_wh_dry, 'HSM-FIN-2026-0002', v_sp_honne, 10.0, 5.0, 3.0, 24, 25.0000, 13.5, 2400.00, 2950.00, 'available', TRUE)
  ON CONFLICT (organization_id, product_code) DO NOTHING;

  -- Demo Customers & Orders
  INSERT INTO public.customers (id, organization_id, customer_code, name, company_name, category, phone, email, address, preferred_species, credit_limit, outstanding_balance, is_demo)
  VALUES
    (v_cust_1, v_org_id, 'CUST-001', 'Raghavendra Rao', 'Mysuru Heritage Doors & Joinery', 'Furniture manufacturer', '+91 98451 77889', 'raghavendra@heritagedoors.in', 'Kuvempunagar, Mysuru', ARRAY['TEAK','HONNE'], 500000.00, 85000.00, TRUE),
    (v_cust_2, v_org_id, 'CUST-002', 'Ananya Constructions', 'Ananya Builders & Contractors', 'Builder', '+91 99001 55667', 'procurement@ananyabuilders.in', 'Vijayanagar 2nd Stage, Mysuru', ARRAY['SAL','SILVER'], 300000.00, 42000.00, TRUE)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customer_orders (organization_id, branch_id, order_number, customer_id, status, total_volume_cft, total_order_value, advance_received, delivery_address, is_demo)
  VALUES
    (v_org_id, v_branch_hq, 'HSM-ORD-2026-0001', v_cust_1, 'Stock Reserved', 30.0000, 138000.00, 53000.00, 'Kuvempunagar, Mysuru', TRUE),
    (v_org_id, v_branch_ind, 'HSM-ORD-2026-0002', v_cust_2, 'Approved', 45.0000, 81000.00, 39000.00, 'Vijayanagar, Mysuru', TRUE)
  ON CONFLICT (organization_id, order_number) DO NOTHING;

  -- Expense Categories & Demo Expenses
  INSERT INTO public.expense_categories (id, organization_id, name, is_system) VALUES
    (v_exp_cat_1, v_org_id, 'Electricity & Power', TRUE),
    (v_exp_cat_2, v_org_id, 'Sawblade & Machine Maintenance', TRUE),
    (v_exp_cat_3, v_org_id, 'Loading & Unloading Labour', TRUE)
  ON CONFLICT (organization_id, name) DO NOTHING;

  INSERT INTO public.expenses (organization_id, branch_id, expense_date, category_id, amount, payment_method, paid_to, description, approval_status, is_demo)
  VALUES
    (v_org_id, v_branch_ind, CURRENT_DATE - INTERVAL '3 days', v_exp_cat_1, 18450.00, 'bank_transfer', 'CESC Mysuru', 'Monthly industrial sawmill power bill', 'approved', TRUE),
    (v_org_id, v_branch_hq, CURRENT_DATE - INTERVAL '1 day', v_exp_cat_3, 4200.00, 'cash', 'Bannimantap Yard Crew', 'Unloading 12 Teak & Honne logs', 'approved', TRUE);

  -- Demo Employees
  INSERT INTO public.employees (organization_id, branch_id, employee_code, full_name, phone, department, designation, joining_date, employment_type, base_pay_amount, is_demo)
  VALUES
    (v_org_id, v_branch_ind, 'EMP-001', 'Mahesh Gowda', '+91 97400 11122', 'Production', 'Master Band-Saw Operator', '2016-04-10', 'monthly_salary', 28000.00, TRUE),
    (v_org_id, v_branch_hq, 'EMP-002', 'Suresh Nayak', '+91 97400 33344', 'Yard & Logistics', 'Yard Supervisor', '2019-08-01', 'monthly_salary', 24000.00, TRUE)
  ON CONFLICT (organization_id, employee_code) DO NOTHING;
END $$;

