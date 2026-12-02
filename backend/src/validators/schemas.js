// Input rules for every request. Each schema trims text and reports a clear message per field.
const { z } = require('zod');
const { passwordProblem } = require('../utils/passwords');

// ---------- Small reusable pieces ----------
const text = (label, max = 120) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`);

const optionalText = (label, max = 200) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer.`).optional().default('');

const email = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required.')
  .max(254, 'Email is too long.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.');

// Philippine mobile number: 09XXXXXXXXX, 9XXXXXXXXX or +639XXXXXXXXX
const mobile = z
  .string({ error: 'Mobile number is required.' })
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+63|0)?9\d{9}$/, 'Enter a valid mobile number, for example 09171234567.'));

const username = z
  .string({ error: 'Username is required.' })
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, 'Use 3 to 30 letters, numbers, dots, dashes or underscores.');

const password = z.string({ error: 'Password is required.' }).superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

const id = z.coerce.number({ error: 'Invalid id.' }).int('Invalid id.').positive('Invalid id.');

const page = z.coerce.number().int().min(1).optional().default(1);
const pageSize = z.coerce.number().int().min(1).max(100).optional().default(10);
const search = z.string().trim().max(100).optional().default('');
const optionalId = z.preprocess((value) => (value === '' ? undefined : value), id.optional());

// True for a real calendar date written as YYYY-MM-DD (so 2026-02-31 is refused).
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const optionalDate = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().refine(isRealDate, 'Use a real date in the format YYYY-MM-DD.').optional()
);

// A required real calendar date, YYYY-MM-DD.
const dateString = z
  .string({ error: 'Date is required.' })
  .refine(isRealDate, 'Use a real date in the format YYYY-MM-DD.');

// ---------- Auth ----------
const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.'),
});

const forgotPasswordSchema = z.object({ email });

const resetPasswordSchema = z.object({
  token: text('Reset token', 200),
  new_password: password,
});

const changePasswordSchema = z.object({
  current_password: z.string({ error: 'Current password is required.' }).min(1, 'Current password is required.'),
  new_password: password,
});

const profileSchema = z.object({ full_name: text('Full name', 100), email });

const adminAccountSchema = z.object({
  full_name: text('Full name', 100),
  email,
  is_active: z.boolean(),
});

// ---------- Stores (admin side) ----------
const storeCreateSchema = z.object({
  store_name: text('Store name', 120),
  owner_name: text('Owner name', 120),
  email,
  mobile,
  address: optionalText('Address', 200),
  username,
  temporary_password: password,
  plan_id: optionalId,
  with_trial: z.boolean().optional().default(false),
});

const storeUpdateSchema = z.object({
  store_name: text('Store name', 120),
  owner_name: text('Owner name', 120),
  email,
  mobile,
  address: optionalText('Address', 200),
  username,
});

const restrictSchema = z.object({ reason: text('Reason', 300).min(5, 'Give a short reason (at least 5 characters).') });

const storeListSchema = z.object({
  search,
  status: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

// ---------- Store sign-up and sign-in (public) ----------
const storeLoginSchema = z.object({
  login: text('Username or email', 254),
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.'),
  remember_me: z.boolean().optional().default(false),
});

const storeRegisterSchema = z.object({
  store_name: text('Store name', 120),
  owner_name: text('Owner name', 120),
  email,
  mobile,
  address: optionalText('Address', 200),
  password,
});

const storeProfileSchema = z.object({
  store_name: text('Store name', 120),
  owner_name: text('Owner name', 120),
  email,
  mobile,
  address: optionalText('Address', 200),
  // Store settings (Batch 4): receipt header printed on sale receipts and
  // the low-stock level new products start with. Both are optional here:
  // when they are left out the stored values are kept.
  receipt_header: z.string().trim().max(500, 'Receipt header must be 500 characters or fewer.').optional(),
  default_low_stock_level: z.coerce.number().int('Default low stock level must be a whole number.').min(0, 'Default low stock level cannot be less than 0.').max(1000000).optional(),
});

// ---------- Lists ----------
const idParamSchema = z.object({ id });

const activityListSchema = z.object({
  search,
  action: z.string().trim().max(100).optional().default(''),
  admin_id: optionalId,
  from: optionalDate,
  to: optionalDate,
  page,
  page_size: pageSize,
});

// ---------- Plans ----------
const planSchema = z
  .object({
    name: text('Plan name', 100),
    price: z.coerce.number({ error: 'Price is required.' }).min(0, 'Price cannot be less than 0.').max(1000000, 'Price is too large.'),
    billing_cycle: z.enum(['monthly', 'yearly', 'one_time'], { error: 'Choose a billing cycle.' }),
    duration_months: z.coerce.number({ error: 'Duration is required.' }).int().min(1).max(120),
    trial_days: z.coerce.number().int().min(0).max(365).optional().default(0),
    features: z.array(z.string().trim().max(120)).max(20).optional().default([]),
    is_popular: z.boolean().optional().default(false),
    sort_order: z.coerce.number().int().min(0).max(1000).optional().default(0),
  })
  .superRefine((value, ctx) => {
    if (Number(value.price) === 0 && value.billing_cycle !== 'one_time') {
      ctx.addIssue({ code: 'custom', path: ['billing_cycle'], message: 'A free plan ends after its duration.' });
    }
  });

// ---------- Subscriptions ----------
const subscriptionListSchema = z.object({
  search,
  plan_id: optionalId,
  store_id: optionalId,
  status: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

const subscriptionCreateSchema = z.object({
  store_id: id,
  plan_id: id,
  with_trial: z.boolean().optional().default(false),
});

const subscriptionExtendSchema = z.object({ months: z.coerce.number({ error: 'Months is required.' }).int().min(1).max(24) });
const subscriptionCancelSchema = z.object({ reason: optionalText('Reason', 300) });
const subscriptionChangePlanSchema = z.object({ plan_id: id, with_trial: z.boolean().optional().default(false) });
const storeSubscriptionSchema = z.object({ plan_id: id });

// ---------- Invoices and payments ----------
const invoiceListSchema = z.object({
  search,
  status: z.string().trim().optional().default(''),
  store_id: optionalId,
  subscription_id: optionalId,
  from: optionalDate,
  to: optionalDate,
  page,
  page_size: pageSize,
});

const invoiceVoidSchema = z.object({ reason: text('Reason', 300).min(5, 'Give a short reason (at least 5 characters).') });

const paymentListSchema = z.object({
  search,
  status: z.string().trim().optional().default(''),
  source: z.string().trim().optional().default(''),
  from: optionalDate,
  to: optionalDate,
  page,
  page_size: pageSize,
});

const paymentSubmitSchema = z.object({
  reference_number: text('Reference number', 100),
  paid_on: optionalDate,
  note: optionalText('Note', 300),
});

const paymentRejectSchema = z.object({ reason: text('Reason', 300).min(5, 'Give a short reason (at least 5 characters).') });

// ---------- Reports ----------
const reportSchema = z.object({
  from: optionalDate,
  to: optionalDate,
  format: z.string().trim().optional().default(''),
});

// ---------- Announcements ----------
const announcementSchema = z.object({
  title: text('Title', 120),
  body: text('Announcement', 2000),
  audience: z.enum(['all', 'free', 'pro'], { error: 'Choose who sees this announcement.' }),
  starts_on: optionalDate,
  ends_on: dateString,
});

const announcementListSchema = z.object({
  search,
  status: z.string().trim().optional().default(''),
  audience: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

// ---------- Products, sales and stock (Batch 2) ----------
const money = (label, min) =>
  z.coerce.number({ error: `${label} is required.` }).min(min, `${label} cannot be less than ${min}.`).max(1000000, `${label} is too large.`);

const barcodeValue = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.string().trim().max(100, 'Barcode must be 100 characters or fewer.').nullable().optional()
);

const productSchema = z.object({
  name: text('Product name', 120),
  category: z.string().trim().max(100, 'Category must be 100 characters or fewer.').optional().default(''),
  cost: money('Cost', 0),
  price: z.coerce.number({ error: 'Price is required.' }).gt(0, 'Price must be more than 0.').max(1000000, 'Price is too large.'),
  stock: z.coerce.number({ error: 'Stock is required.' }).int('Stock must be a whole number.').min(0, 'Stock cannot be less than 0.').max(1000000, 'Stock is too large.'),
  unit: z.string().trim().min(1, 'Unit is required.').max(20, 'Unit must be 20 characters or fewer.').optional().default('pc'),
  // No default here: when it is left out, the store's default low-stock
  // level (Batch 4) is used instead of 0.
  low_stock_level: z.coerce.number().int('Low stock level must be a whole number.').min(0, 'Low stock level cannot be less than 0.').max(1000000).optional(),
  barcode: barcodeValue,
  expiry_date: optionalDate,
});

// Editing a product never changes its stock: stock moves only through
// sales, voids and inventory adjustments, each with its own record.
const productUpdateSchema = z.object({
  name: text('Product name', 120).optional(),
  category: z.string().trim().max(100, 'Category must be 100 characters or fewer.').optional(),
  cost: money('Cost', 0).optional(),
  price: z.coerce.number({ error: 'Price is required.' }).gt(0, 'Price must be more than 0.').max(1000000, 'Price is too large.').optional(),
  unit: z.string().trim().min(1, 'Unit is required.').max(20, 'Unit must be 20 characters or fewer.').optional(),
  low_stock_level: z.coerce.number().int('Low stock level must be a whole number.').min(0, 'Low stock level cannot be less than 0.').max(1000000).optional(),
  barcode: z.preprocess(
    (value) => (value === '' ? null : value),
    z.string().trim().max(100, 'Barcode must be 100 characters or fewer.').nullable().optional()
  ),
  expiry_date: z.preprocess(
    (value) => (value === '' ? null : value),
    z.string().refine(isRealDate, 'Use a real date in the format YYYY-MM-DD.').nullable().optional()
  ),
});

const productListSchema = z.object({
  search,
  category: z.string().trim().max(100).optional().default(''),
  low_stock: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

const saleItemSchema = z.object({
  product_id: id,
  quantity: z.coerce.number({ error: 'Quantity is required.' }).int('Quantity must be a whole number.').min(1, 'Quantity must be at least 1.'),
});

const saleCreateSchema = z.object({
  items: z.array(saleItemSchema).min(1, 'Add at least one item to the sale.').max(100, 'A sale can have at most 100 lines.'),
  payment_method: z.enum(['cash', 'gcash', 'maya', 'utang'], { error: 'Choose a payment method.' }),
  // An utang sale names its customer; any other sale must not. The
  // cross-check lives in the controller, next to the stock check.
  customer_id: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    id.optional()
  ),
  amount_tendered: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    z.coerce.number().min(0, 'Amount tendered cannot be less than 0.').max(10000000, 'Amount tendered is too large.').nullable().optional()
  ),
  // Offline queue key (Batch 6): sending the same key twice returns the
  // sale that already exists instead of selling twice.
  client_sale_key: z
    .preprocess(
      (value) => (value === '' || value === null || value === undefined ? undefined : value),
      z.string().trim().min(1, 'Sale key must not be empty.').max(64, 'Sale key must be 64 characters or fewer.').optional()
    ),
});

const saleListSchema = z.object({
  status: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

const saleVoidSchema = z.object({ reason: text('Reason', 300).min(5, 'Give a short reason (at least 5 characters).') });

const adjustmentSchema = z.object({
  product_id: id,
  delta: z.coerce.number({ error: 'Change is required.' }).int('Change must be a whole number.').refine((value) => value !== 0, 'Change cannot be 0.'),
  reason: z.enum(['adjustment', 'damaged', 'expired', 'restock'], { error: 'Choose a reason.' }),
  note: optionalText('Note', 300),
});

const inventoryListSchema = z.object({
  product_id: optionalId,
  reason: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

// ---------- Customers, utang, suppliers and purchases (Batch 3) ----------

const nullableContact = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().trim().max(50, 'Contact number must be 50 characters or fewer.').nullable().optional()
);

const customerSchema = z.object({
  name: text('Customer name', 120),
  mobile: nullableContact,
  note: optionalText('Note', 300),
});

const customerUpdateSchema = z.object({
  name: text('Customer name', 120).optional(),
  mobile: nullableContact,
  note: z.string().trim().max(300, 'Note must be 300 characters or fewer.').optional(),
});

const customerListSchema = z.object({
  search,
  include_inactive: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

const utangPaymentSchema = z.object({
  amount: z.coerce.number({ error: 'Amount is required.' }).gt(0, 'Amount must be more than 0.').max(1000000, 'Amount is too large.'),
  payment_method: z.enum(['cash', 'gcash', 'maya'], { error: 'Choose a payment method.' }),
  paid_on: optionalDate,
  note: optionalText('Note', 300),
});

const supplierSchema = z.object({
  name: text('Supplier name', 120),
  contact: nullableContact,
  address: optionalText('Address', 200),
  note: optionalText('Note', 300),
});

const supplierUpdateSchema = z.object({
  name: text('Supplier name', 120).optional(),
  contact: nullableContact,
  address: z.string().trim().max(200, 'Address must be 200 characters or fewer.').optional(),
  note: z.string().trim().max(300, 'Note must be 300 characters or fewer.').optional(),
});

const supplierListSchema = z.object({
  search,
  include_inactive: z.string().trim().optional().default(''),
  page,
  page_size: pageSize,
});

const purchaseItemSchema = z.object({
  product_id: id,
  quantity: z.coerce.number({ error: 'Quantity is required.' }).int('Quantity must be a whole number.').min(1, 'Quantity must be at least 1.'),
  unit_cost: z.coerce.number({ error: 'Unit cost is required.' }).min(0, 'Unit cost cannot be less than 0.').max(1000000, 'Unit cost is too large.'),
});

const purchaseSchema = z.object({
  supplier_id: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    id.nullable().optional()
  ),
  purchased_on: optionalDate,
  note: optionalText('Note', 300),
  items: z.array(purchaseItemSchema).min(1, 'Add at least one item to the purchase.').max(100, 'A purchase can have at most 100 lines.'),
});

const purchaseListSchema = z.object({
  supplier_id: optionalId,
  page,
  page_size: pageSize,
});

// ---------- Expenses (Batch 4) ----------

const expenseSchema = z.object({
  category: text('Category', 100),
  amount: z.coerce.number({ error: 'Amount is required.' }).gt(0, 'Amount must be more than 0.').max(1000000, 'Amount is too large.'),
  expense_date: dateString,
  note: optionalText('Note', 300),
});

const expenseUpdateSchema = z.object({
  category: text('Category', 100).optional(),
  amount: z.coerce.number().gt(0, 'Amount must be more than 0.').max(1000000, 'Amount is too large.').optional(),
  expense_date: z.string().refine(isRealDate, 'Use a real date in the format YYYY-MM-DD.').optional(),
  note: z.string().trim().max(300, 'Note must be 300 characters or fewer.').optional(),
});

const expenseListSchema = z.object({
  category: z.string().trim().max(100).optional().default(''),
  from: optionalDate,
  to: optionalDate,
  page,
  page_size: pageSize,
});

// ---------- Payment settings ----------
const paymentSettingsSchema = z.object({
  label: optionalText('Label', 100),
  account_name: optionalText('Account name', 100),
  instructions: optionalText('Instructions', 500),
  remove_qr: z.preprocess((value) => value === 'true' || value === true, z.boolean().optional().default(false)),
});

// ---------- Helpers and multiple stores (Batch 6) ----------

const helperLoginSchema = z.object({
  username: text('Username', 30),
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.'),
});

const helperCreateSchema = z.object({
  full_name: text('Full name', 100),
  username,
  temporary_password: password,
});

const helperPatchSchema = z.object({
  is_active: z.boolean({ error: 'Choose whether the helper is active.' }),
});

const helperResetPasswordSchema = z.object({
  temporary_password: password,
});

const additionalStoreSchema = z.object({
  store_name: text('Store name', 120),
  owner_name: text('Owner name', 120),
  email,
  mobile,
  address: optionalText('Address', 200),
  username,
  password,
});

const switchStoreSchema = z.object({ store_id: id });

module.exports = {
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  profileSchema,
  adminAccountSchema,
  storeCreateSchema,
  storeUpdateSchema,
  restrictSchema,
  storeListSchema,
  storeLoginSchema,
  storeRegisterSchema,
  storeProfileSchema,
  idParamSchema,
  activityListSchema,
  planSchema,
  subscriptionListSchema,
  subscriptionCreateSchema,
  subscriptionExtendSchema,
  subscriptionCancelSchema,
  subscriptionChangePlanSchema,
  storeSubscriptionSchema,
  invoiceListSchema,
  invoiceVoidSchema,
  paymentListSchema,
  paymentSubmitSchema,
  paymentRejectSchema,
  reportSchema,
  announcementSchema,
  announcementListSchema,
  paymentSettingsSchema,
  productSchema,
  productUpdateSchema,
  productListSchema,
  saleCreateSchema,
  saleListSchema,
  saleVoidSchema,
  adjustmentSchema,
  inventoryListSchema,
  customerSchema,
  customerUpdateSchema,
  customerListSchema,
  utangPaymentSchema,
  supplierSchema,
  supplierUpdateSchema,
  supplierListSchema,
  purchaseSchema,
  purchaseListSchema,
  expenseSchema,
  expenseUpdateSchema,
  expenseListSchema,
  helperLoginSchema,
  helperCreateSchema,
  helperPatchSchema,
  helperResetPasswordSchema,
  additionalStoreSchema,
  switchStoreSchema,
};
