// Helper home: the same store summary the owner sees, read-only, with
// no plan, payment or settings links. Helpers only sell and look up products.
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage, fieldErrors, formatDateTime, paymentMethodLabel, peso, saleStatusLabel, saleStatusTone } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { HelperApiService } from '../../../core/helper-api.service';
import { HelperAuthService } from '../../../core/helper-auth.service';
import { StoreDashboard } from '../../../core/store-api.service';

@Component({
  selector: 'app-helper-dashboard',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page-head">
      <h1>Home</h1>
      @if (auth.store(); as store) {
        <p>{{ store.store_name }}</p>
      }
      @if (auth.helper(); as helper) {
        <p class="muted">Signed in as {{ helper.full_name }} ({{ helper.username }})</p>
      }
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (saved()) {
      <div class="success-box" role="status">Password changed.</div>
    }
    @if (auth.helper()?.must_change_password) {
      <div class="banner" role="status"><p><strong>Your password is temporary.</strong> Change it below.</p></div>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else if (dashboard(); as data) {
      <div class="stack">
        <section class="card" aria-label="Today">
          <h2>Today</h2>
          <div class="grid-3">
            <div class="stat">
              <div class="label">Sales today</div>
              <div class="value amount">{{ pesoFn(data.today_sales_total) }}</div>
              <div class="sub">{{ data.today_sales_count }} sale{{ data.today_sales_count === 1 ? '' : 's' }}</div>
            </div>
            <div class="stat">
              <div class="label">Profit today</div>
              <div class="value amount">{{ pesoFn(data.today_profit) }}</div>
              <div class="sub">Sales minus cost</div>
            </div>
            <div class="stat">
              <div class="label">Utang owed</div>
              <div class="value amount">{{ pesoFn(data.total_owed) }}</div>
              <div class="sub">{{ data.customers_owing }} customer{{ data.customers_owing === 1 ? '' : 's' }} owing</div>
            </div>
          </div>
        </section>

        <section class="card" aria-label="Stock alerts">
          <h2>Stock alerts</h2>
          <div class="grid-3">
            <div class="stat">
              <div class="label">Low stock</div>
              <div class="value">{{ data.low_stock_count }}</div>
            </div>
            <div class="stat">
              <div class="label">Out of stock</div>
              <div class="value">{{ data.out_of_stock_count }}</div>
            </div>
            <div class="stat">
              <div class="label">Near expiry</div>
              <div class="value">{{ data.near_expiry_count }}</div>
            </div>
          </div>
        </section>

        <section class="card" aria-label="Recent sales">
          <h2>Recent sales</h2>
          @if (data.recent_sales.length === 0) {
            <p class="muted">No sales yet.</p>
          } @else {
            <div class="list">
              @for (sale of data.recent_sales; track sale.id) {
                <div class="list-item">
                  <span class="title">{{ pesoFn(sale.total) }} · {{ paymentMethodLabelFn(sale.payment_method) }}</span>
                  <span class="muted">{{ formatDateTimeFn(sale.sold_at) }}</span>
                  <span><span class="pill {{ saleStatusToneFn(sale.status) }}">{{ saleStatusLabelFn(sale.status) }}</span></span>
                </div>
              }
            </div>
          }
          <div class="row">
            <a class="btn btn-primary" routerLink="/helper/sell">Sell</a>
            <a class="btn" routerLink="/helper/products">Products</a>
          </div>
        </section>

        <section class="card" aria-label="Change password">
          <h2>Change password</h2>
          <form (ngSubmit)="savePassword()" novalidate>
            <div class="field">
              <label for="current_password">Current password</label>
              <input id="current_password" type="password" name="current_password" [(ngModel)]="currentPassword" autocomplete="current-password" required />
              @if (errors()['current_password']) {
                <span class="field-error">{{ errors()['current_password'] }}</span>
              }
            </div>
            <div class="field">
              <label for="new_password">New password</label>
              <input id="new_password" type="password" name="new_password" [(ngModel)]="newPassword" autocomplete="new-password" required />
              <span class="hint">At least 8 characters, with a letter and a number.</span>
              @if (errors()['new_password']) {
                <span class="field-error">{{ errors()['new_password'] }}</span>
              }
            </div>
            <div class="field">
              <label for="confirm">Confirm new password</label>
              <input id="confirm" type="password" name="confirm" [(ngModel)]="confirmPassword" autocomplete="new-password" required />
              @if (mismatch()) {
                <span class="field-error">The passwords do not match.</span>
              }
            </div>
            <button class="btn btn-primary btn-block" type="submit" [disabled]="savingPassword() || mismatch()">Change password</button>
          </form>
        </section>
      </div>
    }
  `,
})
export class HelperDashboardComponent {
  private readonly api = inject(HelperApiService);
  protected readonly auth = inject(HelperAuthService);

  protected readonly dashboard = signal<StoreDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly savingPassword = signal(false);
  protected readonly error = signal('');
  protected readonly saved = signal(false);
  protected readonly errors = signal<FieldErrors>({});
  protected currentPassword = '';
  protected newPassword = '';
  protected confirmPassword = '';

  constructor() {
    this.api.getDashboard().subscribe({
      next: (response) => {
        this.dashboard.set(response);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected mismatch(): boolean {
    return this.confirmPassword.length > 0 && this.newPassword !== this.confirmPassword;
  }

  protected savePassword(): void {
    this.error.set('');
    this.saved.set(false);
    this.errors.set({});
    this.savingPassword.set(true);
    this.auth.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.saved.set(true);
        this.currentPassword = '';
        this.newPassword = '';
        this.confirmPassword = '';
      },
      error: (error) => {
        this.savingPassword.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateTimeFn = formatDateTime;
  protected readonly paymentMethodLabelFn = paymentMethodLabel;
  protected readonly saleStatusLabelFn = saleStatusLabel;
  protected readonly saleStatusToneFn = saleStatusTone;
}
