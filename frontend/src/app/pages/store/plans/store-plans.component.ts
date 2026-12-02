import { Component, inject, signal } from '@angular/core';
import { errorMessage, formatDate, peso, planPrice, subscriptionStatusLabel, subscriptionStatusTone } from '../../../core/helpers';
import { Plan, Subscription } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';

@Component({
  selector: 'app-store-plans',
  template: `
    <div class="page-head">
      <h1>My plan</h1>
      <p>Your current plan and the plans you can choose.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else {
      <div class="stack">
        @if (subscription(); as sub) {
          <section class="card" aria-label="Current plan">
            <div class="row-between">
              <h2>{{ sub.plan_name }}</h2>
              <span class="pill {{ subscriptionStatusToneFn(sub.status) }}">{{ subscriptionStatusLabelFn(sub.status) }}</span>
            </div>
            <p class="amount">{{ pesoFn(sub.price) }} · {{ sub.billing_cycle === 'monthly' ? 'per month' : sub.billing_cycle === 'yearly' ? 'per year' : 'one time' }}</p>
            @if (sub.status === 'trial') {
              <p>Free period ends {{ formatDateFn(sub.window_ends_at ?? sub.trial_ends_at) }}.</p>
            } @else if (isFreePlan(sub) && sub.window_ends_at) {
              <p>Free period ends {{ formatDateFn(sub.window_ends_at) }}.</p>
            }
            @if (sub.status === 'past_due') {
              <div class="banner amber">
                <p><strong>Payment is past due.</strong> Pay the unpaid invoice to keep your plan.</p>
              </div>
            }
            @if (sub.status === 'expired') {
              <div class="banner red">
                <p><strong>Your plan has expired.</strong> Choose a plan below to continue.</p>
              </div>
            }
            <p class="muted">Current period ends {{ formatDateFn(sub.current_period_end) }}.</p>
          </section>
        } @else {
          <div class="banner">
            <p><strong>No plan yet.</strong> Choose a plan below.</p>
          </div>
        }

        <h2>Plans</h2>
        @for (plan of plans(); track plan.id) {
          <div class="card">
            <div class="row-between">
              <h3>{{ plan.name }}</h3>
              @if (plan.is_popular) {
                <span class="pill dark">Popular</span>
              }
            </div>
            <p class="amount">{{ planPriceFn(plan) }}</p>
            @if (plan.features.length > 0) {
              <p class="muted">{{ plan.features.join(' · ') }}</p>
            }
            @if (plan.trial_days > 0) {
              <p class="muted">Includes a trial inside your one 30-day free window.</p>
            }
            @if (subscription()?.plan_id === plan.id && subscription() && ['trial', 'active', 'past_due'].includes(subscription()!.status)) {
              <p><strong>Current plan</strong></p>
            } @else {
              <button class="btn btn-primary btn-block" type="button" (click)="choose(plan)" [disabled]="choosing()">
                {{ subscription() ? 'Change to ' + plan.name : 'Choose ' + plan.name }}
              </button>
            }
          </div>
        }
        <p class="muted">Store Free can only be chosen once, as the first plan. Changing plans never restarts your free window.</p>
      </div>
    }
  `,
})
export class StorePlansComponent {
  private readonly api = inject(StoreApiService);

  protected readonly plans = signal<Plan[]>([]);
  protected readonly subscription = signal<Subscription | null>(null);
  protected readonly loading = signal(true);
  protected readonly choosing = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  constructor() {
    this.refresh();
  }

  protected choose(plan: Plan): void {
    this.error.set('');
    this.notice.set('');
    this.choosing.set(true);
    const current = this.subscription();
    const request = current ? this.api.changePlan(plan.id) : this.api.createSubscription(plan.id);
    request.subscribe({
      next: (response) => {
        this.choosing.set(false);
        this.subscription.set(response.subscription);
        this.notice.set(`You are now on ${plan.name}.`);
        this.refresh();
      },
      error: (error) => {
        this.choosing.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  private refresh(): void {
    this.api.listActivePlans().subscribe({
      next: (response) => this.plans.set(response.items),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.api.getSubscription().subscribe({
      next: (response) => {
        this.subscription.set(response.subscription);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly planPriceFn = planPrice;
  protected readonly subscriptionStatusLabelFn = subscriptionStatusLabel;
  protected readonly subscriptionStatusToneFn = subscriptionStatusTone;

  protected isFreePlan(sub: { price: string | number }): boolean {
    return Number(sub.price) === 0;
  }
}
