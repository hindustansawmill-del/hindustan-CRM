import { z } from 'zod';
import { SYSTEM_ROLES, PERMISSION_ACTIONS, ERP_MODULES } from './roles.js';

export const DateRangePresetSchema = z.enum([
  'today',
  'this_week',
  'this_month',
  'this_quarter',
  'financial_year',
  'custom',
]);
export type DateRangePreset = z.infer<typeof DateRangePresetSchema>;

export const DashboardFilterSchema = z.object({
  preset: DateRangePresetSchema.default('this_month'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  branchId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
});
export type DashboardFilter = z.infer<typeof DashboardFilterSchema>;

export const OrganizationSettingsUpdateSchema = z.object({
  company_name: z.string().min(2).max(150).optional(),
  tagline: z.string().max(200).optional(),
  financial_year_start_month: z.number().int().min(1).max(12).optional(),
  default_round_log_method: z.enum(['hoppus_quarter_girth', 'geometric_cylinder']).optional(),
  default_length_unit: z.enum(['inches', 'feet', 'cm', 'meters']).optional(),
  overtime_multiplier: z.number().min(1).max(3).optional(),
  standard_shift_hours: z.number().min(4).max(14).optional(),
  primary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  allow_negative_stock: z.literal(false).optional(),
});
export type OrganizationSettingsUpdate = z.infer<typeof OrganizationSettingsUpdateSchema>;

export const BranchCreateSchema = z.object({
  code: z.string().min(2).max(20),
  name: z.string().min(2).max(120),
  city: z.string().min(2).max(80).default('Mysuru'),
  state: z.string().min(2).max(80).default('Karnataka'),
  address: z.string().max(300).optional(),
  phone: z.string().max(30).optional(),
  is_headquarters: z.boolean().default(false),
});
export type BranchCreate = z.infer<typeof BranchCreateSchema>;

export const WoodSpeciesCreateSchema = z.object({
  code: z.string().min(2).max(20),
  name: z.string().min(2).max(100),
  scientific_name: z.string().max(120).optional(),
  origin_region: z.string().max(120).optional(),
  default_density_kg_m3: z.number().positive().optional(),
  low_stock_threshold_cft: z.number().nonnegative().default(100),
});
export type WoodSpeciesCreate = z.infer<typeof WoodSpeciesCreateSchema>;

export const RolePermissionUpdateSchema = z.object({
  role: z.enum(SYSTEM_ROLES),
  permissions: z.array(
    z.object({
      module: z.enum(ERP_MODULES),
      action: z.enum(PERMISSION_ACTIONS),
      granted: z.boolean(),
    })
  ),
});
export type RolePermissionUpdate = z.infer<typeof RolePermissionUpdateSchema>;

// ============================================================================
// PHASE 2: SUPPLIERS, PROCUREMENT, RAW INVENTORY & WAREHOUSES
// ============================================================================

export const SupplierCreateSchema = z.object({
  supplier_code: z.string().min(2).max(30),
  name: z.string().min(2).max(150),
  company_name: z.string().max(150).optional(),
  phone: z.string().max(30).optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(300).optional(),
  source_location: z.string().max(150).optional(),
  species_supplied: z.array(z.string()).default([]),
  payment_terms_days: z.coerce.number().int().min(0).max(365).default(30),
  quality_rating: z.coerce.number().min(0).max(5).default(4.5),
  delivery_score: z.coerce.number().min(0).max(100).default(95),
  notes: z.string().max(1000).optional(),
});
export type SupplierCreate = z.infer<typeof SupplierCreateSchema>;

export const PurchaseOrderCreateSchema = z.object({
  branch_id: z.string().uuid(),
  supplier_id: z.string().uuid(),
  order_date: z.string().optional(),
  expected_delivery_date: z.string().optional(),
  vehicle_number: z.string().max(40).optional(),
  driver_name: z.string().max(100).optional(),
  driver_phone: z.string().max(30).optional(),
  timber_source: z.string().max(150).optional(),
  transport_cost: z.coerce.number().min(0).default(0),
  loading_unloading_cost: z.coerce.number().min(0).default(0),
  other_cost: z.coerce.number().min(0).default(0),
  notes: z.string().max(1000).optional(),
  items: z
    .array(
      z.object({
        species_id: z.string().uuid(),
        expected_logs_count: z.coerce.number().int().positive(),
        expected_volume_cft: z.coerce.number().positive(),
        unit_rate_per_cft: z.coerce.number().min(0),
      })
    )
    .min(1),
});
export type PurchaseOrderCreate = z.infer<typeof PurchaseOrderCreateSchema>;

export const GoodsReceiptCreateSchema = z.object({
  purchase_order_id: z.string().uuid(),
  warehouse_id: z.string().uuid(),
  idempotency_key: z.string().min(8).max(120),
  received_date: z.string().optional(),
  vehicle_number: z.string().max(40).optional(),
  driver_details: z.string().max(200).optional(),
  notes: z.string().max(1000).optional(),
  logs: z
    .array(
      z.object({
        po_item_id: z.string().uuid().optional(),
        species_id: z.string().uuid(),
        length_value: z.coerce.number().positive(),
        length_unit: z.enum(['inches', 'feet', 'cm', 'meters']).default('feet'),
        girth_value: z.coerce.number().positive(),
        cross_section_unit: z.enum(['inches', 'feet', 'cm', 'meters']).default('inches'),
        measurement_method: z
          .enum(['hoppus_quarter_girth', 'geometric_cylinder'])
          .default('hoppus_quarter_girth'),
        purchase_cost: z.coerce.number().min(0),
        allocated_transport_cost: z.coerce.number().min(0).default(0),
        moisture_content_pct: z.coerce.number().min(0).max(100).optional(),
        quality_condition: z.string().max(100).default('Good'),
        zone_id: z.string().uuid().optional(),
      })
    )
    .min(1),
});
export type GoodsReceiptCreate = z.infer<typeof GoodsReceiptCreateSchema>;

export const StockAdjustmentSchema = z.object({
  raw_log_id: z.string().uuid(),
  adjustment_type: z.enum(['adjustment_in', 'adjustment_out']),
  volume_cft_delta: z.coerce.number().positive(),
  reason: z.string().min(3).max(500),
});
export type StockAdjustment = z.infer<typeof StockAdjustmentSchema>;

export const WarehouseTransferSchema = z.object({
  raw_log_id: z.string().uuid(),
  to_warehouse_id: z.string().uuid(),
  to_zone_id: z.string().uuid().optional(),
  reason: z.string().min(3).max(300).default('Internal yard transfer'),
});
export type WarehouseTransfer = z.infer<typeof WarehouseTransferSchema>;

export const WarehouseZoneCreateSchema = z.object({
  warehouse_id: z.string().uuid(),
  code: z.string().min(2).max(20),
  name: z.string().min(2).max(120),
  zone_type: z.enum([
    'raw_timber',
    'processed_timber',
    'drying',
    'reserved_orders',
    'scrap',
    'general',
  ]),
  capacity_cft: z.coerce.number().min(0),
});
export type WarehouseZoneCreate = z.infer<typeof WarehouseZoneCreateSchema>;

// ============================================================================
// PHASE 3: PRODUCTION, PROCESSED TIMBER & QUALITY CONTROL
// ============================================================================

export const ProductionOrderCreateSchema = z.object({
  branch_id: z.string().uuid(),
  species_id: z.string().uuid(),
  assigned_machine_id: z.string().uuid().optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  scheduled_start_date: z.string().optional(),
  expected_completion_date: z.string().optional(),
  raw_log_ids: z.array(z.string().uuid()).min(1),
  notes: z.string().max(1000).optional(),
});
export type ProductionOrderCreate = z.infer<typeof ProductionOrderCreateSchema>;

export const ProductionStageTransitionSchema = z.object({
  to_stage: z.string().min(2).max(80),
  notes: z.string().max(500).optional(),
});
export type ProductionStageTransition = z.infer<typeof ProductionStageTransitionSchema>;

export const ProductionCompleteSchema = z.object({
  warehouse_id: z.string().uuid(),
  length_ft: z.coerce.number().positive(),
  width_in: z.coerce.number().positive(),
  thickness_in: z.coerce.number().positive(),
  pieces_count: z.coerce.number().int().positive(),
  finished_volume_cft: z.coerce.number().positive(),
  reusable_offcuts_cft: z.coerce.number().min(0).default(0),
  sawdust_cft: z.coerce.number().min(0).default(0),
  scrap_cft: z.coerce.number().min(0).default(0),
  rejected_cft: z.coerce.number().min(0).default(0),
  moisture_content_pct: z.coerce.number().min(0).max(100).optional(),
  selling_price_per_cft: z.coerce.number().min(0).default(0),
  processing_cost: z.coerce.number().min(0).default(0),
  labour_cost: z.coerce.number().min(0).default(0),
});
export type ProductionComplete = z.infer<typeof ProductionCompleteSchema>;

export const QualityInspectionCreateSchema = z.object({
  branch_id: z.string().uuid(),
  inspection_type: z.enum(['incoming_raw', 'processed_timber']),
  reference_id: z.string().uuid(),
  species_id: z.string().uuid(),
  moisture_content_pct: z.coerce.number().min(0).max(100).optional(),
  has_cracks: z.boolean().default(false),
  has_warping: z.boolean().default(false),
  has_insect_damage: z.boolean().default(false),
  surface_defects: z.string().max(300).optional(),
  accepted_qty: z.coerce.number().min(0),
  rejected_qty: z.coerce.number().min(0).default(0),
  notes: z.string().max(1000).optional(),
});
export type QualityInspectionCreate = z.infer<typeof QualityInspectionCreateSchema>;

// ============================================================================
// PHASE 4: CRM, CUSTOMER ORDERS & DISPATCH
// ============================================================================

export const CustomerCreateSchema = z.object({
  customer_code: z.string().min(2).max(30),
  name: z.string().min(2).max(150),
  company_name: z.string().max(150).optional(),
  category: z.string().min(2).max(80).default('Individual customer'),
  phone: z.string().min(6).max(30),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(300).optional(),
  contact_person: z.string().max(120).optional(),
  preferred_species: z.array(z.string()).default([]),
  credit_limit: z.coerce.number().min(0).default(0),
  credit_terms_days: z.coerce.number().int().min(0).max(365).default(15),
  notes: z.string().max(1000).optional(),
});
export type CustomerCreate = z.infer<typeof CustomerCreateSchema>;

export const LEAD_STAGES = [
  'New Enquiry',
  'Contacted',
  'Requirements Collected',
  'Price Discussed',
  'Negotiation',
  'Order Confirmed',
  'Completed',
  'Lost',
  'On Hold',
] as const;

export const LeadCreateSchema = z.object({
  branch_id: z.string().uuid(),
  customer_id: z.string().uuid().optional(),
  title: z.string().min(2).max(200),
  contact_name: z.string().min(2).max(120),
  contact_phone: z.string().min(6).max(30),
  required_species_id: z.string().uuid().optional(),
  required_volume_cft: z.coerce.number().positive().optional(),
  required_dimensions: z.string().max(200).optional(),
  estimated_value: z.coerce.number().min(0).default(0),
  source: z.string().max(80).optional(),
  probability_pct: z.coerce.number().int().min(0).max(100).default(25),
  next_follow_up_date: z.string().optional(),
  notes: z.string().max(1000).optional(),
});
export type LeadCreate = z.infer<typeof LeadCreateSchema>;

export const LeadStageUpdateSchema = z.object({
  stage: z.enum(LEAD_STAGES),
});
export type LeadStageUpdate = z.infer<typeof LeadStageUpdateSchema>;

export const CustomerOrderCreateSchema = z.object({
  branch_id: z.string().uuid(),
  customer_id: z.string().uuid(),
  lead_id: z.string().uuid().optional(),
  expected_delivery_date: z.string().optional(),
  advance_received: z.coerce.number().min(0).default(0),
  delivery_address: z.string().max(300).optional(),
  special_requirements: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        species_id: z.string().uuid(),
        dimensions_spec: z.string().max(120).optional(),
        quantity_pieces: z.coerce.number().int().positive().default(1),
        required_volume_cft: z.coerce.number().positive(),
        agreed_rate_per_cft: z.coerce.number().min(0),
      })
    )
    .min(1),
});
export type CustomerOrderCreate = z.infer<typeof CustomerOrderCreateSchema>;

export const StockReservationCreateSchema = z.object({
  item_type: z.enum(['raw_log', 'finished_timber']),
  raw_log_id: z.string().uuid().optional(),
  finished_timber_id: z.string().uuid().optional(),
  reserved_volume_cft: z.coerce.number().positive(),
});
export type StockReservationCreate = z.infer<typeof StockReservationCreateSchema>;

export const DispatchCreateSchema = z.object({
  branch_id: z.string().uuid(),
  order_id: z.string().uuid(),
  vehicle_number: z.string().min(3).max(40),
  driver_name: z.string().min(2).max(120),
  driver_phone: z.string().max(30).optional(),
  transporter_name: z.string().max(120).optional(),
  destination_address: z.string().min(3).max(300),
  delivery_charges: z.coerce.number().min(0).default(0),
  items: z
    .array(
      z.object({
        finished_timber_id: z.string().uuid().optional(),
        raw_log_id: z.string().uuid().optional(),
        dispatched_pieces: z.coerce.number().int().min(0).default(0),
        dispatched_volume_cft: z.coerce.number().positive(),
      })
    )
    .min(1),
});
export type DispatchCreate = z.infer<typeof DispatchCreateSchema>;

// ============================================================================
// PHASE 5: INTERNAL FINANCE (EXPENSES, PAYMENTS, CASH/BANK BOOK)
// ============================================================================

export const PaymentMethodSchema = z.enum(['cash', 'bank_transfer', 'upi', 'cheque']);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const ExpenseCreateSchema = z.object({
  branch_id: z.string().uuid(),
  expense_date: z.string().optional(),
  category_id: z.string().uuid(),
  amount: z.coerce.number().positive(),
  payment_method: PaymentMethodSchema,
  paid_to: z.string().min(2).max(150),
  related_po_id: z.string().uuid().optional(),
  related_production_id: z.string().uuid().optional(),
  description: z.string().max(500).optional(),
});
export type ExpenseCreate = z.infer<typeof ExpenseCreateSchema>;

export const PaymentRecordCreateSchema = z.object({
  branch_id: z.string().uuid(),
  payment_direction: z.enum(['inflow_customer', 'outflow_supplier', 'refund']),
  customer_id: z.string().uuid().optional(),
  supplier_id: z.string().uuid().optional(),
  customer_order_id: z.string().uuid().optional(),
  purchase_order_id: z.string().uuid().optional(),
  payment_date: z.string().optional(),
  amount: z.coerce.number().positive(),
  payment_method: PaymentMethodSchema,
  reference_number: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
});
export type PaymentRecordCreate = z.infer<typeof PaymentRecordCreateSchema>;

export const PaymentReverseSchema = z.object({
  reason: z.string().min(3).max(300),
});
export type PaymentReverse = z.infer<typeof PaymentReverseSchema>;

// ============================================================================
// PHASE 6: HR, ATTENDANCE, PAYROLL, MACHINERY, TASKS & APPROVALS
// ============================================================================

export const EmployeeCreateSchema = z.object({
  branch_id: z.string().uuid(),
  employee_code: z.string().min(2).max(30),
  full_name: z.string().min(2).max(150),
  phone: z.string().max(30).optional(),
  department: z.string().min(2).max(80),
  designation: z.string().min(2).max(80),
  joining_date: z.string(),
  employment_type: z.enum(['monthly_salary', 'daily_wage', 'contract']),
  base_pay_amount: z.coerce.number().min(0),
  emergency_contact: z.string().max(150).optional(),
});
export type EmployeeCreate = z.infer<typeof EmployeeCreateSchema>;

export const AttendanceMarkSchema = z.object({
  branch_id: z.string().uuid(),
  employee_id: z.string().uuid(),
  attendance_date: z.string(),
  status: z.enum(['present', 'absent', 'half_day', 'leave']),
  overtime_hours: z.coerce.number().min(0).max(16).default(0),
});
export type AttendanceMark = z.infer<typeof AttendanceMarkSchema>;

export const PayrollCreateSchema = z.object({
  branch_id: z.string().uuid(),
  employee_id: z.string().uuid(),
  pay_period_start: z.string(),
  pay_period_end: z.string(),
  base_earned: z.coerce.number().min(0),
  overtime_pay: z.coerce.number().min(0).default(0),
  bonuses: z.coerce.number().min(0).default(0),
  advances_deducted: z.coerce.number().min(0).default(0),
  other_deductions: z.coerce.number().min(0).default(0),
});
export type PayrollCreate = z.infer<typeof PayrollCreateSchema>;

export const MaintenanceCreateSchema = z.object({
  machine_id: z.string().uuid(),
  maintenance_type: z.enum(['preventive', 'breakdown', 'repair']),
  reported_date: z.string().optional(),
  completed_date: z.string().optional(),
  downtime_hours: z.coerce.number().min(0).default(0),
  cost: z.coerce.number().min(0).default(0),
  spare_parts_used: z.string().max(300).optional(),
  notes: z.string().max(1000).optional(),
});
export type MaintenanceCreate = z.infer<typeof MaintenanceCreateSchema>;

export const TaskCreateSchema = z.object({
  branch_id: z.string().uuid().optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(1000).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  due_date: z.string().optional(),
});
export type TaskCreate = z.infer<typeof TaskCreateSchema>;

export const TaskStatusUpdateSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'review', 'done']),
});
export type TaskStatusUpdate = z.infer<typeof TaskStatusUpdateSchema>;

export const ApprovalReviewSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  comments: z.string().max(500).optional(),
});
export type ApprovalReview = z.infer<typeof ApprovalReviewSchema>;

// ============================================================================
// HINDUSTAN APP INTEGRATION & SALESPERSON COLLECTIONS (ACCOUNTANT FOLLOW-UP)
// ============================================================================

export const HindustanOrderConfirmedSchema = z.object({
  external_order_id: z.string().min(2).max(100),
  customer_name: z.string().min(2).max(150),
  customer_phone: z.string().min(6).max(30),
  customer_company: z.string().max(150).optional(),
  salesperson_name: z.string().min(2).max(150),
  salesperson_phone: z.string().max(30).optional(),
  order_summary: z.string().max(300).optional(),
  total_order_amount: z.coerce.number().positive(),
  amount_collected_by_salesperson: z.coerce.number().min(0).default(0),
  collection_mode: z.enum(['cash', 'upi', 'bank_transfer', 'cheque']).default('cash'),
  confirmed_at: z.string().optional(),
  notes: z.string().max(500).optional(),
});
export type HindustanOrderConfirmed = z.infer<typeof HindustanOrderConfirmedSchema>;

export const SalespersonFollowUpCreateSchema = z.object({
  channel: z.enum(['call', 'whatsapp', 'meeting', 'reminder']),
  due_at: z.string().optional(),
  notes: z.string().min(2).max(500),
});
export type SalespersonFollowUpCreate = z.infer<typeof SalespersonFollowUpCreateSchema>;

export const SalespersonHandoverCreateSchema = z.object({
  amount: z.coerce.number().positive(),
  payment_method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque']),
  reference_number: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
});
export type SalespersonHandoverCreate = z.infer<typeof SalespersonHandoverCreateSchema>;

export const CollectionAccountantUpdateSchema = z.object({
  customer_due_date: z.string().optional().nullable(),
  auto_remind_customer: z.boolean().optional(),
  customer_amount_paid_direct: z.coerce.number().min(0).optional(),
  notes: z.string().max(500).optional(),
});
export type CollectionAccountantUpdate = z.infer<typeof CollectionAccountantUpdateSchema>;

export const PayoutBillCreateSchema = z.object({
  payee_name: z.string().min(2).max(150),
  payee_type: z.enum(['supplier', 'transporter', 'labour', 'expense', 'other']),
  purpose: z.string().min(3).max(400),
  amount: z.coerce.number().positive(),
  due_date: z.string().optional(),
  related_collection_id: z.string().uuid().optional(),
});
export type PayoutBillCreate = z.infer<typeof PayoutBillCreateSchema>;

export const PayoutBillDecisionSchema = z.object({
  decision: z.enum(['approved_for_release', 'rejected']),
  rejection_reason: z.string().max(300).optional(),
});
export type PayoutBillDecision = z.infer<typeof PayoutBillDecisionSchema>;

export const PayoutBillReleaseSchema = z.object({
  payment_method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque']),
  reference_number: z.string().max(100).optional(),
});
export type PayoutBillRelease = z.infer<typeof PayoutBillReleaseSchema>;

export const CustomerCreditLimitUpdateSchema = z.object({
  credit_limit: z.coerce.number().min(0),
});
export type CustomerCreditLimitUpdate = z.infer<typeof CustomerCreditLimitUpdateSchema>;

export const CreditRequestDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  approved_credit_limit: z.coerce.number().min(0).optional(),
  rejection_reason: z.string().max(300).optional(),
});
export type CreditRequestDecision = z.infer<typeof CreditRequestDecisionSchema>;

// ============================================================================
// META WHATSAPP CLOUD API: TEMPLATES, MARKETING & OVERDUE REMINDERS
// ============================================================================

export const WhatsAppTemplateCreateSchema = z.object({
  name: z.string().min(2).max(120),
  meta_template_name: z.string().min(2).max(120).regex(/^[a-z0-9_]+$/),
  category: z.enum(['UTILITY', 'MARKETING']),
  language_code: z.string().min(2).max(10).default('en'),
  body_preview: z.string().min(5).max(1000),
});
export type WhatsAppTemplateCreate = z.infer<typeof WhatsAppTemplateCreateSchema>;

export const WhatsAppSendCustomSchema = z.object({
  recipients: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        phone: z.string().min(8).max(30),
      })
    )
    .min(1)
    .max(100),
  mode: z.enum(['template', 'freeform_text']),
  message_type: z.enum(['overdue_reminder', 'marketing', 'custom']).default('marketing'),
  meta_template_name: z.string().optional(),
  language_code: z.string().default('en'),
  variables: z.array(z.string()).default([]),
  custom_text: z.string().max(1500).optional(),
});
export type WhatsAppSendCustom = z.infer<typeof WhatsAppSendCustomSchema>;



