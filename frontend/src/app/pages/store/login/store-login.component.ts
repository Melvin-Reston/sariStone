import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage, fieldErrors } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { StoreAuthService } from '../../../core/store-auth.service';
import { AuthShellComponent } from '../../../shared/auth-shell.component';

@Component({
  selector: 'app-store-login',
  imports: [FormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell title="SariStone" subtitle="Store owner sign-in">
      <form (ngSubmit)="submit()" novalidate>
        @if (error()) {
          <div class="error-box" role="alert">{{ error() }}</div>
        }
        @if (restrictedReason()) {
          <div class="banner red" role="alert">
            <p><strong>Your account is restricted.</strong></p>
            <p>Reason: {{ restrictedReason() }}</p>
            <p>Please contact the administrator.</p>
          </div>
        }
        <div class="field">
          <label for="login">Username or email</label>
          <input id="login" type="text" name="login" [(ngModel)]="login" autocomplete="username" required [attr.aria-invalid]="errors()['login'] ? 'true' : null" />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" [type]="showPassword() ? 'text' : 'password'" name="password" [(ngModel)]="password" autocomplete="current-password" required />
        </div>
        <div class="check-row">
          <input id="remember" type="checkbox" name="remember" [(ngModel)]="rememberMe" />
          <label for="remember">Remember this device</label>
        </div>
        <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">{{ loading() ? 'Signing in…' : 'Sign in' }}</button>
      </form>
      <div class="auth-links">
        <a routerLink="/store/create-account">Create an account for your store</a>
        <a routerLink="/store/forgot-password">Forgot password?</a>
        <a routerLink="/login">Admin? Sign in here</a>
      </div>
    </app-auth-shell>
  `,
})
export class StoreLoginComponent {
  private readonly auth = inject(StoreAuthService);
  private readonly router = inject(Router);

  protected login = '';
  protected password = '';
  protected rememberMe = true;
  protected readonly showPassword = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<FieldErrors>({});
  protected readonly restrictedReason = signal('');

  protected submit(): void {
    this.error.set('');
    this.errors.set({});
    this.restrictedReason.set('');
    this.loading.set(true);
    this.auth.login(this.login, this.password, this.rememberMe).subscribe({
      next: () => this.router.navigate(['/store/dashboard']),
      error: (error) => {
        this.loading.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
        if (error?.error?.code === 'ACCOUNT_RESTRICTED') {
          this.restrictedReason.set(error.error.reason ?? '');
        }
        this.password = '';
      },
    });
  }
}
