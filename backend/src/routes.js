// Every API address in one file, so it is easy to see what exists and who may use it.
const express = require('express');
const { requireAuth, requireRole } = require('./middleware/auth');
const { validate } = require('./middleware/validate');
const { authLimiter } = require('./middleware/rateLimit');
const s = require('./validators/schemas');

const auth = require('./controllers/auth.controller');
const adminAccount = require('./controllers/adminAccount.controller');
const stores = require('./controllers/stores.controller');
const system = require('./controllers/system.controller');
const plans = require('./controllers/plans.controller');
const subscriptions = require('./controllers/subscriptions.controller');
const invoices = require('./controllers/invoices.controller');
const reports = require('./controllers/reports.controller');
const announcements = require('./controllers/announcements.controller');
const storePortal = require('./controllers/storePortal.controller');
const storeAuth = require('./controllers/storeAuth.controller');
const storeSales = require('./controllers/storeSales.controller');
const storeCredit = require('./controllers/storeCredit.controller');
const storeReports = require('./controllers/storeReports.controller');
const helperAuth = require('./controllers/helperAuth.controller');
const storeGroup = require('./controllers/storeGroup.controller');
const { requireStore } = require('./middleware/storeAuth');
const { requireHelper } = require('./middleware/helperAuth');
const { uploadSingle } = require('./utils/uploads');

const router = express.Router();
const idParam = validate(s.idParamSchema, 'params');

router.get('/health', (req, res) => res.json({ status: 'ok' }));

// ---------- Public (no sign-in needed). There is no admin sign-up route. ----------
router.post('/auth/login', authLimiter, validate(s.loginSchema), auth.login);
router.post('/auth/forgot-password', authLimiter, validate(s.forgotPasswordSchema), auth.forgotPassword);
router.post('/auth/reset-password', authLimiter, validate(s.resetPasswordSchema), auth.resetPassword);

// Store sign-up and sign-in (public). Store owners sign up themselves; admins never do.
router.post('/store-auth/register', authLimiter, validate(s.storeRegisterSchema), storeAuth.register);
router.post('/store-auth/login', authLimiter, validate(s.storeLoginSchema), storeAuth.login);
router.post('/store-auth/forgot-password', authLimiter, validate(s.forgotPasswordSchema), storeAuth.forgotPassword);
router.post('/store-auth/reset-password', authLimiter, validate(s.resetPasswordSchema), storeAuth.resetPassword);

// Helper sign-in (public). Helpers have no email reset: the store owner
// resets a helper password from My store.
router.post('/helper-auth/login', authLimiter, validate(s.helperLoginSchema), helperAuth.login);

router.get('/plans/active', plans.listActivePlans); // for the Choose Plan screen

// ---------- Store-facing routes (need a store token from /store-auth/login) ----------
const store = express.Router();
store.use(requireStore);
store.get('/me', storePortal.getMe);
store.patch('/me', validate(s.storeProfileSchema), storePortal.updateMe);
store.post('/change-password', validate(s.changePasswordSchema), storePortal.changePassword);
store.get('/dashboard', storePortal.getDashboard);
store.get('/subscription', storePortal.getMySubscription);
store.post('/subscription', validate(s.storeSubscriptionSchema), storePortal.createMySubscription);
store.post('/subscription/change-plan', validate(s.storeSubscriptionSchema), storePortal.changeMyPlan);
store.get('/announcements', storePortal.listMyAnnouncements);
store.get('/payment-info', storePortal.getPaymentInfo);
store.get('/payment-info/qr', storePortal.getPaymentQr);
store.get('/invoices', storePortal.listMyInvoices);
store.get('/invoices/:id', idParam, storePortal.getMyInvoice);
store.post('/invoices/:id/payments', idParam, uploadSingle('screenshot'), validate(s.paymentSubmitSchema), storePortal.submitPayment);
// Products, sales and stock (Batch 2)
store.get('/products', validate(s.productListSchema, 'query'), storeSales.listProducts);
store.get('/products/new-barcode', storeSales.newBarcode);
store.post('/products', validate(s.productSchema), storeSales.createProduct);
store.get('/products/:id', idParam, storeSales.getProduct);
store.patch('/products/:id', idParam, validate(s.productUpdateSchema), storeSales.updateProduct);
store.delete('/products/:id', idParam, storeSales.deleteProduct);
store.post('/sales', validate(s.saleCreateSchema), storeSales.createSale);
store.get('/sales', validate(s.saleListSchema, 'query'), storeSales.listSales);
store.get('/sales/:id', idParam, storeSales.getSale);
store.post('/sales/:id/void', idParam, validate(s.saleVoidSchema), storeSales.voidSale);
store.get('/inventory', validate(s.inventoryListSchema, 'query'), storeSales.listMovements);
store.post('/inventory/adjustments', validate(s.adjustmentSchema), storeSales.createAdjustment);
// Customers and utang (Batch 3)
store.get('/utang', storeCredit.getUtangSummary);
store.get('/customers', validate(s.customerListSchema, 'query'), storeCredit.listCustomers);
store.post('/customers', validate(s.customerSchema), storeCredit.createCustomer);
store.get('/customers/:id', idParam, storeCredit.getCustomer);
store.patch('/customers/:id', idParam, validate(s.customerUpdateSchema), storeCredit.updateCustomer);
store.delete('/customers/:id', idParam, storeCredit.deleteCustomer);
store.post('/customers/:id/payments', idParam, validate(s.utangPaymentSchema), storeCredit.recordUtangPayment);
// Suppliers and restock purchases (Batch 3)
store.get('/suppliers', validate(s.supplierListSchema, 'query'), storeCredit.listSuppliers);
store.post('/suppliers', validate(s.supplierSchema), storeCredit.createSupplier);
store.get('/suppliers/:id', idParam, storeCredit.getSupplier);
store.patch('/suppliers/:id', idParam, validate(s.supplierUpdateSchema), storeCredit.updateSupplier);
store.delete('/suppliers/:id', idParam, storeCredit.deleteSupplier);
store.post('/purchases', validate(s.purchaseSchema), storeCredit.createPurchase);
store.get('/purchases', validate(s.purchaseListSchema, 'query'), storeCredit.listPurchases);
store.get('/purchases/:id', idParam, storeCredit.getPurchase);
// Expenses and reports (Batch 4)
store.get('/expenses', validate(s.expenseListSchema, 'query'), storeReports.listExpenses);
store.post('/expenses', validate(s.expenseSchema), storeReports.createExpense);
store.patch('/expenses/:id', idParam, validate(s.expenseUpdateSchema), storeReports.updateExpense);
store.delete('/expenses/:id', idParam, storeReports.deleteExpense);
store.get('/reports/summary', validate(s.reportSchema, 'query'), storeReports.summaryReport);
store.get('/reports/sales', validate(s.reportSchema, 'query'), storeReports.salesReport);
store.get('/reports/utang', validate(s.reportSchema, 'query'), storeReports.utangReport);
store.get('/reports/stock', validate(s.reportSchema, 'query'), storeReports.stockReport);
// Helpers (Batch 6): managed by the store owner only.
store.get('/helpers', helperAuth.listHelpers);
store.post('/helpers', validate(s.helperCreateSchema), helperAuth.createHelper);
store.get('/helpers/:id', idParam, helperAuth.getHelper);
store.patch('/helpers/:id', idParam, validate(s.helperPatchSchema), helperAuth.updateHelper);
store.post('/helpers/:id/reset-password', idParam, validate(s.helperResetPasswordSchema), helperAuth.resetHelperPassword);
// Multiple stores (Batch 6): one level of extra stores, switched by token.
store.get('/my-stores', storeGroup.listMyStores);
store.post('/my-stores', validate(s.additionalStoreSchema), storeGroup.createAdditionalStore);
store.post('/switch-store', validate(s.switchStoreSchema), storeGroup.switchStore);
router.use('/store', store);

// ---------- Helper-facing routes (need a helper token from /helper-auth/login) ----------
// Only the routes a helper may use are mounted here. Voiding, inventory
// adjustments, product management, utang payments, suppliers, purchases,
// expenses, reports, payments, subscriptions, settings and helper
// management are simply not present, so a helper token gets 404 there.
const helper = express.Router();
helper.use(requireHelper);
helper.get('/me', helperAuth.getMe);
helper.post('/change-password', validate(s.changePasswordSchema), helperAuth.changePassword);
helper.get('/dashboard', storePortal.getDashboard);
helper.get('/products', validate(s.productListSchema, 'query'), storeSales.listProducts);
helper.get('/products/:id', idParam, storeSales.getProduct);
helper.post('/sales', validate(s.saleCreateSchema), storeSales.createSale);
helper.get('/sales', validate(s.saleListSchema, 'query'), storeSales.listSales);
helper.get('/sales/:id', idParam, storeSales.getSale);
helper.get('/customers', validate(s.customerListSchema, 'query'), storeCredit.listCustomers);
helper.get('/customers/:id', idParam, storeCredit.getCustomer);
// Anything else under /helper is not a helper route (voids, adjustments,
// product management, utang payments, suppliers, expenses, reports,
// payments, subscriptions, settings, helper management): answer 404
// here, instead of falling through to the admin routes below.
helper.use((req, res) => {
  res.status(404).json({ message: 'Not found.' });
});
router.use('/helper', helper);

// ---------- Everything below needs a signed-in Super User or Admin ----------
router.use(requireAuth);

// Own account
router.get('/auth/me', auth.me);
router.patch('/auth/me', validate(s.profileSchema), auth.updateProfile);
router.post('/auth/change-password', validate(s.changePasswordSchema), auth.changePassword);
router.post('/auth/logout', auth.logout);

// Overview
router.get('/overview', system.getOverview);

// Stores
router.get('/stores', validate(s.storeListSchema, 'query'), stores.listStores);
router.post('/stores', validate(s.storeCreateSchema), stores.createStore);
router.get('/stores/:id', idParam, stores.getStore);
router.patch('/stores/:id', idParam, validate(s.storeUpdateSchema), stores.updateStore);
router.post('/stores/:id/restrict', idParam, validate(s.restrictSchema), stores.restrictStore);
router.post('/stores/:id/unrestrict', idParam, stores.unrestrictStore);
router.post('/stores/:id/reset-password', idParam, stores.resetStorePassword);

// Plans & Packages
router.get('/plans', plans.listPlans);
router.post('/plans', validate(s.planSchema), plans.createPlan);
router.patch('/plans/:id', idParam, validate(s.planSchema), plans.updatePlan);
router.post('/plans/:id/activate', idParam, plans.activatePlan);
router.post('/plans/:id/deactivate', idParam, plans.deactivatePlan);
router.delete('/plans/:id', idParam, plans.deletePlan);

// Subscriptions (one store, one plan)
router.get('/subscriptions', validate(s.subscriptionListSchema, 'query'), subscriptions.listSubscriptions);
router.post('/subscriptions', validate(s.subscriptionCreateSchema), subscriptions.createSubscription);
router.get('/subscriptions/:id', idParam, subscriptions.getSubscription);
router.post('/subscriptions/:id/extend', idParam, validate(s.subscriptionExtendSchema), subscriptions.extendSubscription);
router.post('/subscriptions/:id/cancel', idParam, validate(s.subscriptionCancelSchema), subscriptions.cancelSubscription);
router.post('/subscriptions/:id/change-plan', idParam, validate(s.subscriptionChangePlanSchema), subscriptions.changePlan);

// Payments & Invoices
router.get('/invoices', validate(s.invoiceListSchema, 'query'), invoices.listInvoices);
router.get('/invoices/:id', idParam, invoices.getInvoice);
router.post('/invoices/:id/void', idParam, validate(s.invoiceVoidSchema), invoices.voidInvoice);
router.post('/invoices/:id/payments', idParam, uploadSingle('screenshot'), validate(s.paymentSubmitSchema), invoices.recordPayment);
router.get('/payments', validate(s.paymentListSchema, 'query'), invoices.listPayments);
router.get('/payments/:id', idParam, invoices.getPayment);
router.get('/payments/:id/screenshot', idParam, invoices.getPaymentScreenshot);
router.post('/payments/:id/confirm', idParam, invoices.confirmPayment);
router.post('/payments/:id/reject', idParam, validate(s.paymentRejectSchema), invoices.rejectPayment);

// Reports (add ?format=csv to download)
router.get('/reports/income', validate(s.reportSchema, 'query'), reports.incomeReport);
router.get('/reports/subscriptions', validate(s.reportSchema, 'query'), reports.subscriptionsReport);
router.get('/reports/stores', validate(s.reportSchema, 'query'), reports.storesReport);

// Announcements
router.get('/announcements', validate(s.announcementListSchema, 'query'), announcements.listAnnouncements);
router.post('/announcements', validate(s.announcementSchema), announcements.createAnnouncement);
router.patch('/announcements/:id', idParam, validate(s.announcementSchema), announcements.updateAnnouncement);
router.delete('/announcements/:id', idParam, announcements.deleteAnnouncement);

// Activity log
router.get('/activity', validate(s.activityListSchema, 'query'), system.listActivity);

// Settings
router.get('/settings', system.getSettings);
router.put('/settings/payment', uploadSingle('qr_image'), validate(s.paymentSettingsSchema), system.updatePaymentSettings);
router.get('/settings/payment/qr', system.getPaymentQrImage);

// ---------- Super User only: manage the Admin account ----------
const superUserOnly = requireRole('super_user');
router.get('/admin-account', superUserOnly, adminAccount.getAdminAccount);
router.patch('/admin-account', superUserOnly, validate(s.adminAccountSchema), adminAccount.updateAdminAccount);
router.post('/admin-account/reset-password', superUserOnly, adminAccount.resetAdminPassword);
router.post('/admin-account/unlock', superUserOnly, adminAccount.unlockAdminAccount);

module.exports = router;
