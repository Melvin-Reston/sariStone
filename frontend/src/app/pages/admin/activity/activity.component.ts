import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { actionLabel, errorMessage, formatDateTime } from '../../../core/helpers';
import { ActivityEntry } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';

@Component({
  selector: 'app-activity',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Activity</strong></p>
      <h1>Activity log</h1>
      <p>Admin and store actions, newest first.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }

    <form class="search-row" (ngSubmit)="refresh()">
      <input type="search" name="search" [(ngModel)]="search" placeholder="Search activity" aria-label="Search activity" />
      <button class="btn" type="submit">Search</button>
    </form>

    @if (loading()) {
      <p>Loading…</p>
    } @else if (entries().length === 0) {
      <div class="empty">
        <p><strong>No activity found.</strong></p>
      </div>
    } @else {
      <div class="list">
        @for (entry of entries(); track entry.id) {
          <div class="list-item">
            <span class="title">{{ actionLabelFn(entry.action) }}</span>
            <span>{{ entry.description }}</span>
            <span class="muted">{{ entry.admin_name }} · {{ formatDateTimeFn(entry.created_at) }}</span>
          </div>
        }
      </div>
    }
  `,
})
export class ActivityComponent {
  private readonly api = inject(AdminApiService);
  protected search = '';
  protected readonly entries = signal<ActivityEntry[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.api.listActivity({ search: this.search }).subscribe({
      next: (response) => {
        this.entries.set(response.items);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected readonly actionLabelFn = actionLabel;
  protected readonly formatDateTimeFn = formatDateTime;
}
