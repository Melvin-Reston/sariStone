// Signing in and out for store owners. Kept apart from the admin session:
// a store token never goes to an admin route, and an admin token never
// goes to a store route.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Store } from './models';

const TOKEN_KEY = 'sarisari_store_token';

interface StoreSessionResponse {
  token: string;
  store: Store;
}

interface RegisterResponse {
  token: string;
  store: Store;
}

@Injectable({ providedIn: 'root' })
export class StoreAuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = `${environment.apiUrl}/store-auth`;

  private readonly currentStore = signal<Store | null>(null);
  readonly store = this.currentStore.asReadonly();

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  register(body: {
    store_name: string;
    owner_name: string;
    email: string;
    mobile: string;
    address: string;
    password: string;
  }): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.api}/register`, body).pipe(tap((session) => this.startSession(session)));
  }

  login(login: string, password: string, rememberMe: boolean): Observable<StoreSessionResponse> {
    return this.http
      .post<StoreSessionResponse>(`${this.api}/login`, { login, password, remember_me: rememberMe })
      .pipe(tap((session) => this.startSession(session)));
  }

  loadCurrentStore(): Observable<{ store: Store; subscription: unknown }> {
    return this.http.get<{ store: Store; subscription: unknown }>(`${environment.apiUrl}/store/me`).pipe(
      tap((response) => this.currentStore.set(response.store)),
    );
  }

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.api}/forgot-password`, { email });
  }

  resetPassword(token: string, newPassword: string): Observable<{ message: string; email: string }> {
    return this.http.post<{ message: string; email: string }>(`${this.api}/reset-password`, { token, new_password: newPassword });
  }

  endSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.currentStore.set(null);
  }

  // After a password change the API returns a fresh token (the old one is
  // signed out everywhere). Keep this session signed in with the new token.
  updateSession(token: string, store: Store): void {
    localStorage.setItem(TOKEN_KEY, token);
    this.currentStore.set(store);
  }

  signOut(): void {
    this.endSession();
    void this.router.navigate(['/store/login']);
  }

  private startSession(session: StoreSessionResponse | RegisterResponse): void {
    localStorage.setItem(TOKEN_KEY, session.token);
    this.currentStore.set(session.store);
  }
}
