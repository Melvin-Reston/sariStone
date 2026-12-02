import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { StoreApiService } from '../core/store-api.service';
import { StoreAuthService } from '../core/store-auth.service';

@Component({
  selector: 'app-store-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="store-shell owner-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand-row">
            <a class="brand" routerLink="/store/dashboard">
              <span class="brand-mark-box"><img class="brand-mark-img" src="stone-mark.png" alt="" aria-hidden="true"></span>
              <span class="brand-text">
                <span class="brand-name">SariStone</span>
                <span class="brand-sub">Store Manager</span>
              </span>
            </a>
            <button class="dash-bell topbar-bell" type="button" (click)="goToAnnouncements()" aria-label="View announcements" title="Announcements">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9Z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>
              @if (announcementCount() > 0) {
                <span class="dash-bell-dot" aria-hidden="true"></span>
              }
            </button>
            <button class="dash-bell topbar-signout" type="button" (click)="signOut()" aria-label="Sign out" title="Sign out">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>
            </button>
          </div>
          <nav class="topnav" aria-label="Store">
            <p class="nav-label" aria-hidden="true">Tindahan</p>
            <a routerLink="/store/dashboard" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>
              <span class="nav-text">Dashboard</span>
            </a>
            <a routerLink="/store/sell" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2.2l2.3 11.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20.5 8H6"/></svg>
              <span class="nav-text">Sell</span>
              <span class="nav-badge">POS</span>
            </a>
            <a routerLink="/store/products" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5Z"/><path d="M4 8l8 4.5L20 8"/><path d="M12 12.5V20"/></svg>
              <span class="nav-text">Products</span>
              @if (productCount() !== null) {
                <span class="nav-badge">{{ productCount() }}</span>
              }
            </a>
            <p class="nav-label" aria-hidden="true">Mga Suki</p>
            <a routerLink="/store/utang" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M9 3.5v3h6v-3"/><path d="M9 11h6M9 15h4"/></svg>
              <span class="nav-text">Utang</span>
              @if ((customersOwing() ?? 0) > 0) {
                <span class="nav-badge">{{ customersOwing() }}</span>
              }
            </a>
            <a routerLink="/store/reports" routerLinkActive="active">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V4"/><path d="M4 20h16"/><path d="M8.5 16v-5M12.5 16V8M16.5 16v-3"/></svg>
              <span class="nav-text">Reports</span>
            </a>
            <div class="sidebar-foot">
              <a class="settings-link" routerLink="/store/profile" routerLinkActive="active">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                <span class="nav-text">Settings</span>
              </a>
            </div>
          </nav>
        </div>
      </header>
      <main class="page">
        <router-outlet></router-outlet>
      </main>
      <nav class="bottomnav" aria-label="Store">
        <a routerLink="/store/dashboard" routerLinkActive="active">Home</a>
        <a routerLink="/store/sell" routerLinkActive="active">Sell</a>
        <a routerLink="/store/products" routerLinkActive="active">Products</a>
        <a routerLink="/store/utang" routerLinkActive="active">Utang</a>
        <a routerLink="/store/profile" routerLinkActive="active">My store</a>
      </nav>
    </div>
  `,
})
export class StoreLayoutComponent {
  private readonly api = inject(StoreApiService);
  private readonly auth = inject(StoreAuthService);
  private readonly router = inject(Router);

  // Sidebar badges from the real dashboard numbers. A failed load
  // simply means no badge, and the store app works exactly as before.
  protected readonly productCount = signal<number | null>(null);
  protected readonly customersOwing = signal<number | null>(null);
  protected readonly announcementCount = signal(0);

  protected signOut(): void {
    this.auth.signOut();
  }

  protected goToAnnouncements(): void {
    // The announcements section renders only after the Dashboard loads
    // its data, so after navigating, poll briefly until the element
    // exists instead of scrolling before it is in the page.
    const scrollToAnnouncements = (): void => {
      let attempts = 0;
      const tryScroll = (): void => {
        const target = document.getElementById('announcements');
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        attempts += 1;
        if (attempts < 30) {
          setTimeout(tryScroll, 100);
        }
      };
      tryScroll();
    };
    if (this.router.url === '/store/dashboard') {
      scrollToAnnouncements();
      return;
    }
    void this.router.navigate(['/store/dashboard']).then(() => scrollToAnnouncements());
  }

  constructor() {
    const load = (): void => {
      this.api.getDashboard().subscribe({
        next: (data) => {
          this.productCount.set(data.product_count);
          this.customersOwing.set(data.customers_owing);
          this.announcementCount.set(data.announcements.length);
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
}
