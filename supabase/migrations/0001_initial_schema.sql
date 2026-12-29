-- ============================================================================
-- Hindustan Saw Mill — Business Management System (Mysuru, Est. 1971)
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
  tagline TEXT NOT NULL DEFAULT 'Timber & Sawmill Operations — Mysuru (Est. 1971)',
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
