// API calls for helpers (signed-in cashiers). Only the routes a helper
// may use exist on the helper router: dashboard, products (read),
// sales (create and history) and customers (read).
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Customer, Helper, LedgerEntry, Product, Sale, Store } from './models';
import { CustomerList, ProductList, SaleList, StoreDashboard } from './store-api.service';
import { toParams } from './helpers';

@Injectable({ providedIn: 'root' })
export class HelperApiService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/helper`;

  getMe(): Observable<{ helper: Helper; store: Store }> {
    return this.http.get<{ helper: Helper; store: Store }>(`${this.api}/me`);
  }

  getDashboard(): Observable<StoreDashboard> {
    return this.http.get<StoreDashboard>(`${this.api}/dashboard`);
  }

  listProducts(params: Record<string, string | number | null | undefined>): Observable<ProductList> {
    return this.http.get<ProductList>(`${this.api}/products`, { params: toParams(params) });
  }

  getProduct(id: number): Observable<{ product: Product }> {
    return this.http.get<{ product: Product }>(`${this.api}/products/${id}`);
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

  listCustomers(params: Record<string, string | number | null | undefined>): Observable<CustomerList> {
    return this.http.get<CustomerList>(`${this.api}/customers`, { params: toParams(params) });
  }

  getCustomer(id: number): Observable<{ customer: Customer; ledger: LedgerEntry[] }> {
    return this.http.get<{ customer: Customer; ledger: LedgerEntry[] }>(`${this.api}/customers/${id}`);
  }
}
