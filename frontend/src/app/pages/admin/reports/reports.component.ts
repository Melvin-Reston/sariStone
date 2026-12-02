import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { downloadBlob, errorMessage, formatDate, peso, subscriptionStatusLabel } from '../../../core/helpers';
import { AdminApiService } from '../../../core/admin-api.service';
import { SubscriptionStatus } from '../../../core/models';

interface IncomeRow {
  id: number;
  paid_on: string;
  invoice_number: string;
  plan_name: string;
  reference_number: string;
  source: string;
  amount: string;
  store_name: string;
  owner_name: string;
  username: string;
}

interface SubscriptionRow {
  id: number;
  plan_name: string;
  price: string;
  billing_cycle: string;
  status: SubscriptionStatus;
  started_at: string;
  current_period_end: string;
  ended_at: string | null;
  store_name: string;
  owner_name: string;
  username: string;
}

interface StoreRow {
  id: number;
  store_name: string;
  owner_name: string;
  email: string;
  mobile: string;
  address: string;
  is_restricted: boolean;
  created_at: string;
  current_subscription_count: number;
  paid_plan_count: number;
}

@Component({
  selector: 'app-reports',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Reports</strong></p>
      <h1>Reports</h1>
      <p>Income, subscriptions, and stores for a date range.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }

    <form class="filters" (ngSubmit)="refresh()">
      <div class="field">
        <label for="from">From</label>
        <input id="from" type="date" name="from" [(ngModel)]="from" />
      </div>
      <div class="field">
        <label for="to">To</label>
        <input id="to" type="date" name="to" [(ngModel)]="to" />
      </div>
      <button class="btn btn-primary" type="submit" [disabled]="loading()">Show report</button>
    </form>

    @if (loading()) {
      <p>Loading…</p>
    } @else {
      <div class="stat-grid">
        <div class="stat"><span class="stat-value">{{ pesoFn(incomeSummary().total) }}</span><span class="stat-label">Income ({{ incomeSummary().payment_count }} payments)</span></div>
        <div class="stat"><span class="stat-value">{{ subscriptionsSummary().total }}</span><span class="stat-label">Subscriptions started</span></div>
        <div class="stat"><span class="stat-value">{{ storesSummary().added_in_range }}</span><span class="stat-label">Stores joined</span></div>
      </div>

      <div class="stack">
        <section class="card">
          <div class="row-between">
            <h2>Income by plan</h2>
            <button class="btn btn-small" type="button" (click)="download('income')">Download CSV</button>
          </div>
          @if (incomeByPlan().length === 0) {
            <p class="muted">No income in this range.</p>
          } @else {
            <div class="list">
              @for (row of incomeByPlan(); track row.plan_name) {
                <div class="list-item">
                  <span class="title">{{ row.plan_name }}</span>
                  <span>{{ row.payment_count }} payments · {{ pesoFn(row.total) }}</span>
                </div>
              }
            </div>
          }
        </section>

        <section class="card">
          <div class="row-between">
            <h2>Subscriptions started in this range</h2>
            <button class="btn btn-small" type="button" (click)="download('subscriptions')">Download CSV</button>
          </div>
          <p class="muted">
            {{ subscriptionsSummary().trial }} trial · {{ subscriptionsSummary().active }} active ·
            {{ subscriptionsSummary().past_due }} past due · {{ subscriptionsSummary().expired }} expired ·
            {{ subscriptionsSummary().cancelled }} cancelled
          </p>
          @if (subscriptionItems().length === 0) {
            <p class="muted">No subscriptions started in this range.</p>
          } @else {
            <div class="list">
              @for (row of subscriptionItems().slice(0, 10); track row.id) {
                <div class="list-item">
                  <span class="title">{{ row.store_name }} · {{ row.plan_name }}</span>
                  <span>{{ subscriptionStatusLabelFn(row.status) }} · Started {{ formatDateFn(row.started_at) }}</span>
                </div>
              }
            </div>
          }
        </section>

        <section class="card">
          <div class="row-between">
            <h2>Stores</h2>
            <button class="btn btn-small" type="button" (click)="download('stores')">Download CSV</button>
          </div>
          <p class="muted">
            {{ storesSummary().store_count }} stores in total · {{ storesSummary().restricted_count }} restricted ·
            {{ storesSummary().paid_plan_count }} on a paid plan
          </p>
          @if (storeItems().length === 0) {
            <p class="muted">No stores yet.</p>
          } @else {
            <div class="list">
              @for (row of storeItems().slice(0, 10); track row.id) {
                <div class="list-item">
                  <span class="title">{{ row.store_name }} · {{ row.owner_name }}</span>
                  <span class="muted">Joined {{ formatDateFn(row.created_at) }}{{ row.is_restricted ? ' · Restricted' : '' }}</span>
                </div>
              }
            </div>
          }
        </section>
      </div>
    }
  `,
})
export class ReportsComponent {
  private readonly api = inject(AdminApiService);

  protected from = '';
  protected to = '';
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected readonly incomeSummary = signal<{ total: string; payment_count: number }>({ total: '0', payment_count: 0 });
  protected readonly incomeByPlan = signal<{ plan_name: string; payment_count: number; total: string }[]>([]);
  protected readonly subscriptionsSummary = signal({ total: 0, trial: 0, active: 0, past_due: 0, expired: 0, cancelled: 0 });
  protected readonly subscriptionItems = signal<SubscriptionRow[]>([]);
  protected readonly storesSummary = signal({ store_count: 0, added_in_range: 0, restricted_count: 0, paid_plan_count: 0 });
  protected readonly storeItems = signal<StoreRow[]>([]);

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.error.set('');
    this.loading.set(true);
    const query: Record<string, string | number> = { from: this.from, to: this.to };
    let pending = 3;
    const done = () => {
      pending -= 1;
      if (pending === 0) this.loading.set(false);
    };
    this.api.getReport('income', query).subscribe({
      next: (data) => {
        this.incomeSummary.set(data['summary'] as { total: string; payment_count: number });
        this.incomeByPlan.set(data['by_plan'] as { plan_name: string; payment_count: number; total: string }[]);
        done();
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        done();
      },
    });
    this.api.getReport('subscriptions', query).subscribe({
      next: (data) => {
        this.subscriptionsSummary.set(
          data['summary'] as { total: number; trial: number; active: number; past_due: number; expired: number; cancelled: number },
        );
        this.subscriptionItems.set(data['items'] as SubscriptionRow[]);
        done();
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        done();
      },
    });
    this.api.getReport('stores', query).subscribe({
      next: (data) => {
        this.storesSummary.set(
          data['summary'] as { store_count: number; added_in_range: number; restricted_count: number; paid_plan_count: number },
        );
        this.storeItems.set(data['items'] as StoreRow[]);
        done();
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        done();
      },
    });
  }

  protected download(kind: 'income' | 'subscriptions' | 'stores'): void {
    const query: Record<string, string | number> = { from: this.from, to: this.to };
    this.api.downloadReport(kind, query).subscribe({
      next: (blob) => downloadBlob(blob, `${kind}_${this.from || 'all'}_to_${this.to || 'all'}.csv`),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly subscriptionStatusLabelFn = subscriptionStatusLabel;
}
