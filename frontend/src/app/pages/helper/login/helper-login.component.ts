import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage, fieldErrors } from '../../../core/helpers';
import { FieldErrors } from '../../../core/models';
import { HelperAuthService } from '../../../core/helper-auth.service';
import { AuthShellComponent } from '../../../shared/auth-shell.component';

@Component({
  selector: 'app-helper-login',
  imports: [FormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell title="SariStone" subtitle="Helper sign-in">
      <form (ngSubmit)="submit()" novalidate>
        @if (error()) {
          <div class="error-box" role="alert">{{ error() }}</div>
        }
        <div class="field">
          <label for="username">Username</label>
          <input id="username" type="text" name="username" [(ngModel)]="username" autocomplete="username" required [attr.aria-invalid]="errors()['username'] ? 'true' : null" />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" type="password" name="password" [(ngModel)]="password" autocomplete="current-password" required />
        </div>
        <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">{{ loading() ? 'Signing in…' : 'Sign in' }}</button>
      </form>
      <div class="auth-links">
        <a routerLink="/store/login">Store owner? Sign in here</a>
      </div>
    </app-auth-shell>
  `,
})
export class HelperLoginComponent {
  private readonly auth = inject(HelperAuthService);
  private readonly router = inject(Router);

  protected username = '';
  protected password = '';
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<FieldErrors>({});

  protected submit(): void {
    this.error.set('');
    this.errors.set({});
    this.loading.set(true);
    this.auth.login(this.username, this.password).subscribe({
      next: () => this.router.navigate(['/helper/dashboard']),
      error: (error) => {
        this.loading.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
        this.password = '';
      },
    });
  }
}
