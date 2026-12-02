import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, formatDate } from '../../../core/helpers';
import { Store } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-stores',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Stores</strong></p>
      <h1>Stores</h1>
      <p>Store accounts and their plans.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <form class="search-row" (ngSubmit)="refresh()">
      <input type="search" name="search" [(ngModel)]="search" placeholder="Search store, owner, or email" aria-label="Search stores" />
      <app-dropdown name="status" variant="compact" ariaLabel="Store status" [options]="statusOptions" [(ngModel)]="statusFilter"></app-dropdown>
      <button class="btn" type="submit">Search</button>
    </form>

    @if (loading()) {
      <p>Loading…</p>
    } @else if (stores().length === 0) {
      <div class="empty">
        <p><strong>No stores found.</strong></p>
      </div>
    } @else {
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Store</th>
              <th>Owner</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Joined</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (store of stores(); track store.id) {
              <tr>
                <td><strong>{{ store.store_name }}</strong><br /><span class="muted">{{ store.email }}</span></td>
                <td>{{ store.owner_name }}</td>
                <td>{{ store.plan_name ?? '—' }}</td>
                <td>
                  <span class="pill {{ store.is_restricted ? 'red' : 'dark' }}">
                    {{ store.is_restricted ? 'Restricted' : 'Active' }}
                  </span>
                </td>
                <td class="nowrap">{{ formatDateFn(store.created_at) }}</td>
                <td><app-row-menu [label]="'Actions for ' + store.store_name" [items]="storeMenu(store)"></app-row-menu></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (selected(); as store) {
      <section class="card detail-panel" aria-label="Store profile">
        <div class="row-between">
          <h2>{{ store.store_name }}</h2>
          <button class="btn btn-small" type="button" (click)="selected.set(null)">Close</button>
        </div>
        <div class="receipt-row"><span>Owner</span><strong>{{ store.owner_name }}</strong></div>
        <div class="receipt-row"><span>Username</span><span>{{ store.username }}</span></div>
        <div class="receipt-row"><span>Email</span><span>{{ store.email }}</span></div>
        <div class="receipt-row"><span>Mobile</span><span>{{ store.mobile }}</span></div>
        <div class="receipt-row"><span>Address</span><span>{{ store.address || '—' }}</span></div>
        <div class="receipt-row"><span>Plan</span><span>{{ store.plan_name ?? '—' }}</span></div>
        <div class="receipt-row"><span>Joined</span><span>{{ formatDateFn(store.created_at) }}</span></div>
        @if (store.is_restricted) {
          <div class="banner red">
            <p><strong>Restricted.</strong> Reason: {{ store.restriction_reason || 'No reason recorded.' }}</p>
          </div>
        }

        <div class="stack">
          @if (store.is_restricted) {
            <button class="btn btn-block" type="button" (click)="unrestrict(store)">Remove restriction</button>
          } @else {
            <div class="field">
              <label for="reason">Restriction reason</label>
              <input id="reason" type="text" name="reason" [(ngModel)]="reason" required />
              <span class="hint">At least 5 characters. The store sees this reason when it tries to sign in.</span>
            </div>
            <button class="btn btn-block" type="button" (click)="restrict(store)" [disabled]="reason.trim().length < 5">Restrict this store</button>
          }

          <button class="btn btn-block" type="button" (click)="resetPassword(store)">Reset password (new temporary password)</button>
          @if (temporaryPassword()) {
            <div class="banner amber">
              <p><strong>Temporary password:</strong> {{ temporaryPassword() }}</p>
              <p>Give it to the store owner. They must change it after signing in.</p>
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class StoresComponent {
  private readonly api = inject(AdminApiService);

  protected search = '';
  protected readonly statusOptions: DropdownOption[] = [
    { value: '', label: 'All stores' },
    { value: 'active', label: 'Active' },
    { value: 'restricted', label: 'Restricted' },
  ];

  protected statusFilter = '';
  protected readonly stores = signal<Store[]>([]);
  protected readonly selected = signal<Store | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly temporaryPassword = signal('');
  protected reason = '';

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.api.listStores({ search: this.search, status: this.statusFilter }).subscribe({
      next: (response) => {
        this.stores.set(response.items);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected storeMenu(store: Store): RowMenuItem[] {
    return [{ label: 'View', onSelect: () => this.select(store) }];
  }

  protected select(store: Store): void {
    this.error.set('');
    this.notice.set('');
    this.temporaryPassword.set('');
    this.reason = '';
    this.api.getStore(store.id).subscribe({
      next: (response) => this.selected.set(response.store),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected restrict(store: Store): void {
    this.api.restrictStore(store.id, this.reason).subscribe({
      next: (response) => {
        this.notice.set('Store restricted.');
        this.selected.set(response.store);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected unrestrict(store: Store): void {
    this.api.unrestrictStore(store.id).subscribe({
      next: (response) => {
        this.notice.set('Restriction removed.');
        this.selected.set(response.store);
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected resetPassword(store: Store): void {
    this.error.set('');
    this.temporaryPassword.set('');
    this.api.resetStorePassword(store.id).subscribe({
      next: (response) => {
        this.temporaryPassword.set(response.temporary_password);
        this.notice.set('A new temporary password was created for this store.');
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly formatDateFn = formatDate;
}
