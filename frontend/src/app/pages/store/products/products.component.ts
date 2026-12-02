import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { errorMessage, fieldErrors, formatDate, formatDateTime, movementReasonLabel, peso, writeErrorMessage } from '../../../core/helpers';
import { FieldErrors, Product, StockMovement } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { HelperApiService } from '../../../core/helper-api.service';
import { StoreAuthService } from '../../../core/store-auth.service';
import { HelperAuthService } from '../../../core/helper-auth.service';
import JsBarcode from 'jsbarcode';
import { BarcodeScanComponent } from '../../../shared/barcode-scan.component';
import { BarcodeComponent, barcodeFormatFor } from '../../../shared/barcode.component';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

type ProductsTab = 'list' | 'adjust' | 'movements';

@Component({
  selector: 'app-products',
  imports: [FormsModule, BarcodeComponent, BarcodeScanComponent, DropdownComponent, RowMenuComponent],
  template: `
    <div class="dash prod-page">
      <div class="dash-top">
        <div class="dash-top-left">
          <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Products</strong></p>
          <h1>Products <span class="prod-amp">&amp;</span> <em>stock</em></h1>
          <p class="dash-sub">{{ subtitle() }}</p>
        </div>
        <div class="dash-actions">
          <div class="dash-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
            <label class="sr-only" for="top-search">Search products</label>
            <input id="top-search" type="search" name="top-search" [(ngModel)]="search" (ngModelChange)="onFilter()" placeholder="Search products, suki, sales…" />
          </div>
          <button class="dash-bell" type="button" (click)="goToAnnouncements()" aria-label="Go to dashboard">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9Z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>
          </button>
          <button class="dash-bell" type="button" (click)="signOut()" aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>
          </button>
        </div>
      </div>

      @if (!isHelper() && editing() === null) {
        <div class="prod-add-row">
          <button class="btn btn-primary" type="button" (click)="startAdd()">+ Add product</button>
        </div>
      }

      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }
      @if (notice()) {
        <div class="success-box" role="status">{{ notice() }}</div>
      }

      @if (showScanner()) {
        <app-barcode-scan (scanned)="onScanned($event)" (closed)="showScanner.set(false)"></app-barcode-scan>
      }

      @if (editing() !== null) {
        <section class="card prod-form" aria-label="Product form">
          <h2>{{ editing() === 'new' ? 'Add product' : 'Edit product' }}</h2>
          <form (ngSubmit)="save()" novalidate>
            <div class="field">
              <label for="name">Product name</label>
              <input id="name" type="text" name="name" [(ngModel)]="formName" required [attr.aria-invalid]="!!formErrors()['name']" />
              @if (formErrors()['name']) {
                <span class="field-error">{{ formErrors()['name'] }}</span>
              }
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="form-category">Category</label>
                <input id="form-category" type="text" name="form-category" [(ngModel)]="formCategory" />
              </div>
              <div class="field">
                <label for="unit">Unit</label>
                <input id="unit" type="text" name="unit" [(ngModel)]="formUnit" required />
              </div>
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="cost">Cost</label>
                <input id="cost" type="number" name="cost" [(ngModel)]="formCost" min="0" step="0.01" required [attr.aria-invalid]="!!formErrors()['cost']" />
                @if (formErrors()['cost']) {
                  <span class="field-error">{{ formErrors()['cost'] }}</span>
                }
              </div>
              <div class="field">
                <label for="price">Selling price</label>
                <input id="price" type="number" name="price" [(ngModel)]="formPrice" min="0.01" step="0.01" required [attr.aria-invalid]="!!formErrors()['price']" />
                @if (formErrors()['price']) {
                  <span class="field-error">{{ formErrors()['price'] }}</span>
                }
              </div>
            </div>
            <div class="grid-2">
              @if (editing() === 'new') {
                <div class="field">
                  <label for="stock">Starting stock</label>
                  <input id="stock" type="number" name="stock" [(ngModel)]="formStock" min="0" step="1" required />
                </div>
              }
              <div class="field">
                <label for="low_stock_level">Low stock level</label>
                <input id="low_stock_level" type="number" name="low_stock_level" [(ngModel)]="formLowStock" min="0" step="1" placeholder="Store default" />
                <span class="hint">Leave blank to use the store default.</span>
              </div>
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="barcode">Barcode (optional)</label>
                <input id="barcode" type="text" name="barcode" [(ngModel)]="formBarcode" [attr.aria-invalid]="!!formErrors()['barcode']" />
                <div class="field-btns">
                  <button class="btn btn-small" type="button" (click)="openFieldScanner()">Scan barcode</button>
                  <button class="btn btn-small" type="button" [disabled]="generatingBarcode()" (click)="generateBarcode()">{{ generatingBarcode() ? 'Generating…' : 'Generate barcode' }}</button>
                </div>
                <span class="hint">Leave blank and a barcode is made for you when you save. A barcode already printed on the pack is better than a generated one.</span>
                @if (formErrors()['barcode']) {
                  <span class="field-error">{{ formErrors()['barcode'] }}</span>
                }
              </div>
              <div class="field">
                <label for="expiry_date">Expiry date (optional)</label>
                <input id="expiry_date" type="date" name="expiry_date" [(ngModel)]="formExpiry" />
              </div>
            </div>
            <div class="row">
              <button class="btn btn-primary" type="submit" [disabled]="saving()">{{ editing() === 'new' ? 'Add product' : 'Save changes' }}</button>
              <button class="btn" type="button" (click)="cancelEdit()">Cancel</button>
            </div>
          </form>
        </section>
      }

      @if (!isHelper()) {
        <div class="prod-tabs" role="tablist" aria-label="Products sections">
          <button class="prod-tab {{ tab === 'list' ? 'active' : '' }}" type="button" role="tab" [attr.aria-selected]="tab === 'list'" (click)="setTab('list')">Products</button>
          <button class="prod-tab {{ tab === 'adjust' ? 'active' : '' }}" type="button" role="tab" [attr.aria-selected]="tab === 'adjust'" (click)="setTab('adjust')">Adjust stock</button>
          <button class="prod-tab {{ tab === 'movements' ? 'active' : '' }}" type="button" role="tab" [attr.aria-selected]="tab === 'movements'" (click)="setTab('movements')">Stock movements</button>
        </div>
      }

      @if (tab === 'list') {
        <div class="prod-filters">
          <div class="dash-search prod-filter-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
            <label class="sr-only" for="search">Search products or barcode</label>
            <input id="search" type="search" name="search" [(ngModel)]="search" (ngModelChange)="onFilter()" placeholder="Search products or barcode…" />
          </div>
          <app-dropdown name="category" inputId="category" variant="pill" ariaLabel="Category" [options]="categoryOptions()" [(ngModel)]="category" (ngModelChange)="onFilter()"></app-dropdown>
          @if (!isHelper()) {
            <button class="prod-pill-btn" type="button" (click)="setTab('adjust')">Restock</button>
          }
          <button class="prod-pill-btn {{ lowStockOnly ? 'active' : '' }}" type="button" [attr.aria-pressed]="lowStockOnly" (click)="toggleLowStock()">Low stock</button>
          <button class="prod-pill-btn" type="button" (click)="openLookupScanner()">Scan barcode</button>
          <span class="prod-showing">Showing {{ products().length }} of {{ total() }}</span>
        </div>

        @if (loading()) {
          <p>Loading…</p>
        } @else if (products().length === 0) {
          <div class="empty">
            <p><strong>No products found.</strong></p>
            <p>Add a product to get started.</p>
            @if (!isHelper()) {
              <button class="btn btn-primary" type="button" (click)="startAdd()">Add product</button>
            }
          </div>
        } @else {
          <div class="table-wrap prod-table-wrap">
            <table class="prod-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Cost</th>
                  <th>Price</th>
                  <th>Margin</th>
                  <th class="prod-stock">Stock</th>
                  <th>Status</th>
                  <th><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (product of products(); track product.id) {
                  <tr>
                    <td>
                      <div class="prod-cell">
                        <span class="prod-avatar" aria-hidden="true">{{ initial(product) }}</span>
                        <span class="prod-cell-text">
                          <strong>{{ product.name }}</strong>
                          <span class="muted prod-barcode">{{ product.barcode ? product.barcode : 'No barcode' }}</span>
                        </span>
                      </div>
                    </td>
                    <td>{{ product.category ? product.category : '—' }}</td>
                    <td class="amount">{{ pesoFn(product.cost) }}</td>
                    <td class="amount"><strong>{{ pesoFn(product.price) }}</strong></td>
                    <td><span class="prod-margin {{ marginTone(product) }}">{{ marginLabel(product) }}</span></td>
                    <td class="prod-stock">{{ product.stock }}</td>
                    <td>
                      <span class="prod-status {{ statusTone(product) }}">{{ statusLabel(product) }}</span>
                      @if (product.is_expired) {
                        <span class="pill red">Expired</span>
                      } @else if (product.is_near_expiry) {
                        <span class="pill amber">Near expiry</span>
                      }
                    </td>
                    <td class="nowrap prod-actions">
                      @if (!isHelper()) {
                        <app-row-menu [label]="'Actions for ' + product.name" [items]="productMenu(product)"></app-row-menu>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (total() > products().length) {
            <div class="row prod-more">
              <button class="btn" type="button" (click)="loadMore()" [disabled]="loadingMore()">Load more</button>
              <span class="muted">Showing {{ products().length }} of {{ total() }}</span>
            </div>
          }
        }
      } @else if (tab === 'adjust') {
        <section class="card prod-panel" aria-label="Adjust stock">
          <h2>Adjust stock</h2>
          <form (ngSubmit)="adjust()" novalidate>
            <div class="field">
              <label for="adjust-product">Product</label>
              <app-dropdown name="adjust-product" inputId="adjust-product" ariaLabel="Product" [options]="adjustProductOptions()" [(ngModel)]="adjustProductId"></app-dropdown>
            </div>
            <div class="grid-2">
              <div class="field">
                <label for="delta">Change (+ restock, − damaged or expired)</label>
                <input id="delta" type="number" name="delta" [(ngModel)]="adjustDelta" step="1" required />
              </div>
              <div class="field">
                <label for="adjust-reason">Reason</label>
                <app-dropdown name="adjust-reason" inputId="adjust-reason" ariaLabel="Reason" [options]="reasonOptions" [(ngModel)]="adjustReason"></app-dropdown>
              </div>
            </div>
            <div class="field">
              <label for="adjust-note">Note (optional)</label>
              <input id="adjust-note" type="text" name="adjust-note" [(ngModel)]="adjustNote" />
            </div>
            <button class="btn btn-primary" type="submit" [disabled]="adjusting() || adjustProductId === null || !adjustDelta">Save adjustment</button>
          </form>
        </section>
      } @else if (tab === 'movements') {
        <section class="card prod-panel" aria-label="Stock movements">
          <h2>Stock movements</h2>
          @if (movements().length === 0) {
            <p class="muted">No stock movements yet.</p>
          } @else {
            <div class="list">
              @for (movement of movements(); track movement.id) {
                <div class="list-item">
                  <span class="title">{{ movement.product_name }} · {{ movement.change > 0 ? '+' : '' }}{{ movement.change }} ({{ movement.stock_after }} left)</span>
                  <span>{{ movementReasonLabelFn(movement.reason) }}@if (movement.note) {
                    <span> · {{ movement.note }}</span>
                  }</span>
                  <span class="muted">{{ formatDateTimeFn(movement.created_at) }}</span>
                </div>
              }
            </div>
          }
        </section>
      }

      @if (labelProduct(); as labelled) {
        <div class="label-modal" role="dialog" aria-modal="true" aria-label="Barcode label">
          <div class="label-modal-card">
            <p class="label-modal-eyebrow">Barcode label</p>
            <h2>{{ labelled.name }}</h2>
            <p class="label-modal-price">{{ pesoFn(labelled.price) }}</p>
            @if (labelled.barcode) {
              <app-barcode [value]="labelled.barcode"></app-barcode>
              <p class="label-modal-code">{{ labelled.barcode }}</p>
            }
            <label class="label-copies">
              Copies
              <input type="number" name="label-copies" [(ngModel)]="labelCopies" min="1" max="200" step="1" />
            </label>
            <label class="label-copies">
              Labels per sheet
              <input type="number" name="labels-per-sheet" [(ngModel)]="labelsPerSheet" min="1" max="40" step="1" />
            </label>
            <p class="label-hint">20 labels per sheet fills one page, 4 across. More copies than fit on one sheet print on extra sheets.</p>
            <div class="row">
              <button class="btn btn-primary" type="button" (click)="printLabel()">Print label</button>
              <button class="btn" type="button" (click)="closeLabel()">Close</button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class ProductsComponent {
  private readonly api = inject(StoreApiService);
  private readonly helperApi = inject(HelperApiService);
  private readonly storeAuth = inject(StoreAuthService);
  private readonly helperAuth = inject(HelperAuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly products = signal<Product[]>([]);
  protected readonly categories = signal<string[]>([]);
  protected readonly total = signal(0);
  protected readonly lowStockCount = signal(0);
  protected readonly lastRestock = signal<string | null>(null);
  protected readonly movements = signal<StockMovement[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly saving = signal(false);
  protected readonly adjusting = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly formErrors = signal<FieldErrors>({});
  protected readonly editing = signal<Product | 'new' | null>(null);
  protected readonly showScanner = signal(false);
  protected readonly generatingBarcode = signal(false);
  protected readonly labelProduct = signal<Product | null>(null);
  protected labelCopies = 20;
  protected labelsPerSheet = 20;
  protected scanMode: 'lookup' | 'field' = 'lookup';

  protected tab: ProductsTab = 'list';
  protected search = '';
  protected category = '';
  protected lowStockOnly = false;
  protected page = 1;
  protected readonly pageSize = 20;

  protected formName = '';
  protected formCategory = '';
  protected formUnit = 'pc';
  protected formCost: number | null = null;
  protected formPrice: number | null = null;
  protected formStock: number | null = null;
  protected formLowStock: number | null = null;
  protected formBarcode = '';
  protected formExpiry = '';

  protected readonly reasonOptions: DropdownOption[] = [
    { value: 'restock', label: 'Restock' },
    { value: 'adjustment', label: 'Adjustment' },
    { value: 'damaged', label: 'Damaged' },
    { value: 'expired', label: 'Expired' },
  ];

  protected adjustProductId: number | null = null;
  protected adjustDelta: number | null = null;
  protected adjustReason: 'restock' | 'adjustment' | 'damaged' | 'expired' = 'restock';
  protected adjustNote = '';

  constructor() {
    // Arriving from the dashboard search: start filtered on that term.
    const searched = this.route.snapshot.queryParamMap.get('search');
    if (searched) this.search = searched;
    this.refresh();
    this.loadMovements();
    this.loadLastRestock();
    // Arriving from Sell with a scanned barcode that matched nothing:
    // open the matching product for editing, or pre-fill a new one.
    const barcode = this.route.snapshot.queryParamMap.get('barcode');
    if (barcode && !this.isHelper()) {
      this.applyScannedBarcode(barcode);
    }
  }

  protected isHelper(): boolean {
    return this.router.url.startsWith('/helper');
  }

  protected signOut(): void {
    if (this.isHelper()) this.helperAuth.signOut();
    else this.storeAuth.signOut();
  }

  protected goToAnnouncements(): void {
    void this.router.navigate([this.isHelper() ? '/helper/dashboard' : '/store/dashboard']);
  }

  protected setTab(tab: ProductsTab): void {
    this.tab = tab;
  }

  protected toggleLowStock(): void {
    this.lowStockOnly = !this.lowStockOnly;
    this.onFilter();
  }

  protected subtitle(): string {
    const parts = [
      `${this.total()} product${this.total() === 1 ? '' : 's'}`,
      `${this.lowStockCount()} running low`,
    ];
    const restock = this.lastRestock();
    if (restock) parts.push(`last restock ${this.dayMonth(restock)}`);
    return parts.join(' · ');
  }

  protected dayMonth(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value.slice(0, 10);
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', day: 'numeric', month: 'short' }).format(date);
  }

  protected initial(product: Product): string {
    return (product.name ?? '?').trim().charAt(0).toUpperCase() || '?';
  }

  // Margin as a percentage of cost, as on the design: +25% on a
  // ₱20.00 cost sold at ₱25.00. No cost, no percentage.
  protected marginPercent(product: Product): number | null {
    const cost = Number(product.cost);
    if (!(cost > 0)) return null;
    return Math.round(((Number(product.price) - cost) / cost) * 100);
  }

  protected marginLabel(product: Product): string {
    const percent = this.marginPercent(product);
    if (percent === null) return '—';
    return `${percent > 0 ? '+' : ''}${percent}%`;
  }

  protected marginTone(product: Product): string {
    const percent = this.marginPercent(product);
    if (percent === null) return 'is-flat';
    if (percent < 0) return 'is-down';
    if (percent === 0) return 'is-flat';
    return 'is-up';
  }

  protected statusLabel(product: Product): string {
    if (product.is_out_of_stock) return 'Out of stock';
    if (product.is_low_stock) return 'Low stock';
    return 'In stock';
  }

  protected statusTone(product: Product): string {
    if (product.is_out_of_stock) return 'is-out';
    if (product.is_low_stock) return 'is-low';
    return 'is-ok';
  }

  protected openLookupScanner(): void {
    this.scanMode = 'lookup';
    this.showScanner.set(true);
  }

  protected openFieldScanner(): void {
    this.scanMode = 'field';
    this.showScanner.set(true);
  }

  protected onScanned(code: string): void {
    this.showScanner.set(false);
    const barcode = code.trim();
    if (!barcode) return;
    if (this.scanMode === 'field') {
      this.formBarcode = barcode;
      return;
    }
    this.applyScannedBarcode(barcode);
  }

  private applyScannedBarcode(barcode: string): void {
    const list = this.isHelper()
      ? this.helperApi.listProducts({ search: barcode, page: 1, page_size: 100 })
      : this.api.listProducts({ search: barcode, page: 1, page_size: 100 });
    list.subscribe({
      next: (response) => {
        const match = response.items.find((item) => item.barcode === barcode);
        if (this.isHelper()) {
          // Helpers only view products: filter the list to the scanned one.
          this.search = barcode;
          this.onFilter();
          return;
        }
        if (match) {
          this.startEdit(match);
        } else {
          this.startAdd();
          this.formBarcode = barcode;
        }
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected onFilter(): void {
    this.page = 1;
    this.refresh();
  }

  protected refresh(): void {
    const list = this.isHelper()
      ? this.helperApi.listProducts({ search: this.search, category: this.category, low_stock: this.lowStockOnly ? 'true' : '', page: this.page, page_size: this.pageSize })
      : this.api.listProducts({ search: this.search, category: this.category, low_stock: this.lowStockOnly ? 'true' : '', page: this.page, page_size: this.pageSize });
    list
      .subscribe({
        next: (response) => {
          this.products.set(this.page === 1 ? response.items : [...this.products(), ...response.items]);
          this.categories.set(response.categories);
          this.total.set(response.total);
          this.lowStockCount.set(response.low_stock_count ?? 0);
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

  protected loadMovements(): void {
    if (this.isHelper()) return;
    this.api.listMovements({ page: 1, page_size: 10 }).subscribe({
      next: (response) => this.movements.set(response.items),
      error: () => undefined,
    });
  }

  protected loadLastRestock(): void {
    if (this.isHelper()) return;
    this.api.listMovements({ reason: 'restock', page: 1, page_size: 1 }).subscribe({
      next: (response) => this.lastRestock.set(response.items[0]?.created_at ?? null),
      error: () => undefined,
    });
  }

  protected startAdd(): void {
    this.formErrors.set({});
    this.formName = '';
    this.formCategory = '';
    this.formUnit = 'pc';
    this.formCost = null;
    this.formPrice = null;
    this.formStock = null;
    this.formLowStock = null;
    this.formBarcode = '';
    this.formExpiry = '';
    this.tab = 'list';
    this.editing.set('new');
  }

  protected productMenu(product: Product): RowMenuItem[] {
    return [
      { label: 'Barcode label', hidden: !product.barcode, onSelect: () => this.openLabel(product) },
      { label: 'Edit', onSelect: () => this.startEdit(product) },
      { label: 'Delete', danger: true, onSelect: () => this.remove(product) },
    ];
  }

  protected generateBarcode(): void {
    this.generatingBarcode.set(true);
    this.api.newBarcode().subscribe({
      next: (response) => {
        this.formBarcode = response.barcode;
        this.generatingBarcode.set(false);
      },
      error: (error) => {
        this.generatingBarcode.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected openLabel(product: Product): void {
    this.labelCopies = 20;
    this.labelsPerSheet = 20;
    this.labelProduct.set(product);
  }

  protected closeLabel(): void {
    this.labelProduct.set(null);
  }

  protected printLabel(): void {
    const product = this.labelProduct();
    if (!product?.barcode) return;
    const copies = Math.min(200, Math.max(1, Math.floor(this.labelCopies) || 1));
    const perSheet = Math.min(40, Math.max(1, Math.floor(this.labelsPerSheet) || 1));
    // 4 labels across; the row height shrinks as more rows share the
    // page, so the sheet fits both A4 and Letter paper at 8mm margins.
    const columns = 4;
    const rows = Math.ceil(perSheet / columns);
    const dense = rows > 6;
    const rowHeight = Math.max(22, Math.min(54, Math.floor((258 - (rows - 1) * 2) / rows)));
    // Dense sheets get shorter bars and smaller text so name, price
    // and code still fit inside the shorter rows.
    const barHeight = dense ? 28 : 40;
    const barFont = dense ? 8 : 10;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    try {
      JsBarcode(svg, product.barcode, {
        format: barcodeFormatFor(product.barcode),
        width: 1,
        height: barHeight,
        displayValue: true,
        fontSize: barFont,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      JsBarcode(svg, product.barcode, {
        format: 'CODE128',
        width: 1,
        height: barHeight,
        displayValue: true,
        fontSize: barFont,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    }
    const barcodeSvg = new XMLSerializer().serializeToString(svg);
    const escapeHtml = (text: string): string =>
      text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const label = `
      <div class="label">
        <div class="label-name">${escapeHtml(product.name)}</div>
        <div class="label-price">${escapeHtml(peso(Number(product.price)))}</div>
        <div class="label-code">${barcodeSvg}</div>
      </div>`;
    const sheets: string[] = [];
    for (let start = 0; start < copies; start += perSheet) {
      sheets.push(`<div class="sheet${dense ? ' dense' : ''}">${label.repeat(Math.min(perSheet, copies - start))}</div>`);
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      this.error.set('Allow pop-ups for this site to print the label.');
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><title>Barcode labels — ${escapeHtml(product.name)}</title>
      <style>
        @page { margin: 8mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font-family: Arial, sans-serif; color: #000; }
        .sheet { display: grid; grid-template-columns: repeat(${columns}, 1fr); grid-auto-rows: ${rowHeight}mm; gap: 2mm; page-break-after: always; }
        .sheet:last-child { page-break-after: auto; }
        .label { overflow: hidden; padding: 2mm 1mm; text-align: center; }
        .label-name { font-size: 9pt; font-weight: 700; line-height: 1.25; }
        .label-price { font-size: 11pt; font-weight: 700; margin: 0.5mm 0; }
        .sheet.dense .label { padding: 1mm; }
        .sheet.dense .label-name { font-size: 8pt; }
        .sheet.dense .label-price { font-size: 10pt; }
        .label-code svg { width: 100%; height: auto; }
      </style></head><body>${sheets.join('')}
      <script>window.addEventListener('load', () => { window.print(); });<\/script>
      </body></html>`);
    printWindow.document.close();
  }

  protected startEdit(product: Product): void {
    this.formErrors.set({});
    this.formName = product.name;
    this.formCategory = product.category;
    this.formUnit = product.unit;
    this.formCost = Number(product.cost);
    this.formPrice = Number(product.price);
    this.formStock = null;
    this.formLowStock = product.low_stock_level;
    this.formBarcode = product.barcode ?? '';
    this.formExpiry = product.expiry_date ?? '';
    this.tab = 'list';
    this.editing.set(product);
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
      name: this.formName,
      category: this.formCategory,
      cost: this.formCost,
      price: this.formPrice,
      unit: this.formUnit,
      ...(this.formLowStock === null || this.formLowStock === undefined ? {} : { low_stock_level: this.formLowStock }),
      barcode: this.formBarcode,
      expiry_date: this.formExpiry,
    };
    const request =
      editing === 'new'
        ? this.api.createProduct({ ...body, stock: this.formStock ?? 0 })
        : this.api.updateProduct(editing.id, body);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(null);
        this.notice.set(editing === 'new' ? 'Product added.' : 'Product updated.');
        this.page = 1;
        this.refresh();
        this.loadMovements();
      },
      error: (error) => {
        this.saving.set(false);
        this.formErrors.set(fieldErrors(error));
        this.error.set(errorMessage(error));
      },
    });
  }

  protected remove(product: Product): void {
    if (!window.confirm(`Delete ${product.name}? A product that was used in a sale is deactivated instead of deleted.`)) return;
    this.error.set('');
    this.notice.set('');
    this.api.deleteProduct(product.id).subscribe({
      next: (response) => {
        this.notice.set(response.message);
        this.page = 1;
        this.refresh();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected categoryOptions(): DropdownOption[] {
    return [
      { value: '', label: 'All categories' },
      ...this.categories().map((item) => ({ value: item, label: item })),
    ];
  }

  protected adjustProductOptions(): DropdownOption[] {
    return [
      { value: null, label: 'Choose a product' },
      ...this.products().map((product) => ({
        value: product.id,
        label: product.name,
        meta: `${product.stock} ${product.unit}`,
      })),
    ];
  }

  protected adjust(): void {
    if (this.adjustProductId === null || !this.adjustDelta) return;
    this.error.set('');
    this.notice.set('');
    this.adjusting.set(true);
    this.api
      .createAdjustment({ product_id: this.adjustProductId, delta: this.adjustDelta, reason: this.adjustReason, note: this.adjustNote })
      .subscribe({
        next: () => {
          this.adjusting.set(false);
          this.notice.set('Stock updated.');
          this.adjustDelta = null;
          this.adjustNote = '';
          this.page = 1;
          this.refresh();
          this.loadMovements();
          this.loadLastRestock();
        },
        error: (error) => {
          this.adjusting.set(false);
          this.error.set(writeErrorMessage(error));
        },
      });
  }

  protected margin(product: Product): number {
    return Number(product.price) - Number(product.cost);
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly formatDateTimeFn = formatDateTime;
  protected readonly movementReasonLabelFn = movementReasonLabel;
}
