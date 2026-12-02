import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage, fieldErrors, formatDate, peso, subscriptionStatusLabel, subscriptionStatusTone } from '../../../core/helpers';
import { FieldErrors, GroupStore, Helper, Invoice, Subscription } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { StoreAuthService } from '../../../core/store-auth.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

type ProfileTab = 'details' | 'settings' | 'stores' | 'plan' | 'helpers' | 'password';

@Component({
  selector: 'app-store-profile',
  imports: [FormsModule, DropdownComponent, RowMenuComponent, RouterLink],
  template: `
    <div class="page-head">
      <h1>My store</h1>
      <p>Your store details and password.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (saved()) {
      <div class="success-box" role="status">Saved.</div>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else {
      <div class="stack">
        <nav class="profile-crumbs" aria-label="Breadcrumb">
          <ol>
            <li>
              @if (tab === 'details') {
                <span aria-current="page">Store details</span>
              } @else {
                <button type="button" (click)="setTab('details')">Store details</button>
              }
            </li>
            <li>
              @if (tab === 'settings') {
                <span aria-current="page">Settings</span>
              } @else {
                <button type="button" (click)="setTab('settings')">Settings</button>
              }
            </li>
            <li>
              @if (tab === 'stores') {
                <span aria-current="page">My stores</span>
              } @else {
                <button type="button" (click)="setTab('stores')">My stores</button>
              }
            </li>
            <li>
              @if (tab === 'plan') {
                <span aria-current="page">Plan</span>
              } @else {
                <button type="button" (click)="setTab('plan')">Plan</button>
              }
            </li>
            <li>
              @if (tab === 'helpers') {
                <span aria-current="page">Helpers</span>
              } @else {
                <button type="button" (click)="setTab('helpers')">Helpers</button>
              }
            </li>
            <li>
              @if (tab === 'password') {
                <span aria-current="page">Password</span>
              } @else {
                <button type="button" (click)="setTab('password')">Password</button>
              }
            </li>
          </ol>
        </nav>

        @if (tab === 'details') {
        <section class="card">
          <h2>Store details</h2>
          <form (ngSubmit)="saveProfile()" novalidate>
            <div class="field">
              <label for="store_name">Store name</label>
              <input id="store_name" type="text" name="store_name" [(ngModel)]="storeName" required />
              @if (errors()['store_name']) {
                <span class="field-error">{{ errors()['store_name'] }}</span>
              }
            </div>
            <div class="field">
              <label for="owner_name">Owner name</label>
              <input id="owner_name" type="text" name="owner_name" [(ngModel)]="ownerName" required />
            </div>
            <div class="field">
              <label for="email">Email</label>
              <input id="email" type="email" name="email" [(ngModel)]="email" required />
              @if (errors()['email']) {
                <span class="field-error">{{ errors()['email'] }}</span>
              }
            </div>
            <div class="field">
              <label for="mobile">Mobile number</label>
              <input id="mobile" type="tel" name="mobile" [(ngModel)]="mobile" required />
              @if (errors()['mobile']) {
                <span class="field-error">{{ errors()['mobile'] }}</span>
              }
            </div>
            <div class="field">
              <label for="address">Address</label>
              <input id="address" type="text" name="address" [(ngModel)]="address" />
            </div>
            <div class="field">
              <label for="username">Username</label>
              <input id="username" type="text" [value]="username" disabled />
              <span class="hint">Your username cannot be changed here.</span>
            </div>
            <button class="btn btn-primary btn-block" type="submit" [disabled]="saving()">Save changes</button>
          </form>
        </section>
        }

        @if (tab === 'settings') {
        <section class="card">
          <h2>Settings</h2>
          <form (ngSubmit)="saveProfile()" novalidate>
            <div class="field">
              <label for="receipt_header">Receipt header</label>
              <textarea id="receipt_header" name="receipt_header" rows="3" [(ngModel)]="receiptHeader"></textarea>
              <span class="hint">Shown on sale receipts, under the store name.</span>
              @if (errors()['receipt_header']) {
                <span class="field-error">{{ errors()['receipt_header'] }}</span>
              }
            </div>
            <div class="field">
              <label for="default_low_stock_level">Default low-stock level</label>
              <input id="default_low_stock_level" type="number" name="default_low_stock_level" [(ngModel)]="defaultLowStock" min="0" step="1" />
              <span class="hint">New products without their own level use this level.</span>
              @if (errors()['default_low_stock_level']) {
                <span class="field-error">{{ errors()['default_low_stock_level'] }}</span>
              }
            </div>
            <button class="btn btn-primary btn-block" type="submit" [disabled]="saving()">Save settings</button>
          </form>
        </section>
        }

        @if (tab === 'stores') {
        <section class="card">
          <h2>My stores</h2>
          @if (myStores().length === 0) {
            <p class="muted">Loading stores…</p>
          } @else {
            <div class="list">
              @for (item of myStores(); track item.id) {
                <div class="list-item">
                  <span class="title">{{ item.store_name }}</span>
                  <span class="muted">{{ item.owner_name }} · {{ item.username }}</span>
                  <span class="row">
                    @if (item.is_current) {
                      <span class="pill dark">Current store</span>
                    } @else {
                      <app-row-menu [label]="'Actions for ' + item.store_name" [items]="storeMenu(item)"></app-row-menu>
                    }
                    @if (item.subscription_status) {
                      <span class="pill {{ subscriptionStatusToneFn(item.subscription_status) }}">{{ subscriptionStatusLabelFn(item.subscription_status) }}</span>
                    }
                  </span>
                </div>
              }
            </div>
          }
          @if (canAddStore()) {
            <h3>Add another store</h3>
            <form (ngSubmit)="addStore()" novalidate>
              <div class="field">
                <label for="new_store_name">Store name</label>
                <input id="new_store_name" type="text" name="new_store_name" [(ngModel)]="newStoreName" required />
              </div>
              <div class="field">
                <label for="new_owner_name">Owner name</label>
                <input id="new_owner_name" type="text" name="new_owner_name" [(ngModel)]="newOwnerName" required />
              </div>
              <div class="field">
                <label for="new_email">Email</label>
                <input id="new_email" type="email" name="new_email" [(ngModel)]="newEmail" required />
              </div>
              <div class="field">
                <label for="new_mobile">Mobile number</label>
                <input id="new_mobile" type="tel" name="new_mobile" [(ngModel)]="newMobile" required />
              </div>
              <div class="field">
                <label for="new_address">Address</label>
                <input id="new_address" type="text" name="new_address" [(ngModel)]="newAddress" />
              </div>
              <div class="field">
                <label for="new_username">Username</label>
                <input id="new_username" type="text" name="new_username" [(ngModel)]="newUsername" required />
              </div>
              <div class="field">
                <label for="new_password">Password</label>
                <input id="new_password" type="password" name="new_password" [(ngModel)]="newStorePassword" autocomplete="new-password" required />
                <span class="hint">At least 8 characters, with a letter and a number.</span>
              </div>
              @if (errors()['email']) {
                <span class="field-error">{{ errors()['email'] }}</span>
              }
              @if (errors()['username']) {
                <span class="field-error">{{ errors()['username'] }}</span>
              }
              <button class="btn btn-primary btn-block" type="submit" [disabled]="savingStore()">Add store</button>
            </form>
          }
        </section>
        }

        @if (tab === 'plan') {
        @if (!planFailed()) {
        <section class="card" aria-label="My plan">
          @if (plan(); as sub) {
            <div class="row-between">
              <h2>{{ sub.plan_name }}</h2>
              <span class="pill {{ subscriptionStatusToneFn(sub.status) }}">{{ subscriptionStatusLabelFn(sub.status) }}</span>
            </div>
            <p class="amount">{{ pesoFn(sub.price) }} · {{ sub.billing_cycle === 'monthly' ? 'per month' : sub.billing_cycle === 'yearly' ? 'per year' : 'one time' }}</p>
            @if (sub.status === 'trial' && sub.trial_ends_at) {
              <p>Free period ends {{ formatDateFn(sub.trial_ends_at) }}.</p>
            } @else if (isFreePlan(sub) && sub.window_ends_at) {
              <p>Free period ends {{ formatDateFn(sub.window_ends_at) }}.</p>
            } @else if (sub.status === 'trial') {
              <p>Trial plan.</p>
            }
            @if (sub.status === 'past_due') {
              <div class="banner amber">
                <p><strong>Payment is past due.</strong> Pay the invoice below to keep your plan.</p>
              </div>
            }
            @if (sub.status === 'expired') {
              <div class="banner red">
                <p><strong>Your plan has expired.</strong> Choose a plan to continue.</p>
              </div>
            }
            <p class="muted">Current period ends {{ formatDateFn(sub.current_period_end) }}.</p>
            <a class="btn btn-block" routerLink="/store/plans">View my plan</a>
          } @else {
            <h2>No plan yet</h2>
            <p>Choose a plan to start using the app.</p>
            <a class="btn btn-primary btn-block" routerLink="/store/plans">Choose a plan</a>
          }
        </section>
        @if (nextInvoice(); as invoice) {
          <section class="card" aria-label="Payment needed">
            <div class="row-between">
              <h2>Payment needed</h2>
              <span class="pill {{ invoice.is_overdue ? 'red' : 'amber' }}">{{ invoice.is_overdue ? 'Overdue' : 'Unpaid' }}</span>
            </div>
            <p>{{ invoice.invoice_number }} · {{ invoice.plan_name }} · <span class="amount">{{ pesoFn(invoice.amount) }}</span></p>
            <p class="muted">Due {{ formatDateFn(invoice.due_date) }}</p>
            @if (invoice.latest_payment_status === 'pending') {
              <div class="banner amber"><p><strong>Waiting for confirmation.</strong> Your payment was sent and is being checked.</p></div>
            }
            <a class="btn btn-primary btn-block" routerLink="/store/payments">Pay now</a>
          </section>
        }
        }
        }

        @if (tab === 'helpers') {
        <section class="card">
          <h2>Helpers</h2>
          @if (helpers().length === 0) {
            <p class="muted">No helpers yet. A helper can sell and look up products, and cannot change products, stock, utang payments or settings.</p>
          } @else {
            <div class="list">
              @for (helper of helpers(); track helper.id) {
                <div class="list-item">
                  <span class="title">{{ helper.full_name }} ({{ helper.username }})</span>
                  <span><span class="pill {{ helper.is_active ? 'dark' : '' }}">{{ helper.is_active ? 'Active' : 'Deactivated' }}</span></span>
                  <span class="row">
                    <app-row-menu [label]="'Actions for ' + helper.full_name" [items]="helperMenu(helper)"></app-row-menu>
                  </span>
                </div>
              }
            </div>
          }
          <h3>Add helper</h3>
          <form (ngSubmit)="addHelper()" novalidate>
            <div class="field">
              <label for="helper_name">Full name</label>
              <input id="helper_name" type="text" name="helper_name" [(ngModel)]="helperName" required />
            </div>
            <div class="field">
              <label for="helper_username">Username</label>
              <input id="helper_username" type="text" name="helper_username" [(ngModel)]="helperUsername" required />
            </div>
            <div class="field">
              <label for="helper_password">Temporary password</label>
              <input id="helper_password" type="password" name="helper_password" [(ngModel)]="helperPassword" autocomplete="new-password" required />
              <span class="hint">At least 8 characters, with a letter and a number.</span>
            </div>
            @if (errors()['username']) {
              <span class="field-error">{{ errors()['username'] }}</span>
            }
            <button class="btn btn-primary btn-block" type="submit" [disabled]="savingHelper()">Add helper</button>
          </form>
          @if (helpers().length > 0) {
            <h3>Reset a helper password</h3>
            <form (ngSubmit)="resetHelper()" novalidate>
              <div class="field">
                <label for="reset_helper">Helper</label>
                <app-dropdown name="reset_helper" inputId="reset_helper" ariaLabel="Helper" [options]="helperOptions()" [(ngModel)]="resetHelperId"></app-dropdown>
              </div>
              <div class="field">
                <label for="reset_password">New temporary password</label>
                <input id="reset_password" type="password" name="reset_password" [(ngModel)]="resetPassword" autocomplete="new-password" required />
                <span class="hint">At least 8 characters, with a letter and a number.</span>
              </div>
              <button class="btn btn-block" type="submit" [disabled]="savingHelper() || resetHelperId === null">Reset password</button>
            </form>
          }
        </section>
        }

        @if (tab === 'password') {
        <section class="card">
          <h2>Change password</h2>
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
        }

        <button class="btn btn-block" type="button" (click)="signOut()">Sign out</button>
      </div>
    }
  `,
})
export class StoreProfileComponent {
  private readonly api = inject(StoreApiService);
  private readonly auth = inject(StoreAuthService);
  private readonly router = inject(Router);

  protected tab: ProfileTab = 'details';

  protected setTab(tab: ProfileTab): void {
    this.tab = tab;
  }

  protected storeName = '';
  protected ownerName = '';
  protected email = '';
  protected mobile = '';
  protected address = '';
  protected username = '';
  protected receiptHeader = '';
  protected defaultLowStock: number | null = 0;
  protected currentPassword = '';
  protected newPassword = '';
  protected confirmPassword = '';
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly savingPassword = signal(false);
  protected readonly savingHelper = signal(false);
  protected readonly savingStore = signal(false);
  protected readonly error = signal('');
  protected readonly saved = signal(false);
  protected readonly errors = signal<FieldErrors>({});
  protected readonly helpers = signal<Helper[]>([]);
  protected readonly myStores = signal<GroupStore[]>([]);
  protected readonly canAddStore = signal(true);
  protected helperName = '';
  protected helperUsername = '';
  protected helperPassword = '';
  protected resetHelperId: number | null = null;

  protected helperOptions(): DropdownOption[] {
    return [
      { value: null, label: 'Choose a helper' },
      ...this.helpers().map((helper) => ({ value: helper.id, label: helper.full_name, meta: helper.username })),
    ];
  }
  protected resetPassword = '';
  protected newStoreName = '';
  protected newOwnerName = '';
  protected newEmail = '';
  protected newMobile = '';
  protected newAddress = '';
  protected newUsername = '';
  protected newStorePassword = '';

  constructor() {
    this.loadProfile();
    this.loadHelpers();
    this.loadMyStores();
    this.loadPlan();
  }

  private loadProfile(): void {
    this.api.getMe().subscribe({
      next: (response) => {
        const store = response.store;
        this.storeName = store.store_name;
        this.ownerName = store.owner_name;
        this.email = store.email;
        this.mobile = store.mobile;
        this.address = store.address;
        this.username = store.username;
        this.receiptHeader = store.receipt_header ?? '';
        this.defaultLowStock = store.default_low_stock_level ?? 0;
        this.canAddStore.set(!store.parent_store_id);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected loadHelpers(): void {
    this.api.listHelpers().subscribe({
      next: (response) => this.helpers.set(response.items),
      error: () => undefined,
    });
  }

  protected readonly plan = signal<Subscription | null>(null);
  protected readonly nextInvoice = signal<Invoice | null>(null);
  protected readonly planFailed = signal(false);

  private loadPlan(): void {
    // The same calls the Dashboard plan section and the sidebar plan
    // card use. A failed load hides the Plan tab content, exactly as
    // the sidebar card fails silently. The next invoice follows the
    // Dashboard's rule: the earliest invoice still unpaid, by due date.
    this.api.getSubscription().subscribe({
      next: (response) => this.plan.set(response.subscription),
      error: () => this.planFailed.set(true),
    });
    this.api.listInvoices().subscribe({
      next: (response) => {
        const unpaid = response.items
          .filter((item) => item.status === 'unpaid')
          .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id);
        this.nextInvoice.set(unpaid[0] ?? null);
      },
      error: () => undefined,
    });
  }

  protected isFreePlan(sub: { price: string | number }): boolean {
    return Number(sub.price) === 0;
  }

  protected loadMyStores(): void {
    this.api.listMyStores().subscribe({
      next: (response) => this.myStores.set(response.items),
      error: () => undefined,
    });
  }

  protected addHelper(): void {
    this.error.set('');
    this.saved.set(false);
    this.errors.set({});
    this.savingHelper.set(true);
    this.api
      .createHelper({ full_name: this.helperName, username: this.helperUsername, temporary_password: this.helperPassword })
      .subscribe({
        next: () => {
          this.savingHelper.set(false);
          this.saved.set(true);
          this.helperName = '';
          this.helperUsername = '';
          this.helperPassword = '';
          this.loadHelpers();
        },
        error: (error) => {
          this.savingHelper.set(false);
          this.errors.set(fieldErrors(error));
          this.error.set(errorMessage(error));
        },
      });
  }

  protected storeMenu(item: GroupStore): RowMenuItem[] {
    return [{ label: 'Switch', onSelect: () => this.switchTo(item.id) }];
  }

  protected helperMenu(helper: Helper): RowMenuItem[] {
    return [
      {
        label: helper.is_active ? 'Deactivate' : 'Reactivate',
        danger: helper.is_active,
        onSelect: () => this.toggleHelper(helper),
      },
    ];
  }

  protected toggleHelper(helper: Helper): void {
    this.error.set('');
    this.api.updateHelper(helper.id, !helper.is_active).subscribe({
      next: () => {
        this.saved.set(true);
        this.loadHelpers();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected resetHelper(): void {
    if (this.resetHelperId === null) return;
    this.error.set('');
    this.saved.set(false);
    this.errors.set({});
    this.savingHelper.set(true);
    this.api.resetHelperPassword(this.resetHelperId, this.resetPassword).subscribe({
      next: () => {
        this.savingHelper.set(false);
        this.saved.set(true);
        this.resetPassword = '';
        this.loadHelpers();
      },
      error: (error) => {
        this.savingHelper.set(false);
        this.errors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected addStore(): void {
    this.error.set('');
    this.saved.set(false);
    this.errors.set({});
    this.savingStore.set(true);
    this.api
      .createAdditionalStore({
        store_name: this.newStoreName,
        owner_name: this.newOwnerName,
        email: this.newEmail,
        mobile: this.newMobile,
        address: this.newAddress,
        username: this.newUsername,
        password: this.newStorePassword,
      })
      .subscribe({
        next: () => {
          this.savingStore.set(false);
          this.saved.set(true);
          this.newStoreName = '';
          this.newOwnerName = '';
          this.newEmail = '';
          this.newMobile = '';
          this.newAddress = '';
          this.newUsername = '';
          this.newStorePassword = '';
          this.loadMyStores();
        },
        error: (error) => {
          this.savingStore.set(false);
          this.errors.set(fieldErrors(error));
          this.error.set(errorMessage(error));
        },
      });
  }

  protected switchTo(storeId: number): void {
    this.error.set('');
    this.api.switchStore(storeId).subscribe({
      next: (response) => {
        this.auth.updateSession(response.token, response.store);
        this.loadProfile();
        this.loadHelpers();
        this.loadMyStores();
        void this.router.navigate(['/store/dashboard']);
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected mismatch(): boolean {
    return this.confirmPassword.length > 0 && this.newPassword !== this.confirmPassword;
  }

  protected saveProfile(): void {
    this.error.set('');
    this.saved.set(false);
    this.errors.set({});
    this.saving.set(true);
    this.api
      .updateMe({
        store_name: this.storeName,
        owner_name: this.ownerName,
        email: this.email,
        mobile: this.mobile,
        address: this.address,
        receipt_header: this.receiptHeader,
        default_low_stock_level: this.defaultLowStock ?? 0,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.set(true);
        },
        error: (error) => {
          this.saving.set(false);
          this.errors.set(fieldErrors(error));
          this.error.set(errorMessage(error));
        },
      });
  }

  protected savePassword(): void {
    this.error.set('');
    this.saved.set(false);
    this.errors.set({});
    this.savingPassword.set(true);
    this.api.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: (response) => {
        this.savingPassword.set(false);
        this.saved.set(true);
        this.auth.updateSession(response.token, response.store);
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
    this.auth.signOut();
  }

  protected readonly subscriptionStatusLabelFn = subscriptionStatusLabel;
  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly subscriptionStatusToneFn = subscriptionStatusTone;
}
