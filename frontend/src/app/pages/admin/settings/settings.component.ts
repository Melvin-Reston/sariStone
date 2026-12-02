import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, fieldErrors } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';
import { AuthService } from '../../../core/auth.service';

@Component({
  selector: 'app-settings',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Settings</strong></p>
      <h1>Settings</h1>
      <p>Your profile, password, and the payment QR code stores see.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="stack">
      <section class="card">
        <h2>Your profile</h2>
        <form (ngSubmit)="saveProfile()" novalidate>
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
          <button class="btn btn-primary btn-block" type="submit" [disabled]="savingProfile()">Save profile</button>
        </form>
      </section>

      <section class="card">
        <h2>Payment QR code</h2>
        <p class="muted">This QR code is shown to stores when they pay an invoice. The image is saved in the database, so it survives redeploys.</p>
        @if (qrUrl()) {
          <img class="qr-image" [src]="qrUrl()" alt="Current payment QR code" />
        } @else {
          <p class="muted">No payment QR code uploaded yet.</p>
        }
        <form (ngSubmit)="saveQr()" novalidate>
          <div class="field">
            <label for="qr_label">Label</label>
            <input id="qr_label" type="text" name="qr_label" [(ngModel)]="qrLabel" placeholder="GCash" />
          </div>
          <div class="field">
            <label for="qr_account_name">Account name</label>
            <input id="qr_account_name" type="text" name="qr_account_name" [(ngModel)]="qrAccountName" />
          </div>
          <div class="field">
            <label for="qr_instructions">Instructions</label>
            <textarea id="qr_instructions" name="qr_instructions" rows="3" [(ngModel)]="qrInstructions" placeholder="Scan with your payment app, check the name and amount, then save a screenshot and enter the reference number."></textarea>
          </div>
          <div class="field">
            <label for="qr_file">QR code image (PNG, JPG or WEBP, up to 2 MB)</label>
            <input id="qr_file" type="file" name="qr_file" accept="image/png,image/jpeg,image/webp" (change)="onQrFile($event)" />
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="savingQr()">Save payment QR code</button>
          @if (qrUrl()) {
            <button class="btn btn-block" type="button" (click)="removeQr()">Remove QR code</button>
          }
        </form>
      </section>

      <section class="card">
        <h2>Change your password</h2>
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

      <button class="btn btn-block" type="button" (click)="signOut()">Sign out</button>
    </div>
  `,
})
export class SettingsComponent {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);

  protected fullName = '';
  protected email = '';
  protected readonly savingProfile = signal(false);

  protected qrLabel = '';
  protected qrAccountName = '';
  protected qrInstructions = '';
  protected qrFile: File | null = null;
  protected readonly qrUrl = signal('');
  protected readonly savingQr = signal(false);

  protected currentPassword = '';
  protected newPassword = '';
  protected confirmPassword = '';
  protected readonly savingPassword = signal(false);

  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly errors = signal<FieldErrors>({});

  constructor() {
    this.auth.loadCurrentAdmin().subscribe({
      next: (response) => {
        this.fullName = response.admin.full_name;
        this.email = response.admin.email;
      },
      error: () => undefined,
    });
    this.api.getSettings().subscribe({
      next: (response) => {
        this.qrLabel = response.payment.label;
        this.qrAccountName = response.payment.account_name;
        this.qrInstructions = response.payment.instructions;
        if (response.payment.has_qr) {
          this.loadQrImage();
        }
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected loadQrImage(): void {
    this.api.paymentQrImage().subscribe({
      next: (blob) => this.setQrUrl(URL.createObjectURL(blob)),
      error: () => undefined,
    });
  }

  protected setQrUrl(url: string): void {
    const current = this.qrUrl();
    if (current) URL.revokeObjectURL(current);
    this.qrUrl.set(url);
  }

  protected mismatch(): boolean {
    return this.confirmPassword.length > 0 && this.newPassword !== this.confirmPassword;
  }

  protected saveProfile(): void {
    this.error.set('');
    this.notice.set('');
    this.errors.set({});
    this.savingProfile.set(true);
    this.auth.updateProfile(this.fullName, this.email).subscribe({
      next: () => {
        this.savingProfile.set(false);
        this.notice.set('Profile saved.');
      },
      error: (error) => {
        this.savingProfile.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected onQrFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.qrFile = input.files?.[0] ?? null;
  }

  protected saveQr(): void {
    this.error.set('');
    this.notice.set('');
    this.savingQr.set(true);
    const form = new FormData();
    form.set('label', this.qrLabel);
    form.set('account_name', this.qrAccountName);
    form.set('instructions', this.qrInstructions);
    if (this.qrFile) {
      form.set('qr_image', this.qrFile);
    }
    this.api.updatePaymentSettings(form).subscribe({
      next: (response) => {
        this.savingQr.set(false);
        this.notice.set('Payment QR details saved.');
        if (response.payment.has_qr) {
          this.loadQrImage();
        }
      },
      error: (error) => {
        this.savingQr.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected removeQr(): void {
    const form = new FormData();
    form.set('label', this.qrLabel);
    form.set('account_name', this.qrAccountName);
    form.set('instructions', this.qrInstructions);
    form.set('remove_qr', 'true');
    this.api.updatePaymentSettings(form).subscribe({
      next: (response) => {
        this.notice.set('Payment QR code removed.');
        if (!response.payment.has_qr) {
          this.setQrUrl('');
        }
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected savePassword(): void {
    this.error.set('');
    this.notice.set('');
    this.errors.set({});
    this.savingPassword.set(true);
    this.auth.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.notice.set('Password changed.');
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

  protected signOut(): void {
    this.auth.logout();
  }
}
