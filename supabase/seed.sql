-- ============================================================================
-- Hindustan Saw Mill — Realistic Mysuru Sawmill Demo Seed Data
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
  VALUES (v_org_id, 'Hindustan Saw Mill', 'Precision Timber & Sawmill Operations — Mysuru (Est. 1971)')
  ON CONFLICT (organization_id) DO NOTHING;

  -- Branches
  INSERT INTO public.branches (id, organization_id, code, name, city, state, address, phone, is_headquarters)
  VALUES
    (v_branch_hq, v_org_id, 'MYS-HQ', 'Mysuru Main Yard — Bannimantap', 'Mysuru', 'Karnataka', 'Bamboo Bazar, Bannimantap, Mysuru 570015', '+91 821 249 1971', TRUE),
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
    (v_org_id, 'A1', 'Grade A1 — Clear Heartwood'),
    (v_org_id, 'A', 'Grade A — Premium Joinery'),
    (v_org_id, 'B', 'Grade B — Structural Standard'),
    (v_org_id, 'COM', 'Commercial — Utility & Shuttering')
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
