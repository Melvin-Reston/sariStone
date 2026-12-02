import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage, fieldErrors, planPrice } from '../../../core/helpers';
import { FieldErrors, Plan } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { StoreAuthService } from '../../../core/store-auth.service';
import { AuthShellComponent } from '../../../shared/auth-shell.component';

@Component({
  selector: 'app-create-account',
  imports: [FormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell title="Create your store account" subtitle="Step 1 of 2: your store details">
      @if (step() === 1) {
        <form (ngSubmit)="goToPlans()" novalidate>
          @if (error()) {
            <div class="error-box" role="alert">{{ error() }}</div>
          }
          <div class="field">
            <label for="store_name">Store name</label>
            <input id="store_name" type="text" name="store_name" [(ngModel)]="storeName" required [attr.aria-invalid]="errors()['store_name'] ? 'true' : null" />
            @if (errors()['store_name']) {
              <span class="field-error">{{ errors()['store_name'] }}</span>
            }
          </div>
          <div class="field">
            <label for="owner_name">Owner name</label>
            <input id="owner_name" type="text" name="owner_name" [(ngModel)]="ownerName" required />
          </div>
          <div class="field">
            <label for="email">Email</label>
            <input id="email" type="email" name="email" [(ngModel)]="email" autocomplete="username" required />
            @if (errors()['email']) {
              <span class="field-error">{{ errors()['email'] }}</span>
            }
          </div>
          <div class="field">
            <label for="mobile">Mobile number</label>
            <input id="mobile" type="tel" name="mobile" [(ngModel)]="mobile" autocomplete="tel" placeholder="09171234567" required />
            @if (errors()['mobile']) {
              <span class="field-error">{{ errors()['mobile'] }}</span>
            }
          </div>
          <div class="field">
            <label for="address">Address</label>
            <input id="address" type="text" name="address" [(ngModel)]="address" />
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input id="password" type="password" name="password" [(ngModel)]="password" autocomplete="new-password" required />
            <span class="hint">At least 8 characters, with a letter and a number.</span>
            @if (errors()['password']) {
              <span class="field-error">{{ errors()['password'] }}</span>
            }
          </div>
          <div class="field">
            <label for="confirm">Confirm password</label>
            <input id="confirm" type="password" name="confirm" [(ngModel)]="confirm" autocomplete="new-password" required />
            @if (mismatch()) {
              <span class="field-error">The passwords do not match.</span>
            }
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="mismatch()">Continue to choose a plan</button>
        </form>
      } @else {
        <h2>Step 2 of 2: choose a plan</h2>
        @if (error()) {
          <div class="error-box" role="alert">{{ error() }}</div>
        }
        @if (loadingPlans()) {
          <p>Loading plans…</p>
        } @else {
          <div class="stack">
            @for (plan of plans(); track plan.id) {
              <div class="card">
                <h3>{{ plan.name }}</h3>
                <p class="amount">{{ planPriceText(plan) }}</p>
                @if (plan.features.length > 0) {
                  <p class="muted">{{ plan.features.join(' · ') }}</p>
                }
                @if (plan.trial_days > 0) {
                  <p class="muted">Includes a trial inside your one 30-day free window.</p>
                }
                <button class="btn btn-block" [class.btn-primary]="selectedPlanId() === plan.id" type="button" (click)="selectedPlanId.set(plan.id)">
                  {{ selectedPlanId() === plan.id ? 'Selected' : 'Choose ' + plan.name }}
                </button>
              </div>
            }
            <button class="btn btn-primary btn-block" type="button" (click)="submit()" [disabled]="loading() || !selectedPlanId()">
              {{ loading() ? 'Creating account…' : 'Create account' }}
            </button>
            <button class="btn btn-block" type="button" (click)="step.set(1)">Back</button>
          </div>
        }
      }
      <div class="auth-links">
        <a routerLink="/store/login">Already have an account? Sign in</a>
      </div>
    </app-auth-shell>
  `,
})
export class CreateAccountComponent {
  private readonly auth = inject(StoreAuthService);
  private readonly api = inject(StoreApiService);
  private readonly router = inject(Router);

  protected storeName = '';
  protected ownerName = '';
  protected email = '';
  protected mobile = '';
  protected address = '';
  protected password = '';
  protected confirm = '';
  protected readonly step = signal(1);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly selectedPlanId = signal<number | null>(null);
  protected readonly loadingPlans = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<FieldErrors>({});

  protected mismatch(): boolean {
    return this.confirm.length > 0 && this.password !== this.confirm;
  }

  protected goToPlans(): void {
    this.error.set('');
    this.errors.set({});
    this.step.set(2);
    if (this.plans().length === 0) {
      this.loadingPlans.set(true);
      this.api.listActivePlans().subscribe({
        next: (response) => {
          this.loadingPlans.set(false);
          this.plans.set(response.items);
          if (response.items.length > 0) {
            this.selectedPlanId.set(response.items[0].id);
          }
        },
        error: (error) => {
          this.loadingPlans.set(false);
          this.error.set(errorMessage(error));
        },
      });
    }
  }

  protected submit(): void {
    const planId = this.selectedPlanId();
    if (!planId) return;
    this.error.set('');
    this.loading.set(true);
    this.auth
      .register({
        store_name: this.storeName,
        owner_name: this.ownerName,
        email: this.email,
        mobile: this.mobile,
        address: this.address,
        password: this.password,
      })
      .subscribe({
        next: () => {
          this.api.createSubscription(planId).subscribe({
            next: () => {
              this.loading.set(false);
              void this.router.navigate(['/store/dashboard']);
            },
            error: (error) => {
              this.loading.set(false);
              this.errors.set(fieldErrors(error));
              this.error.set(errorMessage(error));
            },
          });
        },
        error: (error) => {
          this.loading.set(false);
          this.errors.set(fieldErrors(error));
          this.error.set(errorMessage(error));
          this.step.set(1);
        },
      });
  }

  protected readonly planPriceText = planPrice;
}
