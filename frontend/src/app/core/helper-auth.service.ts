// Signing in and out for helpers (cashiers). Kept apart from the store
// owner session: a helper token never goes to a store route, and a
// store token never goes to a helper route.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Helper, Store } from './models';

const TOKEN_KEY = 'sarisari_helper_token';

export interface HelperSession {
  token: string;
  helper: Helper;
  store: Store;
}

@Injectable({ providedIn: 'root' })
export class HelperAuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = `${environment.apiUrl}/helper-auth`;

  private readonly currentHelper = signal<Helper | null>(null);
  readonly helper = this.currentHelper.asReadonly();
  private readonly currentStore = signal<Store | null>(null);
  readonly store = this.currentStore.asReadonly();

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  login(username: string, password: string): Observable<HelperSession> {
    return this.http.post<HelperSession>(`${this.api}/login`, { username, password }).pipe(tap((session) => this.startSession(session)));
  }

  loadCurrentHelper(): Observable<{ helper: Helper; store: Store }> {
    // /helper/me returns no token: keep the token already stored and
    // only refresh who is signed in. (Writing session.token here would
    // store "undefined" and sign the helper out on the next request.)
    return this.http.get<{ helper: Helper; store: Store }>(`${environment.apiUrl}/helper/me`).pipe(
      tap((response) => {
        this.currentHelper.set(response.helper);
        this.currentStore.set(response.store);
      }),
    );
  }

  changePassword(currentPassword: string, newPassword: string): Observable<HelperSession> {
    return this.http
      .post<HelperSession>(`${environment.apiUrl}/helper/change-password`, { current_password: currentPassword, new_password: newPassword })
      .pipe(tap((session) => this.startSession(session)));
  }

  endSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.currentHelper.set(null);
    this.currentStore.set(null);
  }

  signOut(): void {
    this.endSession();
    void this.router.navigate(['/helper/login']);
  }

  private startSession(session: HelperSession): void {
    localStorage.setItem(TOKEN_KEY, session.token);
    this.currentHelper.set(session.helper);
    this.currentStore.set(session.store);
  }
}
