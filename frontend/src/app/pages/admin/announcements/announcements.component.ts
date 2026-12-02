import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { audienceLabel, errorMessage, fieldErrors, formatDate } from '../../../core/helpers';
import { Announcement, FieldErrors } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-announcements',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Announcements</strong></p>
      <h1>Announcements</h1>
      <p>Messages shown on store dashboards.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="stack">
      <section class="card">
        <h2>{{ editing() ? 'Edit announcement' : 'New announcement' }}</h2>
        <form (ngSubmit)="save()" novalidate>
          <div class="field">
            <label for="title">Title</label>
            <input id="title" type="text" name="title" [(ngModel)]="title" required />
            @if (errors()['title']) {
              <span class="field-error">{{ errors()['title'] }}</span>
            }
          </div>
          <div class="field">
            <label for="body">Message</label>
            <textarea id="body" name="body" rows="4" [(ngModel)]="body" required></textarea>
            @if (errors()['body']) {
              <span class="field-error">{{ errors()['body'] }}</span>
            }
          </div>
          <div class="field">
            <label for="audience">Audience</label>
            <app-dropdown name="audience" inputId="audience" ariaLabel="Audience" [options]="audienceOptions" [(ngModel)]="audience"></app-dropdown>
          </div>
          <div class="field">
            <label for="starts_on">Start date (optional)</label>
            <input id="starts_on" type="date" name="starts_on" [(ngModel)]="startsOn" />
          </div>
          <div class="field">
            <label for="ends_on">End date</label>
            <input id="ends_on" type="date" name="ends_on" [(ngModel)]="endsOn" required />
            @if (errors()['ends_on']) {
              <span class="field-error">{{ errors()['ends_on'] }}</span>
            }
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="saving()">{{ saving() ? 'Saving…' : editing() ? 'Save announcement' : 'Publish announcement' }}</button>
          @if (editing()) {
            <button class="btn btn-block" type="button" (click)="clearForm()">Cancel edit</button>
          }
        </form>
      </section>

      @if (loading()) {
        <p>Loading…</p>
      } @else if (announcements().length === 0) {
        <div class="empty">
          <p><strong>No announcements yet.</strong></p>
        </div>
      } @else {
        @for (item of announcements(); track item.id) {
          <div class="card">
            <div class="row-between">
              <h3>{{ item.title }}</h3>
              <span class="pill {{ item.status === 'live' ? 'dark' : item.status === 'ended' ? '' : 'amber' }}">{{ item.status ?? '' }}</span>
            </div>
            <p>{{ item.body }}</p>
            <p class="muted">
              Audience: {{ audienceLabelFn(item.audience) }}
              @if (item.starts_on) {
                · From {{ formatDateFn(item.starts_on) }}
              }
              · Until {{ formatDateFn(item.ends_on) }}
            </p>
            <app-row-menu [label]="'Actions for ' + item.title" [items]="announcementMenu(item)"></app-row-menu>
          </div>
        }
      }
    </div>
  `,
})
export class AnnouncementsComponent {
  private readonly api = inject(AdminApiService);

  protected readonly announcements = signal<Announcement[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly errors = signal<FieldErrors>({});
  protected readonly editing = signal<Announcement | null>(null);

  protected title = '';
  protected body = '';
  protected readonly audienceOptions: DropdownOption[] = [
    { value: 'all', label: 'All stores' },
    { value: 'free', label: 'Free plan stores' },
    { value: 'pro', label: 'Pro plan stores' },
  ];

  protected audience = 'all';
  protected startsOn = '';
  protected endsOn = '';

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.api.listAnnouncements({}).subscribe({
      next: (response) => {
        this.announcements.set(response.items);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected announcementMenu(item: Announcement): RowMenuItem[] {
    return [
      { label: 'Edit', onSelect: () => this.edit(item) },
      { label: 'Delete', danger: true, onSelect: () => this.remove(item) },
    ];
  }

  protected edit(item: Announcement): void {
    this.editing.set(item);
    this.title = item.title;
    this.body = item.body;
    this.audience = item.audience;
    this.startsOn = item.starts_on ? item.starts_on.slice(0, 10) : '';
    this.endsOn = item.ends_on.slice(0, 10);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected clearForm(): void {
    this.editing.set(null);
    this.title = '';
    this.body = '';
    this.audience = 'all';
    this.startsOn = '';
    this.endsOn = '';
  }

  protected save(): void {
    this.error.set('');
    this.notice.set('');
    this.errors.set({});
    this.saving.set(true);
    const payload: Record<string, unknown> = {
      title: this.title,
      body: this.body,
      audience: this.audience,
      starts_on: this.startsOn || undefined,
      ends_on: this.endsOn,
    };
    const current = this.editing();
    const request = current ? this.api.updateAnnouncement(current.id, payload) : this.api.createAnnouncement(payload);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.notice.set(current ? 'Announcement saved.' : 'Announcement published.');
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

  protected remove(item: Announcement): void {
    if (!window.confirm(`Delete the announcement "${item.title}"?`)) return;
    this.api.deleteAnnouncement(item.id).subscribe({
      next: (response) => {
        this.notice.set(response.message);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly formatDateFn = formatDate;
  protected readonly audienceLabelFn = audienceLabel;
}
