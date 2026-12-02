import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { errorMessage, fieldErrors } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { StoreAuthService } from '../../../core/store-auth.service';
import { AuthShellComponent } from '../../../shared/auth-shell.component';

@Component({
  selector: 'app-store-reset-password',
  imports: [FormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell title="Choose a new password" subtitle="Store owner account">
      @if (done()) {
        <div class="success-box" role="status">{{ message() }}</div>
        <div class="auth-links"><a routerLink="/store/login">Back to sign-in</a></div>
      } @else {
        <form (ngSubmit)="submit()" novalidate>
          @if (error()) {
            <div class="error-box" role="alert">{{ error() }}</div>
          }
          <div class="field">
            <label for="password">New password</label>
            <input id="password" type="password" name="password" [(ngModel)]="password" autocomplete="new-password" required />
            <span class="hint">At least 8 characters, with a letter and a number.</span>
            @if (errors()['new_password']) {
              <span class="field-error">{{ errors()['new_password'] }}</span>
            }
          </div>
          <div class="field">
            <label for="confirm">Confirm new password</label>
            <input id="confirm" type="password" name="confirm" [(ngModel)]="confirm" autocomplete="new-password" required />
            @if (mismatch()) {
              <span class="field-error">The passwords do not match.</span>
            }
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="loading() || mismatch()">{{ loading() ? 'Saving…' : 'Save new password' }}</button>
        </form>
        <div class="auth-links"><a routerLink="/store/forgot-password">Request a new link</a></div>
      }
    </app-auth-shell>
  `,
})
export class StoreResetPasswordComponent {
  private readonly auth = inject(StoreAuthService);
  private readonly route = inject(ActivatedRoute);
  protected password = '';
  protected confirm = '';
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<FieldErrors>({});
  protected readonly done = signal(false);
  protected readonly message = signal('');

  protected mismatch(): boolean {
    return this.confirm.length > 0 && this.password !== this.confirm;
  }

  protected submit(): void {
    const token = this.route.snapshot.queryParamMap.get('token') ?? '';
    this.error.set('');
    this.errors.set({});
    this.loading.set(true);
    this.auth.resetPassword(token, this.password).subscribe({
      next: (response) => {
        this.loading.set(false);
        this.message.set(response.message);
        this.done.set(true);
      },
      error: (error) => {
        this.loading.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }
}
