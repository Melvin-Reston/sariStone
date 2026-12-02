import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { actionLabel, errorMessage, formatDate, formatDateTime, peso } from '../../../core/helpers';
import { AdminApiService } from '../../../core/admin-api.service';
import { ActivityEntry, OverviewCounts, Store } from '../../../core/models';

@Component({
  selector: 'app-overview',
  imports: [RouterLink],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Overview</strong></p>
      <h1>Dashboard</h1>
      <p>Stores, subscriptions, and payments.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else if (overview(); as data) {
      <div class="stat-grid">
        <div class="stat"><span class="stat-value">{{ data.counts.total_stores }}</span><span class="stat-label">Stores</span></div>
        <div class="stat"><span class="stat-value">{{ data.counts.active_subscriptions }}</span><span class="stat-label">Active subscriptions</span></div>
        <div class="stat stat-dark"><span class="stat-value">{{ pesoFn(data.counts.income_this_month) }}</span><span class="stat-label">Income this month</span></div>
        <div class="stat"><span class="stat-value">{{ data.counts.pending_payments }}</span><span class="stat-label">Payments awaiting confirmation</span></div>
      </div>

      <div class="stack">
        <section class="card">
          <div class="row-between">
            <h2>Recent activity</h2>
            <a class="btn btn-small" routerLink="/activity">All activity</a>
          </div>
          @if (data.recent_activity.length === 0) {
            <p class="muted">No activity yet.</p>
          } @else {
            <div class="list">
              @for (entry of data.recent_activity; track entry.id) {
                <div class="list-item">
                  <span class="title">{{ actionLabelFn(entry.action) }}</span>
                  <span>{{ entry.description }}</span>
                  <span class="muted">{{ entry.admin_name }} · {{ formatDateTimeFn(entry.created_at) }}</span>
                </div>
              }
            </div>
          }
        </section>

        <section class="card">
          <div class="row-between">
            <h2>Recent stores</h2>
            <a class="btn btn-small" routerLink="/stores">All stores</a>
          </div>
          @if (data.recent_stores.length === 0) {
            <p class="muted">No stores yet.</p>
          } @else {
            <div class="list">
              @for (store of data.recent_stores; track store.id) {
                <div class="list-item">
                  <span class="title">{{ store.store_name }} · {{ store.owner_name }}</span>
                  <span class="muted">
                    {{ store.is_restricted ? 'Restricted' : 'Active' }} · Joined {{ formatDateFn(store.created_at) }}
                  </span>
                </div>
              }
            </div>
          }
        </section>
      </div>
    }
  `,
})
export class OverviewComponent {
  private readonly api = inject(AdminApiService);
  protected readonly overview = signal<{ counts: OverviewCounts; recent_stores: Store[]; recent_activity: ActivityEntry[] } | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    this.api.getOverview().subscribe({
      next: (data) => {
        this.overview.set(data);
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
  protected readonly formatDateTimeFn = formatDateTime;
  protected readonly actionLabelFn = actionLabel;
}
