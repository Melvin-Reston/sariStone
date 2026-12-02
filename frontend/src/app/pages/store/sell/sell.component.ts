import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  errorMessage,
  formatDateTime,
  isOfflineError,
  newSaleKey,
  paymentMethodLabel,
  peso,
  saleStatusLabel,
  saleStatusTone,
  writeErrorMessage,
} from '../../../core/helpers';
import { PaymentMethod, Product, Sale, Customer } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { StoreAuthService } from '../../../core/store-auth.service';
import { HelperApiService } from '../../../core/helper-api.service';
import { HelperAuthService } from '../../../core/helper-auth.service';
import { OfflineQueueService } from '../../../core/offline-queue.service';
import { BarcodeScanComponent } from '../../../shared/barcode-scan.component';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';
import { QueuedSale } from '../../../core/offline-queue.service';

interface CartLine {
  product: Product;
  quantity: number;
}

@Component({
  selector: 'app-sell',
  imports: [FormsModule, BarcodeScanComponent, DropdownComponent, RowMenuComponent],
  template: `
    <div class="dash sell-page">
      <div class="dash-top">
        <div class="dash-top-left">
          <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Sell</strong></p>
          <h1>Sell — <em>point of sale</em></h1>
          <p class="dash-sub">Tap a product to add it to the current sale.</p>
        </div>
        <div class="dash-actions">
          @if (view() === 'sell') {
            <div class="dash-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
              <label class="sr-only" for="sell-search">Search products</label>
              <input id="sell-search" type="search" name="sell-search" [(ngModel)]="search" (ngModelChange)="loadProducts()" placeholder="Search products…" />
            </div>
          }
          <button class="dash-bell" type="button" (click)="goToAnnouncements()" aria-label="Go to dashboard">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9Z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>
          </button>
          <button class="dash-bell" type="button" (click)="signOut()" aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>
          </button>
        </div>
      </div>

      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }
      @if (notice()) {
        <div class="success-box" role="status">{{ notice() }}</div>
      }

      @if (view() === 'receipt' && receipt(); as sale) {
        <section class="receipt" aria-label="Receipt">
          <div class="row-between">
            <h2>Receipt</h2>
            <span class="pill {{ saleStatusToneFn(sale.status) }}">{{ saleStatusLabelFn(sale.status) }}</span>
          </div>
          <div class="receipt-row"><span>Store</span><strong>{{ receiptStoreName(sale) }}</strong></div>
          <div class="receipt-row"><span>Sale</span><span>#{{ sale.id }}</span></div>
          @for (line of receiptHeaderLines(sale); track line) {
            <div class="receipt-row"><span>{{ line }}</span><span></span></div>
          }
          @if (sale.customer_name) {
            <div class="receipt-row"><span>Customer</span><strong>{{ sale.customer_name }}</strong></div>
          }
          <div class="receipt-row"><span>Date</span><span>{{ formatDateTimeFn(sale.sold_at) }}</span></div>
          <div class="receipt-row"><span>Payment</span><span>{{ paymentMethodLabelFn(sale.payment_method) }}</span></div>
          @for (item of sale.items ?? []; track item.id) {
            <div class="receipt-row">
              <span>{{ item.product_name }} × {{ item.quantity }} {{ item.unit }}</span>
              <strong class="amount">{{ pesoFn(item.line_total) }}</strong>
            </div>
          }
          <div class="receipt-row"><span>Total</span><strong class="amount">{{ pesoFn(sale.total) }}</strong></div>
          @if (sale.payment_method === 'cash') {
            <div class="receipt-row"><span>Amount paid</span><span class="amount">{{ pesoFn(sale.amount_tendered) }}</span></div>
            <div class="receipt-row"><span>Change</span><strong class="amount">{{ pesoFn(sale.change_due) }}</strong></div>
          }
          @if (sale.status === 'voided' && sale.void_reason) {
            <div class="receipt-row"><span>Void reason</span><span>{{ sale.void_reason }}</span></div>
          }
        </section>
        <div class="row" style="margin-top: 16px;">
          <button class="btn btn-primary btn-block" type="button" (click)="newSale()">New sale</button>
          <button class="btn btn-block print-btn" type="button" (click)="printReceipt()">Print receipt</button>
        </div>
      } @else if (view() === 'history') {
        <div class="stack">
          <div class="row">
            <button class="btn btn-small" type="button" (click)="showSell()">← Back to selling</button>
          </div>
          @if (selected(); as detail) {
            <button class="btn btn-small" type="button" (click)="closeDetail()">← All sales</button>
            <section class="receipt" aria-label="Receipt">
              <div class="row-between">
                <h2>Sale #{{ detail.id }}</h2>
                <span class="pill {{ saleStatusToneFn(detail.status) }}">{{ saleStatusLabelFn(detail.status) }}</span>
              </div>
              <div class="receipt-row"><span>Store</span><strong>{{ receiptStoreName(detail) }}</strong></div>
              <div class="receipt-row"><span>Date</span><span>{{ formatDateTimeFn(detail.sold_at) }}</span></div>
              <div class="receipt-row"><span>Payment</span><span>{{ paymentMethodLabelFn(detail.payment_method) }}</span></div>
              @for (line of receiptHeaderLines(detail); track line) {
                <div class="receipt-row"><span>{{ line }}</span><span></span></div>
              }
              @if (detail.customer_name) {
                <div class="receipt-row"><span>Customer</span><strong>{{ detail.customer_name }}</strong></div>
              }
              @for (item of detail.items ?? []; track item.id) {
                <div class="receipt-row">
                  <span>{{ item.product_name }} × {{ item.quantity }} {{ item.unit }}</span>
                  <strong class="amount">{{ pesoFn(item.line_total) }}</strong>
                </div>
              }
              <div class="receipt-row"><span>Total</span><strong class="amount">{{ pesoFn(detail.total) }}</strong></div>
              @if (detail.payment_method === 'cash') {
                <div class="receipt-row"><span>Amount paid</span><span class="amount">{{ pesoFn(detail.amount_tendered) }}</span></div>
                <div class="receipt-row"><span>Change</span><strong class="amount">{{ pesoFn(detail.change_due) }}</strong></div>
              }
              @if (detail.status === 'voided' && detail.void_reason) {
                <div class="receipt-row"><span>Void reason</span><span>{{ detail.void_reason }}</span></div>
              }
            </section>
            <div class="row">
              <button class="btn print-btn" type="button" (click)="printReceipt()">Print receipt</button>
            </div>
            @if (detail.status === 'completed' && !isHelper()) {
              <section class="card" aria-label="Void sale">
                <h2>Void this sale</h2>
                <div class="field">
                  <label for="void-reason">Reason</label>
                  <input id="void-reason" type="text" name="void-reason" [(ngModel)]="voidReason" />
                </div>
                <button class="btn btn-danger" type="button" (click)="voidSale(detail)" [disabled]="voiding() || voidReason.trim().length < 5">Void sale</button>
              </section>
            }
          } @else if (history().length === 0) {
            <div class="empty">
              <p><strong>No sales yet.</strong></p>
              <p>Completed sales will appear here.</p>
            </div>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (sale of history(); track sale.id) {
                    <tr>
                      <td class="nowrap">{{ formatDateTimeFn(sale.sold_at) }}</td>
                      <td class="amount">{{ pesoFn(sale.total) }}</td>
                      <td>{{ paymentMethodLabelFn(sale.payment_method) }}</td>
                      <td><span class="pill {{ saleStatusToneFn(sale.status) }}">{{ saleStatusLabelFn(sale.status) }}</span></td>
                      <td><app-row-menu [label]="'Actions for sale ' + sale.id" [items]="saleMenu(sale)"></app-row-menu></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      } @else {
        <div class="stack">
          @if (queue.items().length > 0) {
            <section class="card" aria-label="Sales waiting to send">
              @if (queue.pendingCount() > 0) {
                <div class="banner" role="status"><p>Saved offline — {{ queue.pendingCount() }} sale{{ queue.pendingCount() === 1 ? '' : 's' }} waiting to send</p></div>
              }
              <div class="list">
                @for (item of queue.items(); track item.client_sale_key) {
                  <div class="list-item">
                    <span class="title">{{ pesoFn(item.total) }} · {{ item.items_count }} item{{ item.items_count === 1 ? '' : 's' }}</span>
                    <span class="muted">{{ formatDateTimeFn(item.created_at) }} · {{ item.status === 'failed' ? 'Failed' : 'Waiting to send' }}</span>
                    @if (item.error) {
                      <span>{{ item.error }}</span>
                    }
                    <span class="row">
                      <app-row-menu [label]="'Actions for queued sale ' + pesoFn(item.total)" [items]="queuedMenu(item)"></app-row-menu>
                    </span>
                  </div>
                }
              </div>
            </section>
          }
          @if (noMatchBarcode()) {
            <div class="banner" role="alert">
              <p>No product with this barcode: {{ noMatchBarcode() }}</p>
              @if (!isHelper()) {
                <button class="btn btn-small" type="button" (click)="addProductWithBarcode()">Add product with this barcode</button>
              }
            </div>
          }
          <div class="sell-layout">
            <div class="sell-products">
              <div class="sell-scan">
                <button class="sell-scan-link" type="button" (click)="openScanner()">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7v10M7.5 7v10M11 7v10M14.5 7v10M18 7v10M20.5 7v10"/></svg>
                  Scan barcode with the camera
                </button>
              </div>
              @if (showScanner()) {
                <app-barcode-scan (scanned)="onScanned($event)" (closed)="showScanner.set(false)"></app-barcode-scan>
              }

              <div class="sell-cats" role="group" aria-label="Filter by category">
                <button class="sell-cat {{ selectedCategory === 'All' ? 'active' : '' }}" type="button" (click)="setCategory('All')">All</button>
                @for (category of categories(); track category) {
                  <button class="sell-cat {{ selectedCategory === category ? 'active' : '' }}" type="button" (click)="setCategory(category)">{{ category }}</button>
                }
              </div>

              @if (filteredProducts().length === 0) {
                <div class="empty">
                  <p><strong>No products to sell.</strong></p>
                  <p>Add products first.</p>
                </div>
              } @else {
                <div class="product-grid">
                  @for (product of filteredProducts(); track product.id) {
                    <button class="product-btn" type="button" (click)="addToCart(product)" [disabled]="product.stock === 0">
                      @if (product.category) {
                        <span class="product-cat">{{ product.category }}</span>
                      }
                      <span class="product-name">{{ product.name }}</span>
                      <span class="product-bottom">
                        <span class="product-price">{{ pesoFn(product.price) }}</span>
                        <span class="muted">{{ product.stock }} in stock</span>
                      </span>
                    </button>
                  }
                </div>
              }

              <div class="sell-history-link">
                <button class="link-btn" type="button" (click)="showHistory()">View sales history →</button>
              </div>
            </div>

            <section class="card sell-cart" aria-label="Current sale">
              <h2>Current sale</h2>
              <p class="sell-cart-sub">{{ customerLine() }}</p>

              @if (cart().length === 0) {
                <div class="sell-empty">
                  <p class="sell-empty-title">The basket is empty</p>
                  <p class="muted">Tap a product to start a sale.</p>
                </div>
              } @else {
                <div class="sell-lines">
                  @for (line of cart(); track line.product.id) {
                    <div class="sell-line">
                      <div class="sell-line-main">
                        <span class="title">{{ line.product.name }}</span>
                        <span class="muted">{{ pesoFn(line.product.price) }} × {{ line.quantity }}</span>
                      </div>
                      <strong class="amount sell-line-total">{{ pesoFn(lineTotal(line)) }}</strong>
                      <div class="sell-line-actions">
                        <button class="qty-round" type="button" (click)="changeQty(line, -1)" aria-label="Decrease quantity">−</button>
                        <span>{{ line.quantity }}</span>
                        <button class="qty-round" type="button" (click)="changeQty(line, 1)" aria-label="Increase quantity">+</button>
                        <button class="link-btn sell-remove" type="button" (click)="removeLine(line)">Remove</button>
                      </div>
                    </div>
                  }
                </div>
              }

              <div class="sell-totals">
                <div class="sell-total-row"><span>Subtotal</span><span class="amount">{{ pesoFn(total()) }}</span></div>
                <div class="sell-total-row sell-total-row-main"><span>Total</span><strong class="amount">{{ pesoFn(total()) }}</strong></div>
              </div>

              <div class="field sell-method">
                <label>Payment method</label>
                <div class="row">
                  @for (method of methods; track method) {
                    <button class="btn btn-small {{ paymentMethod === method ? 'btn-primary' : '' }}" type="button" (click)="selectMethod(method)">
                      {{ paymentMethodLabelFn(method) }}
                    </button>
                  }
                </div>
              </div>

              @if (paymentMethod === 'utang') {
                <div class="field">
                  <label for="utang-customer">Customer</label>
                  <app-dropdown name="utang-customer" inputId="utang-customer" ariaLabel="Customer" [options]="customerOptions()" [(ngModel)]="selectedCustomerId"></app-dropdown>
                  @if (customers().length === 0) {
                    <span class="hint">Add a customer on the Utang page first.</span>
                  }
                </div>
              }

              @if (paymentMethod === 'cash') {
                <div class="field sell-cash">
                  <label for="tendered">Cash given</label>
                  <div class="cash-input">
                    <span aria-hidden="true">₱</span>
                    <input id="tendered" type="number" name="tendered" [(ngModel)]="tendered" min="0" step="0.01" />
                  </div>
                </div>
                <p class="sell-change">Change:
                  @if (tendered !== null && tendered !== undefined) {
                    <strong class="amount">{{ pesoFn(change()) }}</strong>
                  } @else {
                    <strong>—</strong>
                  }
                </p>
                @if (tendered !== null && tendered !== undefined && tendered < total()) {
                  <div class="error-box" role="alert">The amount paid is less than the total.</div>
                }
              }

              <div class="sell-charge-row">
                <button
                  class="btn btn-primary sell-charge"
                  type="button"
                  (click)="completeSale()"
                  [disabled]="completing() || cart().length === 0 || (paymentMethod === 'cash' && (tendered === null || tendered === undefined || tendered < total())) || (paymentMethod === 'utang' && selectedCustomerId === null)"
                >
                  Charge {{ pesoFn(total()) }}
                </button>
                <button class="btn sell-utang" type="button" (click)="chargeAsUtang()" [disabled]="completing() || cart().length === 0">Add to utang</button>
              </div>
            </section>
          </div>
        </div>
      }
    </div>
  `,
})
export class SellComponent implements OnDestroy {
  private readonly api = inject(StoreApiService);
  private readonly helperApi = inject(HelperApiService);
  private readonly helperAuth = inject(HelperAuthService);
  private readonly router = inject(Router);
  protected readonly queue = inject(OfflineQueueService);
  protected readonly auth = inject(StoreAuthService);

  protected readonly products = signal<Product[]>([]);
  protected readonly customers = signal<Customer[]>([]);
  protected readonly cart = signal<CartLine[]>([]);
  protected readonly history = signal<Sale[]>([]);
  protected readonly selected = signal<Sale | null>(null);
  protected readonly receipt = signal<Sale | null>(null);
  protected readonly view = signal<'sell' | 'history' | 'receipt'>('sell');
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly completing = signal(false);
  protected readonly voiding = signal(false);
  protected readonly showScanner = signal(false);
  protected readonly noMatchBarcode = signal('');

  protected search = '';
  protected selectedCategory = 'All';
  protected paymentMethod: PaymentMethod = 'cash';
  protected selectedCustomerId: number | null = null;

  protected customerOptions(): DropdownOption[] {
    return [
      { value: null, label: 'Choose a customer' },
      ...this.customers().map((customer) => ({ value: customer.id, label: customer.name })),
    ];
  }
  protected tendered: number | null = null;
  protected voidReason = '';
  protected readonly methods: PaymentMethod[] = ['cash', 'gcash', 'maya', 'utang'];

  private readonly onlineHandler = (): void => {
    void this.queue.flush().then(() => this.loadProducts());
  };

  constructor() {
    this.loadProducts();
    window.addEventListener('online', this.onlineHandler);
    void this.queue.flush();
  }

  ngOnDestroy(): void {
    window.removeEventListener('online', this.onlineHandler);
  }

  // The same Sell page serves owners (/store/sell) and helpers
  // (/helper/sell); helpers use the helper router for the same calls.
  protected isHelper(): boolean {
    return this.router.url.startsWith('/helper');
  }

  protected receiptStoreName(sale: Sale): string {
    return sale.receipt_store_name ?? this.auth.store()?.store_name ?? this.helperAuth.store()?.store_name ?? '';
  }

  protected printReceipt(): void {
    window.print();
  }

  protected goToAnnouncements(): void {
    void this.router.navigate([this.isHelper() ? '/helper/dashboard' : '/store/dashboard']);
  }

  protected signOut(): void {
    if (this.isHelper()) this.helperAuth.signOut();
    else this.auth.signOut();
  }

  protected clearSale(): void {
    this.cart.set([]);
    this.tendered = null;
    this.selectedCustomerId = null;
    this.paymentMethod = 'cash';
    this.error.set('');
  }

  // Categories from the products actually loaded (up to 100), so the
  // filter pills never offer a category with nothing behind them.
  protected categories(): string[] {
    const seen = new Set<string>();
    for (const product of this.products()) {
      const category = (product.category ?? '').trim();
      if (category) seen.add(category);
    }
    return [...seen].sort((a, b) => a.localeCompare(b));
  }

  protected setCategory(category: string): void {
    this.selectedCategory = category;
  }

  protected filteredProducts(): Product[] {
    if (this.selectedCategory === 'All') return this.products();
    return this.products().filter((product) => product.category === this.selectedCategory);
  }

  protected customerLine(): string {
    const count = this.cart().reduce((sum, line) => sum + line.quantity, 0);
    const who = this.paymentMethod === 'utang' && this.selectedCustomerId !== null
      ? (this.customers().find((customer) => customer.id === this.selectedCustomerId)?.name ?? 'Customer')
      : 'Walk-in customer';
    return count > 0 ? `${who} · ${count} item${count === 1 ? '' : 's'}` : who;
  }

  // "Add to utang" switches the sale to utang; once a customer is
  // chosen, it completes the sale as utang.
  protected chargeAsUtang(): void {
    if (this.cart().length === 0) return;
    if (this.paymentMethod !== 'utang') {
      this.selectMethod('utang');
      window.setTimeout(() => document.getElementById('utang-customer')?.focus(), 0);
      return;
    }
    if (this.selectedCustomerId === null) {
      document.getElementById('utang-customer')?.focus();
      return;
    }
    this.completeSale();
  }

  protected openScanner(): void {
    this.noMatchBarcode.set('');
    this.showScanner.set(true);
  }

  protected onScanned(code: string): void {
    this.showScanner.set(false);
    const barcode = code.trim();
    if (!barcode) return;
    const list = this.isHelper() ? this.helperApi.listProducts({ search: barcode, page: 1, page_size: 100 }) : this.api.listProducts({ search: barcode, page: 1, page_size: 100 });
    list.subscribe({
      next: (response) => {
        const match = response.items.find((item) => item.barcode === barcode);
        if (match) {
          this.noMatchBarcode.set('');
          this.addToCart(match);
        } else {
          this.noMatchBarcode.set(barcode);
        }
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected addProductWithBarcode(): void {
    const barcode = this.noMatchBarcode();
    this.noMatchBarcode.set('');
    void this.router.navigate(['/store/products'], { queryParams: { barcode } });
  }

  protected saleMenu(sale: Sale): RowMenuItem[] {
    return [{ label: 'View', onSelect: () => this.openSale(sale.id) }];
  }

  protected queuedMenu(item: QueuedSale): RowMenuItem[] {
    return [
      { label: 'Retry', onSelect: () => this.retryQueued(item.client_sale_key) },
      { label: 'Discard', danger: true, onSelect: () => this.discardQueued(item.client_sale_key) },
    ];
  }

  protected retryQueued(key: string): void {
    void this.queue.retry(key).then(() => this.loadProducts());
  }

  protected discardQueued(key: string): void {
    this.queue.discard(key);
  }

  protected selectMethod(method: PaymentMethod): void {
    this.paymentMethod = method;
    if (method === 'utang') this.loadCustomers();
  }

  protected loadCustomers(): void {
    const list = this.isHelper()
      ? this.helperApi.listCustomers({ page: 1, page_size: 100 })
      : this.api.listCustomers({ page: 1, page_size: 100 });
    list.subscribe({
      next: (response) => this.customers.set(response.items),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected receiptHeaderLines(sale: Sale): string[] {
    return (sale.receipt_header ?? '').split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
  }

  protected loadProducts(): void {
    const list = this.isHelper()
      ? this.helperApi.listProducts({ search: this.search, page: 1, page_size: 100 })
      : this.api.listProducts({ search: this.search, page: 1, page_size: 100 });
    list.subscribe({
      next: (response) => this.products.set(response.items),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected addToCart(product: Product): void {
    this.error.set('');
    const line = this.cart().find((item) => item.product.id === product.id);
    const current = line ? line.quantity : 0;
    if (product.stock === 0) {
      this.error.set(`${product.name} is out of stock.`);
      return;
    }
    if (current + 1 > product.stock) {
      this.error.set(`There are only ${product.stock} ${product.unit} of ${product.name} in stock.`);
      return;
    }
    if (line) {
      this.cart.set(this.cart().map((item) => (item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item)));
    } else {
      this.cart.set([...this.cart(), { product, quantity: 1 }]);
    }
  }

  protected changeQty(line: CartLine, delta: number): void {
    this.error.set('');
    const next = line.quantity + delta;
    if (next <= 0) {
      this.removeLine(line);
      return;
    }
    if (next > line.product.stock) {
      this.error.set(`There are only ${line.product.stock} ${line.product.unit} of ${line.product.name} in stock.`);
      return;
    }
    this.cart.set(this.cart().map((item) => (item.product.id === line.product.id ? { ...item, quantity: next } : item)));
  }

  protected removeLine(line: CartLine): void {
    this.cart.set(this.cart().filter((item) => item.product.id !== line.product.id));
  }

  protected lineTotal(line: CartLine): number {
    return Number(line.product.price) * line.quantity;
  }

  protected total(): number {
    return this.cart().reduce((sum, line) => sum + this.lineTotal(line), 0);
  }

  protected change(): number {
    if (this.tendered === null || this.tendered === undefined) return 0;
    return Math.max(0, this.tendered - this.total());
  }

  protected completeSale(): void {
    this.error.set('');
    this.notice.set('');
    if (this.paymentMethod === 'utang' && this.selectedCustomerId === null) {
      this.error.set('Choose a customer for an utang sale.');
      return;
    }
    this.completing.set(true);
    const body: Record<string, unknown> = {
      items: this.cart().map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      payment_method: this.paymentMethod,
      client_sale_key: newSaleKey(),
    };
    if (this.paymentMethod === 'cash') body['amount_tendered'] = this.tendered;
    if (this.paymentMethod === 'utang') body['customer_id'] = this.selectedCustomerId;
    const saleTotal = this.total();
    const saleCount = this.cart().length;
    const create = this.isHelper() ? this.helperApi.createSale(body) : this.api.createSale(body);
    create.subscribe({
      next: (response) => {
        this.completing.set(false);
        this.cart.set([]);
        this.tendered = null;
        this.selectedCustomerId = null;
        this.receipt.set(response.sale);
        this.view.set('receipt');
        this.loadProducts();
      },
      error: (error) => {
        this.completing.set(false);
        // A sale that never reached the server is queued and sent when
        // the phone is back online; it is never lost with the cart.
        if (isOfflineError(error) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          this.queue.enqueue(body, saleTotal, saleCount);
          this.cart.set([]);
          this.tendered = null;
          this.selectedCustomerId = null;
          this.notice.set('Saved offline. It will be sent when you are back online.');
          return;
        }
        this.error.set(errorMessage(error));
      },
    });
  }

  protected newSale(): void {
    this.receipt.set(null);
    this.view.set('sell');
  }

  protected showSell(): void {
    this.selected.set(null);
    this.receipt.set(null);
    this.view.set('sell');
    this.loadProducts();
  }

  protected showHistory(): void {
    this.selected.set(null);
    this.view.set('history');
    const list = this.isHelper() ? this.helperApi.listSales({ page: 1, page_size: 20 }) : this.api.listSales({ page: 1, page_size: 20 });
    list.subscribe({
      next: (response) => this.history.set(response.items),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected openSale(id: number): void {
    const get = this.isHelper() ? this.helperApi.getSale(id) : this.api.getSale(id);
    get.subscribe({
      next: (response) => {
        this.selected.set(response.sale);
        this.voidReason = '';
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected closeDetail(): void {
    this.selected.set(null);
    this.showHistory();
  }

  protected voidSale(sale: Sale): void {
    this.error.set('');
    this.notice.set('');
    this.voiding.set(true);
    this.api.voidSale(sale.id, this.voidReason.trim()).subscribe({
      next: (response) => {
        this.voiding.set(false);
        this.selected.set(response.sale);
        this.notice.set('Sale voided. Stock was restored.');
        this.showHistory();
        this.openSale(sale.id);
      },
      error: (error) => {
        this.voiding.set(false);
        this.error.set(writeErrorMessage(error));
      },
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateTimeFn = formatDateTime;
  protected readonly paymentMethodLabelFn = paymentMethodLabel;
  protected readonly saleStatusLabelFn = saleStatusLabel;
  protected readonly saleStatusToneFn = saleStatusTone;
}
