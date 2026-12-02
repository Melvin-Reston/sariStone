import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
            <button class="link-btn" type="button" (click)="signOut()">Sign out</button>
          </nav>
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

  protected signOut(): void {
    this.auth.signOut();
  }
}
