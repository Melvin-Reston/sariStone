import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, formatDate, peso, subscriptionStatusLabel, subscriptionStatusTone } from '../../../core/helpers';
import { Plan, Store, Subscription } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-subscriptions',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Subscriptions</strong></p>
      <h1>Subscriptions</h1>
      <p>Add, extend, cancel, and change plans for stores.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <form class="search-row" (ngSubmit)="refresh()">
      <input type="search" name="search" [(ngModel)]="search" placeholder="Search store or plan" aria-label="Search subscriptions" />
      <app-dropdown name="status" variant="compact" ariaLabel="Subscription status" [options]="statusOptions" [(ngModel)]="statusFilter"></app-dropdown>
      <button class="btn" type="submit">Search</button>
    </form>

    @if (loading()) {
      <p>Loading…</p>
    } @else if (subscriptions().length === 0) {
      <div class="empty">
        <p><strong>No subscriptions found.</strong></p>
      </div>
    } @else {
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Store</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Period ends</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (sub of subscriptions(); track sub.id) {
              <tr>
                <td><strong>{{ sub.store_name }}</strong></td>
                <td>{{ sub.plan_name }} · {{ pesoFn(sub.price) }}</td>
                <td><span class="pill {{ subscriptionStatusToneFn(sub.status) }}">{{ subscriptionStatusLabelFn(sub.status) }}</span></td>
                <td class="nowrap">{{ formatDateFn(sub.current_period_end) }}</td>
                <td><app-row-menu [label]="'Actions for ' + sub.store_name + ' subscription'" [items]="subscriptionMenu(sub)"></app-row-menu></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (selected(); as sub) {
      <section class="card detail-panel" aria-label="Manage subscription">
        <div class="row-between">
          <h2>{{ sub.store_name }} — {{ sub.plan_name }}</h2>
          <button class="btn btn-small" type="button" (click)="selected.set(null)">Close</button>
        </div>
        <div class="receipt-row"><span>Status</span><span class="pill {{ subscriptionStatusToneFn(sub.status) }}">{{ subscriptionStatusLabelFn(sub.status) }}</span></div>
        <div class="receipt-row"><span>Current period</span><span>{{ formatDateFn(sub.current_period_start) }} – {{ formatDateFn(sub.current_period_end) }}</span></div>
        @if (sub.trial_ends_at) {
          <div class="receipt-row"><span>Free period ends</span><span>{{ formatDateFn(sub.trial_ends_at) }}</span></div>
        }

        <div class="stack">
          <div class="field">
            <label for="change_plan">Change plan</label>
            <app-dropdown name="change_plan" inputId="change_plan" ariaLabel="Change plan" [options]="planOptions()" [(ngModel)]="changePlanId"></app-dropdown>
          </div>
          <div class="check-row">
            <input id="change_with_trial" type="checkbox" name="change_with_trial" [(ngModel)]="changeWithTrial" />
            <label for="change_with_trial">Start with a trial (only inside the store's free window)</label>
          </div>
          <button class="btn btn-block" type="button" (click)="changePlan(sub)" [disabled]="!changePlanId">Change plan</button>

          <div class="field">
            <label for="extend_months">Extend by (months)</label>
            <input id="extend_months" type="number" name="extend_months" min="1" max="24" [(ngModel)]="extendMonths" />
            <span class="hint">Extending adds months without payment.</span>
          </div>
          <button class="btn btn-block" type="button" (click)="extend(sub)" [disabled]="!extendMonths">Extend subscription</button>

          @if (sub.status !== 'cancelled') {
            <div class="field">
              <label for="cancel_reason">Cancel reason (optional)</label>
              <input id="cancel_reason" type="text" name="cancel_reason" [(ngModel)]="cancelReason" />
            </div>
            <button class="btn btn-block" type="button" (click)="cancel(sub)">Cancel subscription</button>
          }
        </div>
      </section>
    }

    <section class="card">
      <h2>Add a subscription</h2>
      <div class="field">
        <label for="store_id">Store</label>
        <app-dropdown name="store_id" inputId="store_id" ariaLabel="Store" [options]="storeOptions()" [(ngModel)]="newStoreId"></app-dropdown>
      </div>
      <div class="field">
        <label for="plan_id">Plan</label>
        <app-dropdown name="plan_id" inputId="plan_id" ariaLabel="Plan" [options]="planOptions()" [(ngModel)]="newPlanId"></app-dropdown>
      </div>
      <div class="check-row">
        <input id="new_with_trial" type="checkbox" name="new_with_trial" [(ngModel)]="newWithTrial" />
        <label for="new_with_trial">Start with a trial (only inside the store's free window)</label>
      </div>
      <button class="btn btn-primary btn-block" type="button" (click)="add()" [disabled]="!newStoreId || !newPlanId">Add subscription</button>
    </section>
  `,
})
export class SubscriptionsComponent {
  private readonly api = inject(AdminApiService);

  protected search = '';
  protected readonly statusOptions: DropdownOption[] = [
    { value: '', label: 'All statuses' },
    { value: 'trial', label: 'Trial' },
    { value: 'active', label: 'Active' },
    { value: 'past_due', label: 'Past due' },
    { value: 'expired', label: 'Expired' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  protected statusFilter = '';
  protected readonly subscriptions = signal<Subscription[]>([]);
  protected readonly stores = signal<Store[]>([]);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly selected = signal<Subscription | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected changePlanId: number | null = null;
  protected changeWithTrial = false;
  protected extendMonths: number | null = null;
  protected cancelReason = '';
  protected newStoreId: number | null = null;
  protected newPlanId: number | null = null;
  protected newWithTrial = false;

  constructor() {
    this.refresh();
    this.api.listStores({}).subscribe({
      next: (response) => this.stores.set(response.items),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.api.listPlans().subscribe({
      next: (response) => this.plans.set(response.items),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected refresh(): void {
    this.api.listSubscriptions({ search: this.search, status: this.statusFilter }).subscribe({
      next: (response) => {
        this.subscriptions.set(response.items);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected subscriptionMenu(sub: Subscription): RowMenuItem[] {
    return [{ label: 'Manage', onSelect: () => this.select(sub) }];
  }

  protected select(sub: Subscription): void {
    this.error.set('');
    this.notice.set('');
    this.changePlanId = sub.plan_id;
    this.changeWithTrial = false;
    this.extendMonths = null;
    this.cancelReason = '';
    this.api.getSubscription(sub.id).subscribe({
      next: (response) => this.selected.set(response.subscription),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected changePlan(sub: Subscription): void {
    if (!this.changePlanId) return;
    this.api.changePlan(sub.id, { plan_id: this.changePlanId, with_trial: this.changeWithTrial }).subscribe({
      next: (response) => {
        this.notice.set('Plan changed.');
        this.selected.set(response.subscription);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected extend(sub: Subscription): void {
    if (!this.extendMonths) return;
    this.api.extendSubscription(sub.id, this.extendMonths).subscribe({
      next: (response) => {
        this.notice.set('Subscription extended.');
        this.selected.set(response.subscription);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected cancel(sub: Subscription): void {
    this.api.cancelSubscription(sub.id, this.cancelReason).subscribe({
      next: (response) => {
        this.notice.set('Subscription cancelled.');
        this.selected.set(response.subscription);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected add(): void {
    if (!this.newStoreId || !this.newPlanId) return;
    this.api.createSubscription({ store_id: this.newStoreId, plan_id: this.newPlanId, with_trial: this.newWithTrial }).subscribe({
      next: () => {
        this.notice.set('Subscription added.');
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected planOptions(): DropdownOption[] {
    return this.plans().map((plan) => ({ value: plan.id, label: plan.name, meta: this.pesoFn(plan.price) }));
  }

  protected storeOptions(): DropdownOption[] {
    return this.stores().map((store) => ({ value: store.id, label: store.store_name, meta: store.owner_name }));
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly subscriptionStatusLabelFn = subscriptionStatusLabel;
  protected readonly subscriptionStatusToneFn = subscriptionStatusTone;
}
