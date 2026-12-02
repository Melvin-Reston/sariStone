import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, fieldErrors, peso } from '../../../core/helpers';
import { FieldErrors, Plan } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-plans',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Plans</strong></p>
      <h1>Plans &amp; Packages</h1>
      <p>Create and edit the plans stores can choose.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="stack">
      <section class="card">
        <h2>{{ editing() ? 'Edit plan' : 'New plan' }}</h2>
        <form (ngSubmit)="save()" novalidate>
          <div class="field">
            <label for="name">Plan name</label>
            <input id="name" type="text" name="name" [(ngModel)]="name" required />
            @if (errors()['name']) {
              <span class="field-error">{{ errors()['name'] }}</span>
            }
          </div>
          <div class="field">
            <label for="price">Price (₱)</label>
            <input id="price" type="number" name="price" min="0" step="1" [(ngModel)]="price" required />
            @if (errors()['price']) {
              <span class="field-error">{{ errors()['price'] }}</span>
            }
          </div>
          <div class="field">
            <label for="billing_cycle">Billing cycle</label>
            <app-dropdown name="billing_cycle" inputId="billing_cycle" ariaLabel="Billing cycle" [options]="billingCycleOptions" [(ngModel)]="billingCycle"></app-dropdown>
            <span class="hint">A free (₱0) plan must use One time — it ends after its duration.</span>
            @if (errors()['billing_cycle']) {
              <span class="field-error">{{ errors()['billing_cycle'] }}</span>
            }
          </div>
          <div class="field">
            <label for="duration_months">Duration (months)</label>
            <input id="duration_months" type="number" name="duration_months" min="1" [(ngModel)]="durationMonths" required />
            <span class="hint">How long one payment covers. Free plans use 1 month.</span>
          </div>
          <div class="field">
            <label for="trial_days">Trial days</label>
            <input id="trial_days" type="number" name="trial_days" min="0" [(ngModel)]="trialDays" required />
            <span class="hint">0 means no trial. A trial only runs inside the store's one 30-day free window.</span>
          </div>
          <div class="field">
            <label for="features">Features (one per line)</label>
            <textarea id="features" name="features" rows="4" [(ngModel)]="featuresText"></textarea>
          </div>
          <div class="check-row">
            <input id="is_popular" type="checkbox" name="is_popular" [(ngModel)]="isPopular" />
            <label for="is_popular">Mark as popular</label>
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="saving()">{{ saving() ? 'Saving…' : editing() ? 'Save plan' : 'Create plan' }}</button>
          @if (editing()) {
            <button class="btn btn-block" type="button" (click)="clearForm()">Cancel edit</button>
          }
        </form>
      </section>

      @if (loading()) {
        <p>Loading…</p>
      } @else {
        @for (plan of plans(); track plan.id) {
          <div class="card">
            <div class="row-between">
              <h3>{{ plan.name }}</h3>
              <span class="row">
                <span class="pill {{ plan.is_active ? 'dark' : 'amber' }}">{{ plan.is_active ? 'Active' : 'Inactive' }}</span>
                <app-row-menu [label]="'Actions for ' + plan.name" [items]="planMenu(plan)"></app-row-menu>
              </span>
            </div>
            <p class="amount">{{ pesoFn(plan.price) }} · {{ plan.billing_cycle }}</p>
            <p class="muted">{{ plan.duration_months }} month(s) · {{ plan.trial_days }} trial day(s) · {{ plan.features.join(' · ') || 'No features listed' }}</p>
          </div>
        }
      }
    </div>
  `,
})
export class PlansComponent {
  private readonly api = inject(AdminApiService);

  protected readonly plans = signal<Plan[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly errors = signal<FieldErrors>({});
  protected readonly editing = signal<Plan | null>(null);

  protected name = '';
  protected price: number | null = null;
  protected readonly billingCycleOptions: DropdownOption[] = [
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' },
    { value: 'one_time', label: 'One time' },
  ];

  protected billingCycle = 'monthly';
  protected durationMonths: number | null = 1;
  protected trialDays: number | null = 0;
  protected featuresText = '';
  protected isPopular = false;

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.api.listPlans().subscribe({
      next: (response) => {
        this.plans.set(response.items);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected planMenu(plan: Plan): RowMenuItem[] {
    return [
      { label: 'Edit', onSelect: () => this.edit(plan) },
      { label: 'Deactivate', hidden: !plan.is_active, onSelect: () => this.setActive(plan, false) },
      { label: 'Activate', hidden: plan.is_active, onSelect: () => this.setActive(plan, true) },
      { label: 'Delete plan', danger: true, onSelect: () => this.remove(plan) },
    ];
  }

  protected edit(plan: Plan): void {
    this.editing.set(plan);
    this.name = plan.name;
    this.price = Number(plan.price);
    this.billingCycle = plan.billing_cycle;
    this.durationMonths = plan.duration_months;
    this.trialDays = plan.trial_days;
    this.featuresText = plan.features.join('\n');
    this.isPopular = plan.is_popular;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected clearForm(): void {
    this.editing.set(null);
    this.name = '';
    this.price = null;
    this.billingCycle = 'monthly';
    this.durationMonths = 1;
    this.trialDays = 0;
    this.featuresText = '';
    this.isPopular = false;
  }

  protected save(): void {
    this.error.set('');
    this.notice.set('');
    this.errors.set({});
    this.saving.set(true);
    const payload: Record<string, unknown> = {
      name: this.name,
      price: this.price ?? 0,
      billing_cycle: this.billingCycle,
      duration_months: this.durationMonths ?? 1,
      trial_days: this.trialDays ?? 0,
      features: this.featuresText.split('\n').map((line) => line.trim()).filter(Boolean),
      is_popular: this.isPopular,
    };
    const current = this.editing();
    const request = current ? this.api.updatePlan(current.id, payload) : this.api.createPlan(payload);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.notice.set(current ? 'Plan saved.' : 'Plan created.');
        this.clearForm();
        this.refresh();
      },
      error: (error) => {
        this.saving.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected setActive(plan: Plan, active: boolean): void {
    this.api.setPlanActive(plan.id, active).subscribe({
      next: () => {
        this.notice.set(active ? 'Plan activated.' : 'Plan deactivated.');
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected remove(plan: Plan): void {
    if (!window.confirm(`Delete the plan "${plan.name}"? Plans with subscriptions cannot be deleted.`)) return;
    this.api.deletePlan(plan.id).subscribe({
      next: (response) => {
        this.notice.set(response.message);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly pesoFn = peso;
}
