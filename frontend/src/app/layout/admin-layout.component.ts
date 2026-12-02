import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { AdminApiService } from '../core/admin-api.service';

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="admin-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <a class="brand" routerLink="/overview">
            <span class="brand-mark-box"><img class="brand-mark-img" src="stone-mark.png" alt="" aria-hidden="true"></span>
            <span class="brand-text">
              <span class="brand-name">SariStone</span>
              <span class="brand-sub">Admin Console</span>
            </span>
          </a>
          <button class="admin-signout-icon" type="button" (click)="signOut()" aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>
          </button>
          <nav class="topnav" aria-label="Admin">
            <p class="nav-label" aria-hidden="true">Overview</p>
            <a routerLink="/overview" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>
              <span class="nav-text">Overview</span>
            </a>
            <p class="nav-label" aria-hidden="true">Manage</p>
            <a routerLink="/stores" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5h16V20H4z"/><path d="M9.5 20v-5.5h5V20"/></svg>
              <span class="nav-text">Stores</span>
              @if (storeCount() !== null) {
                <span class="nav-badge">{{ storeCount() }}</span>
              }
            </a>
            <a routerLink="/plans" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0l-7-7V3.5h10.1l7 7a2 2 0 0 1 0 2.9Z"/><circle cx="7.5" cy="7.5" r="1.4"/></svg>
              <span class="nav-text">Plans</span>
            </a>
            <a routerLink="/subscriptions" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5.5" width="18" height="14" rx="2.5"/><path d="M3 10h18"/><path d="M7 15h4"/></svg>
              <span class="nav-text">Subscriptions</span>
            </a>
            <a routerLink="/payments" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12V20l-2-1.4L14 20l-2-1.4L10 20l-2-1.4L6 20Z"/><path d="M9 8.5h6M9 12.5h6"/></svg>
              <span class="nav-text">Payments</span>
              @if ((pendingCount() ?? 0) > 0) {
                <span class="nav-badge">{{ pendingCount() }}</span>
              }
            </a>
            <p class="nav-label" aria-hidden="true">Insight</p>
            <a routerLink="/reports" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V4"/><path d="M4 20h16"/><path d="M8.5 16v-5M12.5 16V8M16.5 16v-3"/></svg>
              <span class="nav-text">Reports</span>
            </a>
            <a routerLink="/activity" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>
              <span class="nav-text">Activity</span>
            </a>
            <p class="nav-label" aria-hidden="true">System</p>
            <a routerLink="/announcements" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v3l3 .5V11Z"/><path d="M6 11 18 5.5v13L6 13.5"/><path d="M9 14.5V17a2 2 0 0 0 4 0v-1.5"/></svg>
              <span class="nav-text">Announcements</span>
            </a>
            <a routerLink="/settings" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <span class="nav-text">Settings</span>
            </a>
            @if (auth.isSuperUser()) {
              <a routerLink="/admin-account" routerLinkActive="active">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>
                <span class="nav-text">Admin account</span>
              </a>
            }
            <div class="sidebar-foot">
              @if (auth.admin(); as admin) {
                <div class="admin-identity">
                  <span class="admin-name">{{ admin.full_name }}</span>
                  <span class="admin-role">{{ admin.role === 'super_user' ? 'Super User' : 'Admin' }}</span>
                </div>
              }
              <button class="btn btn-primary btn-block" type="button" (click)="signOut()">Sign out</button>
            </div>
          </nav>
        </div>
      </header>
      <main class="page-wide">
        <router-outlet></router-outlet>
      </main>
    </div>
  `,
})
export class AdminLayoutComponent {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  private readonly router = inject(Router);

  // Sidebar badges from the real overview counts. A failed load simply
  // means no badge, and the admin console works exactly as before.
  protected readonly storeCount = signal<number | null>(null);
  protected readonly pendingCount = signal<number | null>(null);

  constructor() {
    const load = (): void => {
      this.api.getOverview().subscribe({
        next: (data) => {
          this.storeCount.set(data.counts.total_stores);
          this.pendingCount.set(data.counts.pending_payments);
        },
        error: () => undefined,
      });
    };
    load();
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => load());
  }

  protected signOut(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }
}
