// API calls for the store app (signed-in store owners).
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Announcement,
  BestSeller,
  Customer,
  DailySale,
  DashboardLowStock,
  Expense,
  GroupStore,
  Helper,
  Invoice,
  LedgerEntry,
  Payment,
  PaymentSettings,
  Plan,
  Product,
  Purchase,
  RecentSale,
  ReportSummary,
  Sale,
  StockMovement,
  Store,
  Subscription,
  Supplier,
  UtangPayment,
  UtangSummary,
} from './models';
import { toParams } from './helpers';

export interface StoreDashboard {
  store: Store;
  subscription: Subscription | null;
  next_invoice: Invoice | null;
  announcements: Announcement[];
  products_available: boolean;
  product_count: number;
  today_sales_total: string;
  today_sales_count: number;
  today_profit: string;
  yesterday_sales_total?: string;
  prior_7_days_total?: string;
  running_low_count?: number;
  low_stock_products?: DashboardLowStock[];
  low_stock_count: number;
  out_of_stock_count: number;
  near_expiry_count: number;
  expired_count: number;
  best_sellers: BestSeller[];
  recent_sales: RecentSale[];
  daily_sales: DailySale[];
  total_owed: string;
  customers_owing: number;
  month_profit: string;
}

export interface CustomerList {
  items: Customer[];
  total: number;
  page: number;
  page_size: number;
}

export interface SupplierList {
  items: Supplier[];
  total: number;
  page: number;
  page_size: number;
}

export interface PurchaseList {
  items: Purchase[];
  total: number;
  page: number;
  page_size: number;
}

export interface ExpenseList {
  items: Expense[];
  total: number;
  page: number;
  page_size: number;
  filtered_total: string;
  month_total: string;
  categories: string[];
}

export interface ProductList {
  items: Product[];
  total: number;
  low_stock_count?: number;
  page: number;
  page_size: number;
  categories: string[];
}

export interface SaleList {
  items: Sale[];
  total: number;
  page: number;
  page_size: number;
}

export interface MovementList {
  items: StockMovement[];
  total: number;
  page: number;
  page_size: number;
}

@Injectable({ providedIn: 'root' })
export class StoreApiService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/store`;

  getMe(): Observable<{ store: Store; subscription: Subscription | null }> {
    return this.http.get<{ store: Store; subscription: Subscription | null }>(`${this.api}/me`);
  }

  updateMe(body: Record<string, unknown>): Observable<{ store: Store }> {
    return this.http.patch<{ store: Store }>(`${this.api}/me`, body);
  }

  changePassword(currentPassword: string, newPassword: string): Observable<{ message: string; token: string; store: Store }> {
    return this.http.post<{ message: string; token: string; store: Store }>(`${this.api}/change-password`, {
      current_password: currentPassword,
      new_password: newPassword,
    });
  }

  getDashboard(): Observable<StoreDashboard> {
    return this.http.get<StoreDashboard>(`${this.api}/dashboard`);
  }

  listActivePlans(): Observable<{ items: Plan[] }> {
    return this.http.get<{ items: Plan[] }>(`${environment.apiUrl}/plans/active`);
  }

  getSubscription(): Observable<{ subscription: Subscription | null }> {
    return this.http.get<{ subscription: Subscription | null }>(`${this.api}/subscription`);
  }

  createSubscription(planId: number): Observable<{ subscription: Subscription }> {
    return this.http.post<{ subscription: Subscription }>(`${this.api}/subscription`, { plan_id: planId });
  }

  changePlan(planId: number): Observable<{ subscription: Subscription }> {
    return this.http.post<{ subscription: Subscription }>(`${this.api}/subscription/change-plan`, { plan_id: planId });
  }

  listAnnouncements(): Observable<{ items: Announcement[] }> {
    return this.http.get<{ items: Announcement[] }>(`${this.api}/announcements`);
  }

  getPaymentInfo(): Observable<PaymentSettings> {
    return this.http.get<PaymentSettings>(`${this.api}/payment-info`);
  }

  // The QR image is only sent to signed-in stores, so it is fetched with the
  // token (a plain <img> link would send no token and would be refused).
  paymentQrImage(): Observable<Blob> {
    return this.http.get(`${this.api}/payment-info/qr`, { responseType: 'blob' });
  }

  listInvoices(): Observable<{ items: Invoice[] }> {
    return this.http.get<{ items: Invoice[] }>(`${this.api}/invoices`);
  }

  getInvoice(id: number): Observable<{ invoice: Invoice; payments: Payment[] }> {
    return this.http.get<{ invoice: Invoice; payments: Payment[] }>(`${this.api}/invoices/${id}`);
  }

  submitPayment(id: number, form: FormData): Observable<{ payment: Payment; message: string }> {
    return this.http.post<{ payment: Payment; message: string }>(`${this.api}/invoices/${id}/payments`, form);
  }

  // Products, sales and stock (Batch 2)
  listProducts(params: Record<string, string | number | null | undefined>): Observable<ProductList> {
    return this.http.get<ProductList>(`${this.api}/products`, { params: toParams(params) });
  }

  newBarcode(): Observable<{ barcode: string }> {
    return this.http.get<{ barcode: string }>(`${this.api}/products/new-barcode`);
  }

  createProduct(body: Record<string, unknown>): Observable<{ product: Product }> {
    return this.http.post<{ product: Product }>(`${this.api}/products`, body);
  }

  updateProduct(id: number, body: Record<string, unknown>): Observable<{ product: Product }> {
    return this.http.patch<{ product: Product }>(`${this.api}/products/${id}`, body);
  }

  deleteProduct(id: number): Observable<{ product?: Product; deactivated?: boolean; message: string }> {
    return this.http.delete<{ product?: Product; deactivated?: boolean; message: string }>(`${this.api}/products/${id}`);
  }

  createSale(body: Record<string, unknown>): Observable<{ sale: Sale }> {
    return this.http.post<{ sale: Sale }>(`${this.api}/sales`, body);
  }

  listSales(params: Record<string, string | number | null | undefined>): Observable<SaleList> {
    return this.http.get<SaleList>(`${this.api}/sales`, { params: toParams(params) });
  }

  getSale(id: number): Observable<{ sale: Sale }> {
    return this.http.get<{ sale: Sale }>(`${this.api}/sales/${id}`);
  }

  voidSale(id: number, reason: string): Observable<{ sale: Sale }> {
    return this.http.post<{ sale: Sale }>(`${this.api}/sales/${id}/void`, { reason });
  }

  listMovements(params: Record<string, string | number | null | undefined>): Observable<MovementList> {
    return this.http.get<MovementList>(`${this.api}/inventory`, { params: toParams(params) });
  }

  createAdjustment(body: Record<string, unknown>): Observable<{ movement: StockMovement; product: Product }> {
    return this.http.post<{ movement: StockMovement; product: Product }>(`${this.api}/inventory/adjustments`, body);
  }

  // Customers and utang (Batch 3)
  listCustomers(params: Record<string, string | number | null | undefined>): Observable<CustomerList> {
    return this.http.get<CustomerList>(`${this.api}/customers`, { params: toParams(params) });
  }

  createCustomer(body: Record<string, unknown>): Observable<{ customer: Customer }> {
    return this.http.post<{ customer: Customer }>(`${this.api}/customers`, body);
  }

  getCustomer(id: number): Observable<{ customer: Customer; ledger: LedgerEntry[] }> {
    return this.http.get<{ customer: Customer; ledger: LedgerEntry[] }>(`${this.api}/customers/${id}`);
  }

  updateCustomer(id: number, body: Record<string, unknown>): Observable<{ customer: Customer }> {
    return this.http.patch<{ customer: Customer }>(`${this.api}/customers/${id}`, body);
  }

  deleteCustomer(id: number): Observable<{ customer?: Customer; deactivated?: boolean; message: string }> {
    return this.http.delete<{ customer?: Customer; deactivated?: boolean; message: string }>(`${this.api}/customers/${id}`);
  }

  recordUtangPayment(id: number, body: Record<string, unknown>): Observable<{ payment: UtangPayment; customer: Customer }> {
    return this.http.post<{ payment: UtangPayment; customer: Customer }>(`${this.api}/customers/${id}/payments`, body);
  }

  getUtangSummary(): Observable<UtangSummary> {
    return this.http.get<UtangSummary>(`${this.api}/utang`);
  }

  // Suppliers and purchases (Batch 3)
  listSuppliers(params: Record<string, string | number | null | undefined>): Observable<SupplierList> {
    return this.http.get<SupplierList>(`${this.api}/suppliers`, { params: toParams(params) });
  }

  createSupplier(body: Record<string, unknown>): Observable<{ supplier: Supplier }> {
    return this.http.post<{ supplier: Supplier }>(`${this.api}/suppliers`, body);
  }

  getSupplier(id: number): Observable<{ supplier: Supplier; purchases: Purchase[] }> {
    return this.http.get<{ supplier: Supplier; purchases: Purchase[] }>(`${this.api}/suppliers/${id}`);
  }

  updateSupplier(id: number, body: Record<string, unknown>): Observable<{ supplier: Supplier }> {
    return this.http.patch<{ supplier: Supplier }>(`${this.api}/suppliers/${id}`, body);
  }

  deleteSupplier(id: number): Observable<{ supplier?: Supplier; deactivated?: boolean; message: string }> {
    return this.http.delete<{ supplier?: Supplier; deactivated?: boolean; message: string }>(`${this.api}/suppliers/${id}`);
  }

  createPurchase(body: Record<string, unknown>): Observable<{ purchase: Purchase }> {
    return this.http.post<{ purchase: Purchase }>(`${this.api}/purchases`, body);
  }

  listPurchases(params: Record<string, string | number | null | undefined>): Observable<PurchaseList> {
    return this.http.get<PurchaseList>(`${this.api}/purchases`, { params: toParams(params) });
  }

  getPurchase(id: number): Observable<{ purchase: Purchase }> {
    return this.http.get<{ purchase: Purchase }>(`${this.api}/purchases/${id}`);
  }

  // Expenses and reports (Batch 4)
  listExpenses(params: Record<string, string | number | null | undefined>): Observable<ExpenseList> {
    return this.http.get<ExpenseList>(`${this.api}/expenses`, { params: toParams(params) });
  }

  createExpense(body: Record<string, unknown>): Observable<{ expense: Expense }> {
    return this.http.post<{ expense: Expense }>(`${this.api}/expenses`, body);
  }

  updateExpense(id: number, body: Record<string, unknown>): Observable<{ expense: Expense }> {
    return this.http.patch<{ expense: Expense }>(`${this.api}/expenses/${id}`, body);
  }

  deleteExpense(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.api}/expenses/${id}`);
  }

  getReportSummary(params: Record<string, string | null | undefined>): Observable<ReportSummary> {
    return this.http.get<ReportSummary>(`${this.api}/reports/summary`, { params: toParams(params) });
  }

  // Helpers and multiple stores (Batch 6)
  listHelpers(): Observable<{ items: Helper[] }> {
    return this.http.get<{ items: Helper[] }>(`${this.api}/helpers`);
  }

  createHelper(body: Record<string, unknown>): Observable<{ helper: Helper }> {
    return this.http.post<{ helper: Helper }>(`${this.api}/helpers`, body);
  }

  updateHelper(id: number, isActive: boolean): Observable<{ helper: Helper }> {
    return this.http.patch<{ helper: Helper }>(`${this.api}/helpers/${id}`, { is_active: isActive });
  }

  resetHelperPassword(id: number, temporaryPassword: string): Observable<{ helper: Helper; message: string }> {
    return this.http.post<{ helper: Helper; message: string }>(`${this.api}/helpers/${id}/reset-password`, { temporary_password: temporaryPassword });
  }

  listMyStores(): Observable<{ items: GroupStore[] }> {
    return this.http.get<{ items: GroupStore[] }>(`${this.api}/my-stores`);
  }

  createAdditionalStore(body: Record<string, unknown>): Observable<{ store: Store }> {
    return this.http.post<{ store: Store }>(`${this.api}/my-stores`, body);
  }

  switchStore(storeId: number): Observable<{ token: string; store: Store }> {
    return this.http.post<{ token: string; store: Store }>(`${this.api}/switch-store`, { store_id: storeId });
  }

  downloadReportCsv(kind: 'sales' | 'utang' | 'stock', params: Record<string, string | null | undefined>): Observable<Blob> {
    return this.http.get(`${this.api}/reports/${kind}`, { params: toParams({ ...params, format: 'csv' }), responseType: 'blob' });
  }
}
