import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, fieldErrors, formatDate, peso, todayIso } from '../../../core/helpers';
import { FieldErrors, Product, Purchase, Supplier } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

interface PurchaseLine {
  productId: number | null;
  quantity: number | null;
  unitCost: number | null;
}

@Component({
  selector: 'app-suppliers',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <h1>Suppliers</h1>
      <p>{{ total() }} supplier{{ total() === 1 ? '' : 's' }}</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="stack">
      @if (selected(); as detail) {
        <button class="btn btn-small" type="button" (click)="closeDetail()">← All suppliers</button>
        <section class="card" aria-label="Supplier">
          <div class="row-between">
            <h2>{{ detail.name }}</h2>
            @if (!detail.is_active) {
              <span class="pill">Inactive</span>
            }
          </div>
          @if (detail.contact) {
            <p class="muted">{{ detail.contact }}</p>
          }
          @if (detail.address) {
            <p>{{ detail.address }}</p>
          }
          @if (detail.note) {
            <p>{{ detail.note }}</p>
          }
        </section>

        <section class="card" aria-label="Purchase history">
          <h2>Purchase history</h2>
          @if (purchases().length === 0) {
            <p class="muted">No purchases from this supplier yet.</p>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (purchase of purchases(); track purchase.id) {
                    <tr>
                      <td class="nowrap">{{ formatDateFn(purchase.purchased_on) }}</td>
                      <td>{{ purchase.item_count }}</td>
                      <td class="amount">{{ pesoFn(purchase.total) }}</td>
                      <td><app-row-menu [label]="'Actions for purchase on ' + purchase.purchased_on" [items]="purchaseMenu(purchase)"></app-row-menu></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        @if (viewingPurchase(); as purchase) {
          <section class="card" aria-label="Purchase">
            <h2>Purchase · {{ formatDateFn(purchase.purchased_on) }}</h2>
            @if (purchase.note) {
              <p>{{ purchase.note }}</p>
            }
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Unit cost</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (item of purchase.items ?? []; track item.id) {
                    <tr>
                      <td>{{ item.product_name }}</td>
                      <td>{{ item.quantity }} {{ item.unit }}</td>
                      <td class="amount">{{ pesoFn(item.unit_cost) }}</td>
                      <td class="amount">{{ pesoFn(item.line_total) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p style="margin-top: 8px;"><strong>Total: <span class="amount">{{ pesoFn(purchase.total) }}</span></strong></p>
          </section>
        }
      } @else {
        <section class="card" aria-label="Find suppliers">
          <div class="row">
            <div class="field" style="flex: 1 1 200px; margin-bottom: 0;">
              <label for="search">Search</label>
              <input id="search" type="search" name="search" [(ngModel)]="search" (ngModelChange)="onFilter()" placeholder="Name or contact" />
            </div>
            <label class="check-row" style="margin-bottom: 0;">
              <input type="checkbox" name="show_inactive" [(ngModel)]="showInactive" (ngModelChange)="onFilter()" />
              Show inactive
            </label>
          </div>
        </section>

        @if (editing() !== null) {
          <section class="card" aria-label="Supplier form">
            <h2>{{ editing() === 'new' ? 'Add supplier' : 'Edit supplier' }}</h2>
            <form (ngSubmit)="save()" novalidate>
              <div class="field">
                <label for="name">Supplier name</label>
                <input id="name" type="text" name="name" [(ngModel)]="formName" required />
                @if (formErrors()['name']) {
                  <span class="field-error">{{ formErrors()['name'] }}</span>
                }
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="contact">Contact (optional)</label>
                  <input id="contact" type="text" name="contact" [(ngModel)]="formContact" />
                </div>
                <div class="field">
                  <label for="address">Address (optional)</label>
                  <input id="address" type="text" name="address" [(ngModel)]="formAddress" />
                </div>
              </div>
              <div class="field">
                <label for="note">Note (optional)</label>
                <input id="note" type="text" name="note" [(ngModel)]="formNote" />
              </div>
              <div class="row">
                <button class="btn btn-primary" type="submit" [disabled]="saving()">{{ editing() === 'new' ? 'Add supplier' : 'Save changes' }}</button>
                <button class="btn" type="button" (click)="cancelEdit()">Cancel</button>
              </div>
            </form>
          </section>
        } @else {
          <div class="row">
            <button class="btn btn-primary" type="button" (click)="startAdd()">Add supplier</button>
          </div>
        }

        @if (loading()) {
          <p>Loading…</p>
        } @else if (suppliers().length === 0) {
          <div class="empty">
            <p><strong>No suppliers found.</strong></p>
            <p>Add a supplier to record restock purchases.</p>
          </div>
        } @else {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th>Purchases</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (supplier of suppliers(); track supplier.id) {
                  <tr>
                    <td>
                      <strong>{{ supplier.name }}</strong>
                      @if (!supplier.is_active) {
                        <span class="pill">Inactive</span>
                      }
                    </td>
                    <td>{{ supplier.contact ?? '—' }}</td>
                    <td>{{ supplier.purchase_count ?? 0 }}</td>
                    <td class="nowrap">
                      <app-row-menu [label]="'Actions for ' + supplier.name" [items]="supplierMenu(supplier)"></app-row-menu>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (total() > suppliers().length) {
            <div class="row">
              <button class="btn" type="button" (click)="loadMore()" [disabled]="loadingMore()">Load more</button>
              <span class="muted">Showing {{ suppliers().length }} of {{ total() }}</span>
            </div>
          }
        }

        <section class="card" aria-label="Restock purchase">
          <h2>Restock purchase</h2>
          <form (ngSubmit)="savePurchase()" novalidate>
            <div class="grid-2">
              <div class="field">
                <label for="purchase-supplier">Supplier (optional)</label>
                <app-dropdown name="purchase-supplier" inputId="purchase-supplier" ariaLabel="Supplier" [options]="supplierOptions()" [(ngModel)]="purchaseSupplierId"></app-dropdown>
              </div>
              <div class="field">
                <label for="purchase-date">Date</label>
                <input id="purchase-date" type="date" name="purchase-date" [(ngModel)]="purchaseDate" required />
              </div>
            </div>
            <div class="field">
              <label for="purchase-note">Note (optional)</label>
              <input id="purchase-note" type="text" name="purchase-note" [(ngModel)]="purchaseNote" />
            </div>
            @for (line of lines; track $index) {
              <div class="grid-3">
                <div class="field">
                  <label [for]="'line-product-' + $index">Product</label>
                  <app-dropdown [ngModelOptions]="{ standalone: true }" [inputId]="'line-product-' + $index" ariaLabel="Product" [options]="productOptions()" [(ngModel)]="line.productId"></app-dropdown>
                </div>
                <div class="field">
                  <label [for]="'line-qty-' + $index">Quantity</label>
                  <input [id]="'line-qty-' + $index" type="number" [name]="'line-qty-' + $index" [(ngModel)]="line.quantity" min="1" step="1" required />
                </div>
                <div class="field">
                  <label [for]="'line-cost-' + $index">Unit cost</label>
                  <input [id]="'line-cost-' + $index" type="number" [name]="'line-cost-' + $index" [(ngModel)]="line.unitCost" min="0" step="0.01" required />
                </div>
              </div>
              @if (lines.length > 1) {
                <button class="link-btn" type="button" (click)="removeLine($index)">Remove line</button>
              }
            }
            <div class="row">
              <button class="btn" type="button" (click)="addLine()">Add line</button>
              <span><strong>Total: <span class="amount">{{ pesoFn(purchaseTotal()) }}</span></strong></span>
            </div>
            <div class="row" style="margin-top: 12px;">
              <button class="btn btn-primary" type="submit" [disabled]="savingPurchase() || !purchaseReady()">Save purchase</button>
            </div>
          </form>
        </section>

        <section class="card" aria-label="Recent purchases">
          <h2>Recent purchases</h2>
          @if (recentPurchases().length === 0) {
            <p class="muted">No purchases yet.</p>
          } @else {
            <div class="list">
              @for (purchase of recentPurchases(); track purchase.id) {
                <div class="list-item">
                  <span class="title amount">{{ pesoFn(purchase.total) }} · {{ purchase.supplier_name ?? 'No supplier' }}</span>
                  <span class="muted">{{ formatDateFn(purchase.purchased_on) }} · {{ purchase.item_count }} item{{ purchase.item_count === 1 ? '' : 's' }}</span>
                </div>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class SuppliersComponent {
  private readonly api = inject(StoreApiService);

  protected readonly suppliers = signal<Supplier[]>([]);
  protected readonly products = signal<Product[]>([]);
  protected readonly selected = signal<Supplier | null>(null);
  protected readonly purchases = signal<Purchase[]>([]);
  protected readonly viewingPurchase = signal<Purchase | null>(null);
  protected readonly recentPurchases = signal<Purchase[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly saving = signal(false);
  protected readonly savingPurchase = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly formErrors = signal<FieldErrors>({});
  protected readonly editing = signal<Supplier | 'new' | null>(null);

  protected search = '';
  protected showInactive = false;
  protected page = 1;
  protected readonly pageSize = 20;

  protected formName = '';
  protected formContact = '';
  protected formAddress = '';
  protected formNote = '';

  protected purchaseSupplierId: number | null = null;

  protected supplierOptions(): DropdownOption[] {
    return [
      { value: null, label: 'No supplier' },
      ...this.suppliers().map((supplier) => ({ value: supplier.id, label: supplier.name })),
    ];
  }

  protected productOptions(): DropdownOption[] {
    return [
      { value: null, label: 'Choose a product' },
      ...this.products().map((product) => ({
        value: product.id,
        label: product.name,
        meta: `${product.stock} ${product.unit}`,
      })),
    ];
  }
  protected purchaseDate = todayIso();
  protected purchaseNote = '';
  protected lines: PurchaseLine[] = [{ productId: null, quantity: null, unitCost: null }];

  constructor() {
    this.refresh();
    this.loadProducts();
    this.loadRecentPurchases();
  }

  protected onFilter(): void {
    this.page = 1;
    this.refresh();
  }

  protected refresh(): void {
    this.api
      .listSuppliers({ search: this.search, include_inactive: this.showInactive ? 'true' : '', page: this.page, page_size: this.pageSize })
      .subscribe({
        next: (response) => {
          this.suppliers.set(this.page === 1 ? response.items : [...this.suppliers(), ...response.items]);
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

  protected loadProducts(): void {
    this.api.listProducts({ page: 1, page_size: 100 }).subscribe({
      next: (response) => this.products.set(response.items),
      error: () => undefined,
    });
  }

  protected loadRecentPurchases(): void {
    this.api.listPurchases({ page: 1, page_size: 10 }).subscribe({
      next: (response) => this.recentPurchases.set(response.items),
      error: () => undefined,
    });
  }

  protected openSupplier(id: number): void {
    this.api.getSupplier(id).subscribe({
      next: (response) => {
        this.selected.set(response.supplier);
        this.purchases.set(response.purchases);
        this.viewingPurchase.set(null);
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected closeDetail(): void {
    this.selected.set(null);
    this.viewingPurchase.set(null);
    this.page = 1;
    this.refresh();
  }

  protected openPurchase(id: number): void {
    this.api.getPurchase(id).subscribe({
      next: (response) => this.viewingPurchase.set(response.purchase),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected startAdd(): void {
    this.formErrors.set({});
    this.formName = '';
    this.formContact = '';
    this.formAddress = '';
    this.formNote = '';
    this.editing.set('new');
  }

  protected supplierMenu(supplier: Supplier): RowMenuItem[] {
    return [
      { label: 'View', onSelect: () => this.openSupplier(supplier.id) },
      { label: 'Edit', onSelect: () => this.startEdit(supplier) },
      { label: 'Delete', danger: true, onSelect: () => this.remove(supplier) },
    ];
  }

  protected purchaseMenu(purchase: Purchase): RowMenuItem[] {
    return [{ label: 'View', onSelect: () => this.openPurchase(purchase.id) }];
  }

  protected startEdit(supplier: Supplier): void {
    this.formErrors.set({});
    this.formName = supplier.name;
    this.formContact = supplier.contact ?? '';
    this.formAddress = supplier.address;
    this.formNote = supplier.note;
    this.editing.set(supplier);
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
    const body: Record<string, unknown> = { name: this.formName, contact: this.formContact, address: this.formAddress, note: this.formNote };
    const request = editing === 'new' ? this.api.createSupplier(body) : this.api.updateSupplier(editing.id, body);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(null);
        this.notice.set(editing === 'new' ? 'Supplier added.' : 'Supplier updated.');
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

  protected remove(supplier: Supplier): void {
    if (!window.confirm(`Delete ${supplier.name}? A supplier with purchases is deactivated instead of deleted.`)) return;
    this.error.set('');
    this.notice.set('');
    this.api.deleteSupplier(supplier.id).subscribe({
      next: (response) => {
        this.notice.set(response.message);
        this.page = 1;
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected addLine(): void {
    this.lines = [...this.lines, { productId: null, quantity: null, unitCost: null }];
  }

  protected removeLine(index: number): void {
    this.lines = this.lines.filter((_, i) => i !== index);
  }

  protected purchaseTotal(): number {
    return this.lines.reduce((sum, line) => sum + (line.productId === null || !line.quantity || line.unitCost === null ? 0 : line.quantity * line.unitCost), 0);
  }

  protected purchaseReady(): boolean {
    return this.lines.some((line) => line.productId !== null && line.quantity !== null && line.quantity > 0 && line.unitCost !== null && line.unitCost >= 0);
  }

  protected savePurchase(): void {
    const items = this.lines
      .filter((line) => line.productId !== null && line.quantity !== null && line.unitCost !== null)
      .map((line) => ({ product_id: line.productId, quantity: line.quantity, unit_cost: line.unitCost }));
    if (items.length === 0) {
      this.error.set('Add at least one item to the purchase.');
      return;
    }
    this.error.set('');
    this.notice.set('');
    this.savingPurchase.set(true);
    this.api
      .createPurchase({ supplier_id: this.purchaseSupplierId, purchased_on: this.purchaseDate, note: this.purchaseNote, items })
      .subscribe({
        next: (response) => {
          this.savingPurchase.set(false);
          this.notice.set(`Purchase saved. Total ${peso(response.purchase.total)}. Stock and costs were updated.`);
          this.lines = [{ productId: null, quantity: null, unitCost: null }];
          this.purchaseNote = '';
          this.loadProducts();
          this.loadRecentPurchases();
          this.page = 1;
          this.refresh();
        },
        error: (error) => {
          this.savingPurchase.set(false);
          this.error.set(errorMessage(error));
        },
      });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
}
