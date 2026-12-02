// Types shared by the admin console and the store app.
export type FieldErrors = Record<string, string>;

export interface Admin {
  id: number;
  role: 'super_user' | 'admin';
  full_name: string;
  email: string;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
}

export interface Store {
  id: number;
  store_name: string;
  owner_name: string;
  email: string;
  username: string;
  mobile: string;
  address: string;
  must_change_password: boolean;
  is_restricted: boolean;
  restriction_reason: string | null;
  trial_ends_at?: string | null;
  parent_store_id?: number | null;
  receipt_header?: string;
  default_low_stock_level?: number;
  created_at?: string;
  subscription_id?: number | null;
  plan_name?: string | null;
  plan_price?: string | null;
  subscription_status?: SubscriptionStatus | null;
  subscription_period_end?: string | null;
  restricted_by_name?: string | null;
  created_by_name?: string | null;
  updated_at?: string;
}

export type BillingCycle = 'monthly' | 'yearly' | 'one_time';

export interface Plan {
  id: number;
  name: string;
  price: string;
  billing_cycle: BillingCycle;
  duration_months: number;
  trial_days: number;
  features: string[];
  is_popular: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  subscription_count?: number;
  current_subscription_count?: number;
}

export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'expired' | 'cancelled';

export interface Subscription {
  id: number;
  store_id: number;
  plan_id: number;
  plan_name: string;
  price: string;
  billing_cycle: BillingCycle;
  duration_months: number;
  status: SubscriptionStatus;
  started_at: string;
  trial_ends_at: string | null;
  window_ends_at?: string | null;
  current_period_start: string;
  current_period_end: string;
  ended_at: string | null;
  end_reason: string | null;
  created_at: string;
  updated_at: string;
  store_name?: string;
  owner_name?: string;
  username?: string;
  store_email?: string;
  is_restricted?: boolean;
  created_by_name?: string | null;
  unpaid_invoice_count?: number;
}

export type InvoiceStatus = 'unpaid' | 'paid' | 'void';

export interface Invoice {
  id: number;
  invoice_number: string;
  subscription_id: number;
  store_id: number;
  plan_name: string;
  amount: string;
  period_start: string;
  period_end: string;
  status: InvoiceStatus;
  issued_at: string;
  due_date: string;
  paid_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  is_overdue?: boolean;
  has_pending_payment?: boolean;
  latest_payment_status?: string | null;
  latest_rejection_reason?: string | null;
  store_name?: string;
  owner_name?: string;
  username?: string;
}

export type PaymentStatus = 'pending' | 'confirmed' | 'rejected';

export interface Payment {
  id: number;
  invoice_id: number;
  store_id: number;
  amount: string;
  reference_number: string;
  source: 'store' | 'admin';
  status: PaymentStatus;
  paid_on: string;
  note: string;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
  has_screenshot?: boolean;
  reviewed_by_name?: string | null;
  invoice_number?: string;
  plan_name?: string;
  subscription_id?: number;
  invoice_status?: InvoiceStatus;
  store_name?: string;
  owner_name?: string;
  username?: string;
}

export type Audience = 'all' | 'free' | 'pro';

export interface Announcement {
  id: number;
  title: string;
  body: string;
  audience: Audience;
  starts_on: string | null;
  ends_on: string;
  created_at: string;
  updated_at: string;
  created_by_name?: string | null;
  status?: 'live' | 'scheduled' | 'ended';
}

export interface ActivityEntry {
  id: number;
  admin_id: number | null;
  admin_name: string;
  admin_role: string;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  description: string;
  ip_address: string | null;
  created_at: string;
}

export interface PaymentSettings {
  has_qr: boolean;
  label: string;
  account_name: string;
  instructions: string;
  updated_at: string | null;
}

export interface OverviewCounts {
  total_stores: number;
  restricted_stores: number;
  new_signups_this_month: number;
  active_subscriptions: number;
  trial_subscriptions: number;
  pending_payments: number;
  income_this_month: string;
}

// ---------- Products, sales and stock (Batch 2) ----------

export interface Product {
  id: number;
  store_id: number;
  name: string;
  category: string;
  cost: string;
  price: string;
  stock: number;
  unit: string;
  low_stock_level: number;
  barcode: string | null;
  expiry_date: string | null;
  is_active: boolean;
  is_low_stock?: boolean;
  is_out_of_stock?: boolean;
  is_near_expiry?: boolean;
  is_expired?: boolean;
  created_at: string;
  updated_at: string;
}

export type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'utang';

export type SaleStatus = 'completed' | 'voided';

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  unit: string;
  price: string;
  cost: string;
  quantity: number;
  line_total: string;
}

export interface Sale {
  id: number;
  store_id: number;
  total: string;
  payment_method: PaymentMethod;
  method?: PaymentMethod;
  amount_tendered: string | null;
  change_due: string;
  status: SaleStatus;
  void_reason: string | null;
  voided_at: string | null;
  sold_at: string;
  created_at: string;
  customer_id?: number | null;
  customer_name?: string | null;
  receipt_header?: string;
  receipt_store_name?: string;
  client_sale_key?: string | null;
  items?: SaleItem[];
}

export type MovementReason = 'sale' | 'void' | 'adjustment' | 'damaged' | 'expired' | 'restock' | 'initial';

export interface StockMovement {
  id: number;
  store_id: number;
  product_id: number;
  change: number;
  stock_after: number;
  reason: MovementReason;
  note: string;
  created_at: string;
  product_name?: string;
  product_unit?: string;
}

export interface BestSeller {
  product_id: number;
  name: string;
  quantity: number;
  amount: string;
}

export interface DailySale {
  date: string;
  total: string;
}

export interface DashboardLowStock {
  id: number;
  name: string;
  category: string;
  stock: number;
  unit: string;
  low_stock_level: number;
}

export interface RecentSale {
  id: number;
  total: string;
  payment_method: PaymentMethod;
  method: PaymentMethod;
  status: SaleStatus;
  sold_at: string;
}

// ---------- Customers, utang, suppliers and purchases (Batch 3) ----------

export interface Customer {
  id: number;
  store_id: number;
  name: string;
  mobile: string | null;
  note: string;
  is_active: boolean;
  balance?: string;
  created_at: string;
  updated_at: string;
}

export interface LedgerEntry {
  kind: 'sale' | 'payment';
  id: number;
  date: string;
  amount: string;
  payment_method: string;
  status: string | null;
  note: string;
  balance_after: string;
}

export interface UtangPayment {
  id: number;
  store_id: number;
  customer_id: number;
  amount: string;
  payment_method: 'cash' | 'gcash' | 'maya';
  paid_on: string;
  note: string;
  created_at: string;
}

export interface UtangSummary {
  total_owed: string;
  customer_count: number;
  customers: Customer[];
}

export interface Supplier {
  id: number;
  store_id: number;
  name: string;
  contact: string | null;
  address: string;
  note: string;
  is_active: boolean;
  purchase_count?: number;
  created_at: string;
  updated_at: string;
}

export interface PurchaseItem {
  id: number;
  purchase_id: number;
  product_id: number;
  product_name: string;
  unit: string;
  quantity: number;
  unit_cost: string;
  line_total: string;
}

export interface Purchase {
  id: number;
  store_id: number;
  supplier_id: number | null;
  supplier_name?: string | null;
  purchased_on: string;
  note: string;
  total: string;
  item_count?: number;
  items?: PurchaseItem[];
  created_at: string;
  updated_at: string;
}

// ---------- Helpers and multiple stores (Batch 6) ----------

export interface Helper {
  id: number;
  store_id: number;
  full_name: string;
  username: string;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string | null;
}

export interface GroupStore extends Store {
  plan_name?: string | null;
  subscription_status?: SubscriptionStatus | null;
  is_current?: boolean;
}

// ---------- Expenses and reports (Batch 4) ----------

export interface Expense {
  id: number;
  store_id: number;
  category: string;
  amount: string;
  expense_date: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface LowStockItem {
  id: number;
  name: string;
  category: string;
  stock: number;
  unit: string;
  low_stock_level: number;
  price: string;
  cost: string;
  expiry_date: string | null;
}

export interface ReportSummary {
  from: string;
  to: string;
  sales_total: string;
  sales_count: number;
  sales_profit: string;
  expenses_total: string;
  profit: string;
  utang_total_owed: string;
  daily_sales: DailySale[];
  best_sellers: BestSeller[];
  low_stock: LowStockItem[];
}
