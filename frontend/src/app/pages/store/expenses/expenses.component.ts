import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, fieldErrors, formatDate, peso, todayIso } from '../../../core/helpers';
import { Expense, FieldErrors } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-expenses',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <h1>Expenses</h1>
      <p>This month: <strong class="amount">{{ pesoFn(monthTotal()) }}</strong></p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="stack">
      <section class="card" aria-label="Find expenses">
        <div class="row">
          <div class="field" style="flex: 1 1 160px; margin-bottom: 0;">
            <label for="category-filter">Category</label>
            <app-dropdown name="category-filter" inputId="category-filter" ariaLabel="Category" [options]="categoryOptions()" [(ngModel)]="filterCategory" (ngModelChange)="onFilter()"></app-dropdown>
          </div>
          <div class="field" style="flex: 1 1 140px; margin-bottom: 0;">
            <label for="from">From</label>
            <input id="from" type="date" name="from" [(ngModel)]="filterFrom" (ngModelChange)="onFilter()" />
          </div>
          <div class="field" style="flex: 1 1 140px; margin-bottom: 0;">
            <label for="to">To</label>
            <input id="to" type="date" name="to" [(ngModel)]="filterTo" (ngModelChange)="onFilter()" />
          </div>
        </div>
        @if (filterFrom || filterTo || filterCategory) {
          <p style="margin-top: 8px;">Filtered total: <strong class="amount">{{ pesoFn(filteredTotal()) }}</strong></p>
        }
      </section>

      @if (editing() !== null) {
        <section class="card" aria-label="Expense form">
          <h2>{{ editing() === 'new' ? 'Add expense' : 'Edit expense' }}</h2>
          <form (ngSubmit)="save()" novalidate>
            <div class="grid-2">
              <div class="field">
                <label for="category">Category</label>
                <input id="category" type="text" name="category" [(ngModel)]="formCategory" required />
                @if (formErrors()['category']) {
                  <span class="field-error">{{ formErrors()['category'] }}</span>
                }
              </div>
              <div class="field">
                <label for="amount">Amount</label>
                <input id="amount" type="number" name="amount" [(ngModel)]="formAmount" min="0.01" step="0.01" required />
                @if (formErrors()['amount']) {
                  <span class="field-error">{{ formErrors()['amount'] }}</span>
                }
              </div>
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="expense-date">Date</label>
                <input id="expense-date" type="date" name="expense-date" [(ngModel)]="formDate" required />
              </div>
              <div class="field">
                <label for="note">Note (optional)</label>
                <input id="note" type="text" name="note" [(ngModel)]="formNote" />
              </div>
            </div>
            <div class="row">
              <button class="btn btn-primary" type="submit" [disabled]="saving()">{{ editing() === 'new' ? 'Add expense' : 'Save changes' }}</button>
              <button class="btn" type="button" (click)="cancelEdit()">Cancel</button>
            </div>
          </form>
        </section>
      } @else {
        <div class="row">
          <button class="btn btn-primary" type="button" (click)="startAdd()">Add expense</button>
        </div>
      }

      @if (loading()) {
        <p>Loading…</p>
      } @else if (expenses().length === 0) {
        <div class="empty">
          <p><strong>No expenses found.</strong></p>
          <p>Add an expense to track it here.</p>
        </div>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Note</th>
                <th>Amount</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (expense of expenses(); track expense.id) {
                <tr>
                  <td class="nowrap">{{ formatDateFn(expense.expense_date) }}</td>
                  <td><strong>{{ expense.category }}</strong></td>
                  <td>{{ expense.note || '—' }}</td>
                  <td class="amount">{{ pesoFn(expense.amount) }}</td>
                  <td class="nowrap">
                    <app-row-menu [label]="'Actions for ' + expense.category + ' expense'" [items]="expenseMenu(expense)"></app-row-menu>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (total() > expenses().length) {
          <div class="row">
            <button class="btn" type="button" (click)="loadMore()" [disabled]="loadingMore()">Load more</button>
            <span class="muted">Showing {{ expenses().length }} of {{ total() }}</span>
          </div>
        }
      }
    </div>
  `,
})
export class ExpensesComponent {
  private readonly api = inject(StoreApiService);

  protected readonly expenses = signal<Expense[]>([]);
  protected readonly categories = signal<string[]>([]);
  protected readonly monthTotal = signal('0.00');
  protected readonly filteredTotal = signal('0.00');
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly formErrors = signal<FieldErrors>({});
  protected readonly editing = signal<Expense | 'new' | null>(null);

  protected filterCategory = '';

  protected categoryOptions(): DropdownOption[] {
    return [
      { value: '', label: 'All categories' },
      ...this.categories().map((item) => ({ value: item, label: item })),
    ];
  }
  protected filterFrom = '';
  protected filterTo = '';
  protected page = 1;
  protected readonly pageSize = 20;

  protected formCategory = '';
  protected formAmount: number | null = null;
  protected formDate = todayIso();
  protected formNote = '';

  constructor() {
    this.refresh();
  }

  protected onFilter(): void {
    this.page = 1;
    this.refresh();
  }

  protected refresh(): void {
    this.api
      .listExpenses({ category: this.filterCategory, from: this.filterFrom, to: this.filterTo, page: this.page, page_size: this.pageSize })
      .subscribe({
        next: (response) => {
          this.expenses.set(this.page === 1 ? response.items : [...this.expenses(), ...response.items]);
          this.categories.set(response.categories);
          this.total.set(response.total);
          this.monthTotal.set(response.month_total);
          this.filteredTotal.set(response.filtered_total);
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

  protected startAdd(): void {
    this.formErrors.set({});
    this.formCategory = '';
    this.formAmount = null;
    this.formDate = todayIso();
    this.formNote = '';
    this.editing.set('new');
  }

  protected expenseMenu(expense: Expense): RowMenuItem[] {
    return [
      { label: 'Edit', onSelect: () => this.startEdit(expense) },
      { label: 'Delete', danger: true, onSelect: () => this.remove(expense) },
    ];
  }

  protected startEdit(expense: Expense): void {
    this.formErrors.set({});
    this.formCategory = expense.category;
    this.formAmount = Number(expense.amount);
    this.formDate = expense.expense_date;
    this.formNote = expense.note;
    this.editing.set(expense);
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
    const body: Record<string, unknown> = {
      category: this.formCategory,
      amount: this.formAmount,
      expense_date: this.formDate,
      note: this.formNote,
    };
    const request = editing === 'new' ? this.api.createExpense(body) : this.api.updateExpense(editing.id, body);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(null);
        this.notice.set(editing === 'new' ? 'Expense added.' : 'Expense updated.');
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

  protected remove(expense: Expense): void {
    if (!window.confirm(`Delete this ${expense.category} expense of ${peso(expense.amount)}?`)) return;
    this.error.set('');
    this.notice.set('');
    this.api.deleteExpense(expense.id).subscribe({
      next: (response) => {
        this.notice.set(response.message);
        this.page = 1;
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
}
