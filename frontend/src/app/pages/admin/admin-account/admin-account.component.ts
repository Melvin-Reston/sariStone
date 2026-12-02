import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, fieldErrors, formatDate, formatDateTime } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';

type ManagedAdmin = {
  id: number;
  role: string;
  full_name: string;
  email: string;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  is_locked: boolean;
  locked_until: string | null;
  created_at: string;
};

@Component({
  selector: 'app-admin-account',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Admin account</strong></p>
      <h1>Admin account</h1>
      <p>The Admin account the Super User manages. Only the Super User sees this page.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else if (account(); as admin) {
      <div class="stack">
        <section class="card">
          <div class="row-between">
            <h2>{{ admin.full_name }}</h2>
            <span class="pill {{ admin.is_active ? 'dark' : 'amber' }}">{{ admin.is_active ? 'Active' : 'Disabled' }}</span>
          </div>
          <div class="receipt-row"><span>Email</span><span>{{ admin.email }}</span></div>
          <div class="receipt-row"><span>Created</span><span>{{ formatDateFn(admin.created_at) }}</span></div>
          <div class="receipt-row"><span>Last sign-in</span><span>{{ admin.last_login_at ? formatDateTimeFn(admin.last_login_at) : 'Never' }}</span></div>
          @if (admin.is_locked) {
            <div class="banner red">
              <p><strong>Locked</strong> until {{ formatDateTimeFn(admin.locked_until) }} after too many wrong attempts.</p>
            </div>
          }

          <form (ngSubmit)="save()" novalidate>
            <div class="field">
              <label for="full_name">Full name</label>
              <input id="full_name" type="text" name="full_name" [(ngModel)]="fullName" required />
              @if (errors()['full_name']) {
                <span class="field-error">{{ errors()['full_name'] }}</span>
              }
            </div>
            <div class="field">
              <label for="email">Email</label>
              <input id="email" type="email" name="email" [(ngModel)]="email" required />
              @if (errors()['email']) {
                <span class="field-error">{{ errors()['email'] }}</span>
              }
            </div>
            <div class="check-row">
              <input id="is_active" type="checkbox" name="is_active" [(ngModel)]="isActive" />
              <label for="is_active">Active — the Admin can sign in</label>
            </div>
            <button class="btn btn-primary btn-block" type="submit" [disabled]="saving()">Save Admin account</button>
          </form>
        </section>

        <section class="card">
          <h2>Password and lock</h2>
          <button class="btn btn-block" type="button" (click)="resetPassword()">Reset password (new temporary password)</button>
          @if (temporaryPassword()) {
            <div class="banner amber">
              <p><strong>Temporary password:</strong> {{ temporaryPassword() }}</p>
              <p>Give it to the Admin. They must change it after signing in.</p>
            </div>
          }
          @if (admin.is_locked) {
            <button class="btn btn-block" type="button" (click)="unlock()">Unlock the Admin account now</button>
          }
        </section>
      </div>
    }
  `,
})
export class AdminAccountComponent {
  private readonly api = inject(AdminApiService);

  protected readonly account = signal<ManagedAdmin | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly errors = signal<FieldErrors>({});
  protected readonly temporaryPassword = signal('');

  protected fullName = '';
  protected email = '';
  protected isActive = true;

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.api.getAdminAccount().subscribe({
      next: (response) => {
        const admin = response.admin as ManagedAdmin;
        this.account.set(admin);
        this.fullName = admin.full_name;
        this.email = admin.email;
        this.isActive = admin.is_active;
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected save(): void {
    this.error.set('');
    this.notice.set('');
    this.errors.set({});
    this.saving.set(true);
    this.api.updateAdminAccount({ full_name: this.fullName, email: this.email, is_active: this.isActive }).subscribe({
      next: (response) => {
        this.saving.set(false);
        this.notice.set('Admin account saved.');
        this.account.set(response.admin as ManagedAdmin);
      },
      error: (error) => {
        this.saving.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected resetPassword(): void {
    this.error.set('');
    this.temporaryPassword.set('');
    this.api.resetAdminPassword().subscribe({
      next: (response) => {
        this.temporaryPassword.set(response.temporary_password);
        this.notice.set('A new temporary password was created for the Admin account.');
        this.account.set(response.admin as ManagedAdmin);
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected unlock(): void {
    this.api.unlockAdminAccount().subscribe({
      next: (response) => {
        this.notice.set('Admin account unlocked.');
        this.account.set(response.admin as ManagedAdmin);
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly formatDateFn = formatDate;
  protected readonly formatDateTimeFn = formatDateTime;
}
