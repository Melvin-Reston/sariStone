import { Component, input } from '@angular/core';

@Component({
  selector: 'app-auth-shell',
  template: `
    <div class="auth-page">
      <div class="auth-brand">
        <div class="mark" aria-hidden="true">S</div>
        <h1>{{ title() }}</h1>
        <p>{{ subtitle() }}</p>
      </div>
      <ng-content></ng-content>
    </div>
  `,
})
export class AuthShellComponent {
  readonly title = input('SariStone');
  readonly subtitle = input('');
}
