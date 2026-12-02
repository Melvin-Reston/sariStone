import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { errorMessage, fieldErrors } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { AuthShellComponent } from '../../../shared/auth-shell.component';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell title="SariStone" subtitle="Admin sign-in">
      <form (ngSubmit)="submit()" novalidate>
        @if (error()) {
          <div class="error-box" role="alert">{{ error() }}</div>
        }
        <div class="field">
          <label for="email">Email</label>
          <input id="email" type="email" name="email" [(ngModel)]="email" autocomplete="username" required [attr.aria-invalid]="errors()['email'] ? 'true' : null" />
          @if (errors()['email']) {
            <span class="field-error">{{ errors()['email'] }}</span>
          }
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" [type]="showPassword() ? 'text' : 'password'" name="password" [(ngModel)]="password" autocomplete="current-password" required />
        </div>
        <div class="check-row">
          <input id="show-password" type="checkbox" [checked]="showPassword()" (change)="showPassword.set(!showPassword())" />
          <label for="show-password">Show password</label>
        </div>
        <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">{{ loading() ? 'Signing in…' : 'Sign in' }}</button>
      </form>
      <div class="auth-links">
        <a routerLink="/forgot-password">Forgot password?</a>
        <a routerLink="/store/login">Store owner? Sign in here</a>
      </div>
    </app-auth-shell>
  `,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected email = '';
  protected password = '';
  protected readonly showPassword = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<FieldErrors>({});

  protected submit(): void {
    this.error.set('');
    this.errors.set({});
    this.loading.set(true);
    this.auth.login(this.email, this.password).subscribe({
      next: () => this.router.navigate(['/overview']),
      error: (error) => {
        this.loading.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
        this.password = '';
      },
    });
  }
}
