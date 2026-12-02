import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../../core/helpers';
import { StoreAuthService } from '../../../core/store-auth.service';
import { AuthShellComponent } from '../../../shared/auth-shell.component';

@Component({
  selector: 'app-store-forgot-password',
  imports: [FormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell title="Forgot password" subtitle="Store owner account">
      @if (sent()) {
        <div class="success-box" role="status">{{ message() }}</div>
        <div class="auth-links"><a routerLink="/store/login">Back to sign-in</a></div>
      } @else {
        <form (ngSubmit)="submit()" novalidate>
          @if (error()) {
            <div class="error-box" role="alert">{{ error() }}</div>
          }
          <div class="field">
            <label for="email">Email</label>
            <input id="email" type="email" name="email" [(ngModel)]="email" autocomplete="username" required />
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">{{ loading() ? 'Sending…' : 'Send reset link' }}</button>
        </form>
        <div class="auth-links"><a routerLink="/store/login">Back to sign-in</a></div>
      }
    </app-auth-shell>
  `,
})
export class StoreForgotPasswordComponent {
  private readonly auth = inject(StoreAuthService);
  protected email = '';
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly sent = signal(false);
  protected readonly message = signal('');

  protected submit(): void {
    this.error.set('');
    this.loading.set(true);
    this.auth.forgotPassword(this.email).subscribe({
      next: (response) => {
        this.loading.set(false);
        this.message.set(response.message);
        this.sent.set(true);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
