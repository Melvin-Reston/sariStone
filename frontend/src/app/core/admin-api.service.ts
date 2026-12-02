// API calls for the admin console.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { toParams } from './helpers';
import { ActivityEntry, Admin, Announcement, Invoice, OverviewCounts, Payment, PaymentSettings, Plan, Store, Subscription } from './models';

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  getOverview(): Observable<{ counts: OverviewCounts; recent_stores: Store[]; recent_activity: ActivityEntry[] }> {
    return this.http.get<{ counts: OverviewCounts; recent_stores: Store[]; recent_activity: ActivityEntry[] }>(`${this.api}/overview`);
  }

  listStores(query: Record<string, string | number>): Observable<Paged<Store>> {
    return this.http.get<Paged<Store>>(`${this.api}/stores`, { params: toParams(query) });
  }

  getStore(id: number): Observable<{ store: Store }> {
    return this.http.get<{ store: Store }>(`${this.api}/stores/${id}`);
  }

  createStore(body: Record<string, unknown>): Observable<{ store: Store }> {
    return this.http.post<{ store: Store }>(`${this.api}/stores`, body);
  }

  updateStore(id: number, body: Record<string, unknown>): Observable<{ store: Store }> {
    return this.http.patch<{ store: Store }>(`${this.api}/stores/${id}`, body);
  }

  restrictStore(id: number, reason: string): Observable<{ store: Store }> {
    return this.http.post<{ store: Store }>(`${this.api}/stores/${id}/restrict`, { reason });
  }

  unrestrictStore(id: number): Observable<{ store: Store }> {
    return this.http.post<{ store: Store }>(`${this.api}/stores/${id}/unrestrict`, {});
  }

  resetStorePassword(id: number): Observable<{ temporary_password: string }> {
    return this.http.post<{ temporary_password: string }>(`${this.api}/stores/${id}/reset-password`, {});
  }

  listPlans(): Observable<{ items: Plan[] }> {
    return this.http.get<{ items: Plan[] }>(`${this.api}/plans`);
  }

  createPlan(body: Record<string, unknown>): Observable<{ plan: Plan }> {
    return this.http.post<{ plan: Plan }>(`${this.api}/plans`, body);
  }

  updatePlan(id: number, body: Record<string, unknown>): Observable<{ plan: Plan }> {
    return this.http.patch<{ plan: Plan }>(`${this.api}/plans/${id}`, body);
  }

  setPlanActive(id: number, active: boolean): Observable<{ plan: Plan }> {
    return this.http.post<{ plan: Plan }>(`${this.api}/plans/${id}/${active ? 'activate' : 'deactivate'}`, {});
  }

  deletePlan(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.api}/plans/${id}`);
  }

  listSubscriptions(query: Record<string, string | number>): Observable<Paged<Subscription> & { counts: Record<string, number> }> {
    return this.http.get<Paged<Subscription> & { counts: Record<string, number> }>(`${this.api}/subscriptions`, { params: toParams(query) });
  }

  getSubscription(id: number): Observable<{ subscription: Subscription; invoices: Invoice[] }> {
    return this.http.get<{ subscription: Subscription; invoices: Invoice[] }>(`${this.api}/subscriptions/${id}`);
  }

  createSubscription(body: Record<string, unknown>): Observable<{ subscription: Subscription }> {
    return this.http.post<{ subscription: Subscription }>(`${this.api}/subscriptions`, body);
  }

  extendSubscription(id: number, months: number): Observable<{ subscription: Subscription }> {
    return this.http.post<{ subscription: Subscription }>(`${this.api}/subscriptions/${id}/extend`, { months });
  }

  cancelSubscription(id: number, reason: string): Observable<{ subscription: Subscription }> {
    return this.http.post<{ subscription: Subscription }>(`${this.api}/subscriptions/${id}/cancel`, { reason });
  }

  changePlan(id: number, body: Record<string, unknown>): Observable<{ subscription: Subscription }> {
    return this.http.post<{ subscription: Subscription }>(`${this.api}/subscriptions/${id}/change-plan`, body);
  }

  listInvoices(query: Record<string, string | number>): Observable<Paged<Invoice> & { totals: Record<string, unknown> }> {
    return this.http.get<Paged<Invoice> & { totals: Record<string, unknown> }>(`${this.api}/invoices`, { params: toParams(query) });
  }

  getInvoice(id: number): Observable<{ invoice: Invoice; payments: Payment[] }> {
    return this.http.get<{ invoice: Invoice; payments: Payment[] }>(`${this.api}/invoices/${id}`);
  }

  voidInvoice(id: number, reason: string): Observable<{ invoice: Invoice }> {
    return this.http.post<{ invoice: Invoice }>(`${this.api}/invoices/${id}/void`, { reason });
  }

  recordPayment(id: number, form: FormData): Observable<{ payment: Payment; invoice: Invoice }> {
    return this.http.post<{ payment: Payment; invoice: Invoice }>(`${this.api}/invoices/${id}/payments`, form);
  }

  listPayments(query: Record<string, string | number>): Observable<Paged<Payment> & { pending_count: number }> {
    return this.http.get<Paged<Payment> & { pending_count: number }>(`${this.api}/payments`, { params: toParams(query) });
  }

  confirmPayment(id: number): Observable<{ payment: Payment }> {
    return this.http.post<{ payment: Payment }>(`${this.api}/payments/${id}/confirm`, {});
  }

  rejectPayment(id: number, reason: string): Observable<{ payment: Payment }> {
    return this.http.post<{ payment: Payment }>(`${this.api}/payments/${id}/reject`, { reason });
  }

  // Images are only sent to signed-in admins, so they are fetched with the
  // token (a plain <img> link would send no token and would be refused).
  paymentQrImage(): Observable<Blob> {
    return this.http.get(`${this.api}/settings/payment/qr`, { responseType: 'blob' });
  }

  paymentScreenshot(id: number): Observable<Blob> {
    return this.http.get(`${this.api}/payments/${id}/screenshot`, { responseType: 'blob' });
  }

  getReport(kind: 'income' | 'subscriptions' | 'stores', query: Record<string, string | number>): Observable<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>(`${this.api}/reports/${kind}`, { params: toParams(query) });
  }

  downloadReport(kind: 'income' | 'subscriptions' | 'stores', query: Record<string, string | number>): Observable<Blob> {
    return this.http.get(`${this.api}/reports/${kind}`, { params: toParams({ ...query, format: 'csv' }), responseType: 'blob' });
  }

  listAnnouncements(query: Record<string, string | number>): Observable<Paged<Announcement>> {
    return this.http.get<Paged<Announcement>>(`${this.api}/announcements`, { params: toParams(query) });
  }

  createAnnouncement(body: Record<string, unknown>): Observable<{ announcement: Announcement }> {
    return this.http.post<{ announcement: Announcement }>(`${this.api}/announcements`, body);
  }

  updateAnnouncement(id: number, body: Record<string, unknown>): Observable<{ announcement: Announcement }> {
    return this.http.patch<{ announcement: Announcement }>(`${this.api}/announcements/${id}`, body);
  }

  deleteAnnouncement(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.api}/announcements/${id}`);
  }

  listActivity(query: Record<string, string | number>): Observable<Paged<ActivityEntry> & { admins: Admin[] }> {
    return this.http.get<Paged<ActivityEntry> & { admins: Admin[] }>(`${this.api}/activity`, { params: toParams(query) });
  }

  getSettings(): Observable<{ payment: PaymentSettings }> {
    return this.http.get<{ payment: PaymentSettings }>(`${this.api}/settings`);
  }

  updatePaymentSettings(form: FormData): Observable<{ payment: PaymentSettings }> {
    return this.http.put<{ payment: PaymentSettings }>(`${this.api}/settings/payment`, form);
  }

  getAdminAccount(): Observable<{ admin: Admin & { is_locked: boolean; locked_until: string | null; created_at: string } }> {
    return this.http.get<{ admin: Admin & { is_locked: boolean; locked_until: string | null; created_at: string } }>(`${this.api}/admin-account`);
  }

  updateAdminAccount(body: Record<string, unknown>): Observable<{ admin: Admin }> {
    return this.http.patch<{ admin: Admin }>(`${this.api}/admin-account`, body);
  }

  resetAdminPassword(): Observable<{ admin: Admin; temporary_password: string }> {
    return this.http.post<{ admin: Admin; temporary_password: string }>(`${this.api}/admin-account/reset-password`, {});
  }

  unlockAdminAccount(): Observable<{ admin: Admin }> {
    return this.http.post<{ admin: Admin }>(`${this.api}/admin-account/unlock`, {});
  }
}
