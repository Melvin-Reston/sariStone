import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { HelperApiService } from '../core/helper-api.service';
import { HelperAuthService } from '../core/helper-auth.service';

@Component({
  selector: 'app-helper-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="store-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <a class="brand" routerLink="/helper/dashboard"><img class="brand-mark-img" src="stone-mark.png" alt="" aria-hidden="true"><span>SariStone</span></a>
          @if (auth.store(); as store) {
            <div class="store-block">
              <span class="store-name">{{ store.store_name }}</span>
              @if (store.owner_name) {
                <span class="store-owner">{{ store.owner_name }}</span>
              }
            </div>
          }
          @if (auth.helper(); as helper) {
            <span class="helper-name">{{ helper.full_name }}</span>
          }
          <nav class="topnav" aria-label="Helper">
            <a routerLink="/helper/dashboard" routerLinkActive="active">Home</a>
            <a routerLink="/helper/sell" routerLinkActive="active">Sell</a>
            <a routerLink="/helper/products" routerLinkActive="active">Products</a>
          </nav>
          <div class="topbar-actions topbar-signout-end">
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
        </div>
      </header>
      <main class="page">
        <router-outlet></router-outlet>
      </main>
      <nav class="bottomnav" aria-label="Helper">
        <a routerLink="/helper/dashboard" routerLinkActive="active">Home</a>
        <a routerLink="/helper/sell" routerLinkActive="active">Sell</a>
        <a routerLink="/helper/products" routerLinkActive="active">Products</a>
      </nav>
    </div>
  `,
})
export class HelperLayoutComponent {
  protected readonly auth = inject(HelperAuthService);
  private readonly api = inject(HelperApiService);
  private readonly router = inject(Router);

  // The bell dot from the real dashboard numbers. A failed load simply
  // means no dot, and the helper app works exactly as before.
  protected readonly announcementCount = signal(0);

  protected signOut(): void {
    this.auth.signOut();
  }

  protected goToAnnouncements(): void {
    // The helper dashboard has no announcements section, so this is a
    // shortcut home; the scroll is a no-op when the element is absent.
    const scrollToAnnouncements = (): void => {
      document.getElementById('announcements')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (this.router.url === '/helper/dashboard') {
      scrollToAnnouncements();
      return;
    }
    void this.router.navigate(['/helper/dashboard']).then(() => scrollToAnnouncements());
  }

  constructor() {
    const load = (): void => {
      this.api.getDashboard().subscribe({
        next: (data) => this.announcementCount.set(data.announcements.length),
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
