import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, fieldErrors, formatDate, formatDateTime, paymentMethodLabel, peso, todayIso } from '../../../core/helpers';
import { Customer, FieldErrors, LedgerEntry } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-utang',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <h1>Utang</h1>
      <p>Total owed: <strong class="amount">{{ pesoFn(summaryTotal()) }}</strong> · {{ summaryCount() }} customer{{ summaryCount() === 1 ? '' : 's' }} owing</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="stack">
      @if (selected(); as detail) {
        <button class="btn btn-small" type="button" (click)="closeDetail()">← All customers</button>
        <div class="utang-layout">
          <section class="card utang-list" aria-label="Customers">
            <h2>Customers</h2>
            @if (customers().length === 0) {
              <p class="muted">No customers found.</p>
            } @else {
              <div class="list">
                @for (customer of customers(); track customer.id) {
                  <button class="utang-list-item {{ customer.id === detail.id ? 'active' : '' }}" type="button" (click)="openCustomer(customer.id)">
                    <span class="title">{{ customer.name }}</span>
                    <span class="amount">{{ pesoFn(customer.balance) }}</span>
                  </button>
                }
              </div>
            }
          </section>
          <div class="stack">
        <section class="card" aria-label="Customer">
          <div class="row-between">
            <h2>{{ detail.name }}</h2>
            @if (!detail.is_active) {
              <span class="pill">Inactive</span>
            }
          </div>
          @if (detail.mobile) {
            <p class="muted">{{ detail.mobile }}</p>
          }
          @if (detail.note) {
            <p>{{ detail.note }}</p>
          }
          <div class="grid-2">
            <div class="stat">
              <div class="label">Balance</div>
              <div class="value amount">{{ pesoFn(detail.balance) }}</div>
            </div>
          </div>
        </section>

        @if (detail.is_active && hasBalance(detail)) {
          <section class="card" aria-label="Record payment">
            <h2>Record payment</h2>
            <form (ngSubmit)="recordPayment()" novalidate>
              <div class="grid-2">
                <div class="field">
                  <label for="pay-amount">Amount</label>
                  <input id="pay-amount" type="number" name="pay-amount" [(ngModel)]="payAmount" min="0.01" step="0.01" required />
                  @if (formErrors()['amount']) {
                    <span class="field-error">{{ formErrors()['amount'] }}</span>
                  }
                </div>
                <div class="field">
                  <label for="pay-method">Payment method</label>
                  <app-dropdown name="pay-method" inputId="pay-method" ariaLabel="Payment method" [options]="payMethodOptions" [(ngModel)]="payMethod"></app-dropdown>
                </div>
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="pay-date">Date paid</label>
                  <input id="pay-date" type="date" name="pay-date" [(ngModel)]="payDate" required />
                </div>
                <div class="field">
                  <label for="pay-note">Note (optional)</label>
                  <input id="pay-note" type="text" name="pay-note" [(ngModel)]="payNote" />
                </div>
              </div>
              <div class="row">
                <button class="btn btn-primary" type="submit" [disabled]="paying() || !payAmount">Record payment</button>
                <button class="btn" type="button" (click)="payInFull(detail)">Pay in full · {{ pesoFn(detail.balance) }}</button>
              </div>
            </form>
          </section>
        }

        <section class="card" aria-label="Ledger">
          <h2>Ledger</h2>
          @if (ledger().length === 0) {
            <p class="muted">No utang sales or payments yet.</p>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Item</th>
                    <th>Amount</th>
                    <th>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  @for (entry of ledger(); track entry.kind + '-' + entry.id) {
                    <tr>
                      <td class="nowrap">{{ entry.kind === 'sale' ? formatDateTimeFn(entry.date) : formatDateFn(entry.date) }}</td>
                      <td>
                        {{ entry.kind === 'sale' ? 'Utang sale' : 'Payment · ' + paymentMethodLabelFn(entry.payment_method) }}
                        @if (entry.status === 'voided') {
                          <span class="pill red">Voided</span>
                        }
                        @if (entry.note) {
                          <span class="muted">{{ entry.note }}</span>
                        }
                      </td>
                      <td class="amount">{{ entry.kind === 'sale' ? '+' : '−' }}{{ pesoFn(entry.amount) }}</td>
                      <td class="amount">{{ pesoFn(entry.balance_after) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
          </div>
        </div>
      } @else {
        <section class="card" aria-label="Find customers">
          <div class="row">
            <div class="field" style="flex: 1 1 200px; margin-bottom: 0;">
              <label for="search">Search</label>
              <input id="search" type="search" name="search" [(ngModel)]="search" (ngModelChange)="onFilter()" placeholder="Name or mobile" />
            </div>
            <label class="check-row" style="margin-bottom: 0;">
              <input type="checkbox" name="show_inactive" [(ngModel)]="showInactive" (ngModelChange)="onFilter()" />
              Show inactive
            </label>
          </div>
        </section>

        @if (editing() !== null) {
          <section class="card" aria-label="Customer form">
            <h2>{{ editing() === 'new' ? 'Add customer' : 'Edit customer' }}</h2>
            <form (ngSubmit)="save()" novalidate>
              <div class="field">
                <label for="name">Customer name</label>
                <input id="name" type="text" name="name" [(ngModel)]="formName" required />
                @if (formErrors()['name']) {
                  <span class="field-error">{{ formErrors()['name'] }}</span>
                }
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="mobile">Mobile number (optional)</label>
                  <input id="mobile" type="tel" name="mobile" [(ngModel)]="formMobile" />
                </div>
                <div class="field">
                  <label for="note">Note (optional)</label>
                  <input id="note" type="text" name="note" [(ngModel)]="formNote" />
                </div>
              </div>
              <div class="row">
                <button class="btn btn-primary" type="submit" [disabled]="saving()">{{ editing() === 'new' ? 'Add customer' : 'Save changes' }}</button>
                <button class="btn" type="button" (click)="cancelEdit()">Cancel</button>
              </div>
            </form>
          </section>
        } @else {
          <div class="row">
            <button class="btn btn-primary" type="button" (click)="startAdd()">Add customer</button>
          </div>
        }

        @if (loading()) {
          <p>Loading…</p>
        } @else if (customers().length === 0) {
          <div class="empty">
            <p><strong>No customers found.</strong></p>
            <p>Add a customer to record utang sales.</p>
          </div>
        } @else {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Mobile</th>
                  <th>Balance</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (customer of customers(); track customer.id) {
                  <tr>
                    <td>
                      <strong>{{ customer.name }}</strong>
                      @if (!customer.is_active) {
                        <span class="pill">Inactive</span>
                      }
                    </td>
                    <td>{{ customer.mobile ?? '—' }}</td>
                    <td class="amount">{{ pesoFn(customer.balance) }}</td>
                    <td class="nowrap">
                      <app-row-menu [label]="'Actions for ' + customer.name" [items]="customerMenu(customer)"></app-row-menu>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (total() > customers().length) {
            <div class="row">
              <button class="btn" type="button" (click)="loadMore()" [disabled]="loadingMore()">Load more</button>
              <span class="muted">Showing {{ customers().length }} of {{ total() }}</span>
            </div>
          }
        }
      }
    </div>
  `,
})
export class UtangComponent {
  private readonly api = inject(StoreApiService);

  protected readonly customers = signal<Customer[]>([]);
  protected readonly selected = signal<Customer | null>(null);
  protected readonly ledger = signal<LedgerEntry[]>([]);
  protected readonly summaryTotal = signal('0.00');
  protected readonly summaryCount = signal(0);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly saving = signal(false);
  protected readonly paying = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly formErrors = signal<FieldErrors>({});
  protected readonly editing = signal<Customer | 'new' | null>(null);

  protected search = '';
  protected showInactive = false;
  protected page = 1;
  protected readonly pageSize = 20;

  protected formName = '';
  protected formMobile = '';
  protected formNote = '';

  protected payAmount: number | null = null;
  protected readonly payMethodOptions: DropdownOption[] = [
    { value: 'cash', label: 'Cash' },
    { value: 'gcash', label: 'GCash' },
    { value: 'maya', label: 'Maya' },
  ];

  protected payMethod: 'cash' | 'gcash' | 'maya' = 'cash';
  protected payDate = todayIso();
  protected payNote = '';

  constructor() {
    this.refresh();
    this.loadSummary();
  }

  protected onFilter(): void {
    this.page = 1;
    this.refresh();
  }

  protected loadSummary(): void {
    this.api.getUtangSummary().subscribe({
      next: (summary) => {
        this.summaryTotal.set(summary.total_owed);
        this.summaryCount.set(summary.customer_count);
      },
      error: () => undefined,
    });
  }

  protected refresh(): void {
    this.api
      .listCustomers({ search: this.search, include_inactive: this.showInactive ? 'true' : '', page: this.page, page_size: this.pageSize })
      .subscribe({
        next: (response) => {
          this.customers.set(this.page === 1 ? response.items : [...this.customers(), ...response.items]);
          this.total.set(response.total);
          this.loading.set(false);
          this.loadingMore.set(false);
        },
        error: (error) => {
          this.loading.set(false);
          this.loadingMore.set(false);
          this.error.set(errorMessage(error));
        },
      });
  }

  protected loadMore(): void {
    this.page += 1;
    this.loadingMore.set(true);
    this.refresh();
  }

  protected openCustomer(id: number): void {
    this.api.getCustomer(id).subscribe({
      next: (response) => {
        this.selected.set(response.customer);
        this.ledger.set(response.ledger);
        this.payAmount = null;
        this.payNote = '';
        this.payDate = todayIso();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected closeDetail(): void {
    this.selected.set(null);
    this.page = 1;
    this.refresh();
    this.loadSummary();
  }

  protected startAdd(): void {
    this.formErrors.set({});
    this.formName = '';
    this.formMobile = '';
    this.formNote = '';
    this.editing.set('new');
  }

  protected customerMenu(customer: Customer): RowMenuItem[] {
    return [
      { label: 'View', onSelect: () => this.openCustomer(customer.id) },
      { label: 'Edit', onSelect: () => this.startEdit(customer) },
      { label: 'Delete', danger: true, onSelect: () => this.remove(customer) },
    ];
  }

  protected startEdit(customer: Customer): void {
    this.formErrors.set({});
    this.formName = customer.name;
    this.formMobile = customer.mobile ?? '';
    this.formNote = customer.note;
    this.editing.set(customer);
  }

  protected cancelEdit(): void {
    this.editing.set(null);
    this.formErrors.set({});
  }

  protected save(): void {
    const editing = this.editing();
    if (!editing) return;
    this.error.set('');
    this.notice.set('');
    this.saving.set(true);
    const body: Record<string, unknown> = { name: this.formName, mobile: this.formMobile, note: this.formNote };
    const request = editing === 'new' ? this.api.createCustomer(body) : this.api.updateCustomer(editing.id, body);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(null);
        this.notice.set(editing === 'new' ? 'Customer added.' : 'Customer updated.');
        this.page = 1;
        this.refresh();
      },
      error: (error) => {
        this.saving.set(false);
        this.formErrors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected remove(customer: Customer): void {
    if (!window.confirm(`Delete ${customer.name}? A customer with sales or payments is deactivated instead of deleted.`)) return;
    this.error.set('');
    this.notice.set('');
    this.api.deleteCustomer(customer.id).subscribe({
      next: (response) => {
        this.notice.set(response.message);
        this.page = 1;
        this.refresh();
        this.loadSummary();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected recordPayment(): void {
    const detail = this.selected();
    if (!detail || !this.payAmount) return;
    this.error.set('');
    this.notice.set('');
    this.formErrors.set({});
    this.paying.set(true);
    this.api
      .recordUtangPayment(detail.id, {
        amount: this.payAmount,
        payment_method: this.payMethod,
        paid_on: this.payDate,
        note: this.payNote,
      })
      .subscribe({
        next: (response) => {
          this.paying.set(false);
          this.selected.set(response.customer);
          this.notice.set('Payment recorded.');
          this.payAmount = null;
          this.payNote = '';
          this.openCustomer(detail.id);
          this.loadSummary();
        },
        error: (error) => {
          this.paying.set(false);
          this.formErrors.set(fieldErrors(error));
          this.error.set(errorMessage(error));
        },
      });
  }

  protected hasBalance(customer: Customer): boolean {
    return Number(customer.balance ?? 0) > 0;
  }

  protected payInFull(detail: Customer): void {
    this.payAmount = Number(detail.balance ?? 0);
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly formatDateTimeFn = formatDateTime;
  protected readonly paymentMethodLabelFn = paymentMethodLabel;
}
