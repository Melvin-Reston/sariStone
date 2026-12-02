import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DailySale } from '../../../core/models';
import { downloadBlob, errorMessage, formatDate, formatDateTime, invoiceStatusLabel, invoiceStatusTone, paymentMethodLabel, peso, saleStatusLabel, saleStatusTone, subscriptionStatusLabel, subscriptionStatusTone, todayIso } from '../../../core/helpers';
import { StoreApiService, StoreDashboard } from '../../../core/store-api.service';
import { StoreAuthService } from '../../../core/store-auth.service';

@Component({
  selector: 'app-store-dashboard',
  imports: [RouterLink, FormsModule],
  template: `
    <div class="dash">
      <div class="dash-top">
        <div class="dash-top-left">
          <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Dashboard</strong></p>
          @if (dashboard(); as data) {
            <h1>{{ greeting() }}, <em>{{ ownerName(data) }}</em></h1>
            <p class="dash-sub">{{ todayLabel() }} · Here's how the tindahan is doing today.</p>
          } @else {
            <h1>{{ greeting() }}</h1>
            <p class="dash-sub">{{ todayLabel() }} · Here's how the tindahan is doing today.</p>
          }
        </div>
        <div class="dash-actions">
          <form class="dash-search" (ngSubmit)="searchProducts()" role="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
            <label class="sr-only" for="dash-search">Search products, suki, sales</label>
            <input id="dash-search" type="search" name="search" [(ngModel)]="search" placeholder="Search products, suki, sales…" />
          </form>
          <button class="dash-bell" type="button" (click)="goToAnnouncements()" aria-label="View announcements">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9Z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>
            @if ((dashboard()?.announcements.length ?? 0) > 0) {
              <span class="dash-bell-dot" aria-hidden="true"></span>
            }
          </button>
          <button class="btn dash-export" type="button" (click)="exportToday()" [disabled]="exporting()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/></svg>
            Export today
          </button>
          <button class="dash-bell" type="button" (click)="signOut()" aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>
          </button>
        </div>
      </div>

      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }

      @if (loading()) {
        <p>Loading…</p>
      } @else if (dashboard(); as data) {
        <!-- Stat cards -->
        <div class="dash-stats">
          <section class="dash-stat dash-stat-dark" aria-label="Sales today">
            <p class="dash-stat-label">Sales today</p>
            <div class="dash-stat-value">{{ pesoWhole(data.today_sales_total) }}</div>
            <p class="dash-stat-sub">
              @if (todayChange(data)) {
                <span class="{{ todayChange(data)?.up ? 'dash-up' : 'dash-down' }}">{{ todayChange(data)?.up ? '▲' : '▼' }} {{ todayChange(data)?.percent }}%</span> vs yesterday ·
              } @else {
                <span>No sales yesterday ·</span>
              }
              {{ data.today_sales_count }} sale{{ data.today_sales_count === 1 ? '' : 's' }}
            </p>
          </section>
          <section class="dash-stat" aria-label="Sales last 7 days">
            <p class="dash-stat-label">Last week</p>
            <div class="dash-stat-value">{{ pesoWhole(weekTotal(data)) }}</div>
            <p class="dash-stat-sub">
              @if (weekChange(data)) {
                <span class="{{ weekChange(data)?.up ? 'dash-up' : 'dash-down' }}">{{ weekChange(data)?.up ? '▲' : '▼' }} {{ weekChange(data)?.percent }}%</span> vs the week before
              } @else {
                <span>No sales the week before</span>
              }
            </p>
          </section>
          <section class="dash-stat" aria-label="Utang to collect">
            <p class="dash-stat-label">Utang to collect</p>
            <div class="dash-stat-value">{{ pesoWhole(data.total_owed) }}</div>
            <p class="dash-stat-sub">
              @if (data.customers_owing > 0) {
                from <span class="dash-accent">{{ data.customers_owing }} suki</span>
              } @else {
                <span>No suki owe right now</span>
              }
            </p>
          </section>
          <section class="dash-stat" aria-label="Low stock">
            <p class="dash-stat-label">Low stock</p>
            <div class="dash-stat-value">{{ runningLowCount(data) }} <small>items</small></div>
            <p class="dash-stat-sub">
              @if (data.out_of_stock_count > 0) {
                {{ data.out_of_stock_count }} out of stock · restock before the weekend rush
              } @else {
                Restock before the weekend rush
              }
            </p>
          </section>
        </div>

        <!-- Chart beside Running low -->
        <div class="dash-main">
          <section class="card dash-chart-card" aria-label="Sales last week">
            <div class="row-between">
              <h2>Sales last week</h2>
              <div class="dash-range" role="group" aria-label="Chart range">
                <button type="button" class="{{ chartRange() === 'day' ? 'active' : '' }}" (click)="setRange('day')">Day</button>
                <button type="button" class="{{ chartRange() === 'week' ? 'active' : '' }}" (click)="setRange('week')">Week</button>
                <button type="button" class="{{ chartRange() === 'month' ? 'active' : '' }}" (click)="setRange('month')">Month</button>
              </div>
            </div>
            <p class="dash-legend">
              @if (bestDay(chartDays(data))) {
                <span class="legend-dot legend-dot-best" aria-hidden="true"></span> Best day — {{ dayName(bestDay(chartDays(data))?.date ?? '') }}
              }
              <span class="legend-dot" aria-hidden="true"></span> Daily sales · {{ rangeLabel(chartDays(data)) }}
            </p>
            @if (chartRange() === 'month' && monthDays() === null) {
              <p class="muted">Loading…</p>
            } @else if (chartDays(data).length > 0) {
              <div class="dash-chart" role="img" [attr.aria-label]="'Daily sales, totalling ' + pesoFn(chartTotal(chartDays(data)))">
                @for (day of chartDays(data); track day.date) {
                  <div class="dash-chart-col">
                    @if (showValueLabel(chartDays(data), day)) {
                      <span class="dash-chart-value {{ isBestDay(chartDays(data), day) ? 'dash-chart-value-best' : '' }}">{{ pesoWhole(day.total) }}</span>
                    } @else {
                      <span class="dash-chart-value" aria-hidden="true">&nbsp;</span>
                    }
                    <div class="dash-chart-track">
                      <div class="dash-chart-bar {{ isBestDay(chartDays(data), day) ? 'dash-chart-bar-best' : '' }}" [style.height.%]="chartHeight(day.total, chartDays(data))" [title]="formatDateFn(day.date) + ': ' + pesoFn(day.total)"></div>
                    </div>
                    <span class="dash-chart-day">{{ dayLabelFor(day.date) }}</span>
                  </div>
                }
              </div>
            }
          </section>

          <section class="card dash-low-card" aria-label="Running low">
            <div class="row-between">
              <h2>Running low</h2>
              <a class="dash-link" routerLink="/store/products">All products →</a>
            </div>
            @if ((data.low_stock_products ?? []).length === 0) {
              <p class="muted">No products are running low.</p>
            } @else {
              <div class="dash-low-list">
                @for (item of data.low_stock_products; track item.id) {
                  <a class="dash-low-row" routerLink="/store/products">
                    <span class="dash-low-initial" aria-hidden="true">{{ item.name.slice(0, 1).toUpperCase() }}</span>
                    <span class="dash-low-main">
                      <strong>{{ item.name }}</strong>
                      <span class="muted">{{ item.category ? item.category + ' · ' : '' }}reorder at {{ item.low_stock_level }}</span>
                    </span>
                    <span class="dash-low-stock">
                      <strong>{{ item.stock }}</strong>
                      <span class="muted">left</span>
                    </span>
                  </a>
                }
              </div>
            }
          </section>
        </div>

        <!-- Recent sales beside Best sellers -->
        <div class="dash-two">
          <section class="card" aria-label="Recent sales">
            <div class="row-between">
              <h2>Recent sales</h2>
              <a class="dash-link" routerLink="/store/reports">View reports →</a>
            </div>
            @if (data.recent_sales.length === 0) {
              <p class="muted">No sales yet.</p>
            } @else {
              <div class="list">
                @for (sale of data.recent_sales; track sale.id) {
                  <div class="list-item dash-sale-row">
                    <span class="title amount">{{ pesoFn(sale.total) }} · {{ paymentMethodLabelFn(sale.payment_method) }}</span>
                    <span>
                      <span class="pill {{ saleStatusToneFn(sale.status) }}">{{ saleStatusLabelFn(sale.status) }}</span>
                    </span>
                    <span class="muted">{{ formatDateTimeFn(sale.sold_at) }}</span>
                  </div>
                }
              </div>
            }
            @if (data.product_count === 0) {
              <p class="muted">No products yet.</p>
              <a class="btn btn-primary btn-block" routerLink="/store/products">Add a product</a>
            }
          </section>

          <section class="card" aria-label="Best sellers">
            <h2>Best sellers (last 30 days)</h2>
            @if (data.best_sellers.length === 0) {
              <p class="muted">No sales yet.</p>
            } @else {
              <div class="list">
                @for (item of data.best_sellers; track item.product_id) {
                  <div class="list-item">
                    <span class="title">{{ item.name }}</span>
                    <span>{{ item.quantity }} sold · <span class="amount">{{ pesoFn(item.amount) }}</span></span>
                  </div>
                }
              </div>
            }
          </section>
        </div>

        <div class="stack">
          <!-- Subscription card: every plan/invoice detail kept, as before -->
          <section class="card" aria-label="My plan">
            @if (data.subscription; as sub) {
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
              <p class="muted">Profit today {{ pesoFn(data.today_profit) }} · Profit this month {{ pesoFn(data.month_profit) }}.</p>
              <a class="btn btn-block" routerLink="/store/plans">View my plan</a>
            } @else {
              <h2>No plan yet</h2>
              <p>Choose a plan to start using the app.</p>
              <a class="btn btn-primary btn-block" routerLink="/store/plans">Choose a plan</a>
            }
          </section>

          <!-- Next invoice -->
          @if (data.next_invoice; as invoice) {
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

          <!-- Alerts -->
          @if (data.low_stock_count > 0 || data.out_of_stock_count > 0 || data.near_expiry_count > 0 || data.expired_count > 0) {
            <section class="card" aria-label="Needs attention">
              <h2>Needs attention</h2>
              <div class="list">
                @if (data.out_of_stock_count > 0) {
                  <div class="list-item"><span class="title">{{ data.out_of_stock_count }} out of stock</span></div>
                }
                @if (data.low_stock_count > 0) {
                  <div class="list-item"><span class="title">{{ data.low_stock_count }} low on stock</span></div>
                }
                @if (data.near_expiry_count > 0) {
                  <div class="list-item"><span class="title">{{ data.near_expiry_count }} near expiry (30 days)</span></div>
                }
                @if (data.expired_count > 0) {
                  <div class="list-item"><span class="title">{{ data.expired_count }} expired</span></div>
                }
              </div>
              <a class="btn btn-block" routerLink="/store/products">View products</a>
            </section>
          }

          <!-- Utang -->
          <section class="card" aria-label="Utang">
            <h2>Utang owed</h2>
            <div class="grid-2">
              <div class="stat">
                <div class="label">Total owed</div>
                <div class="value amount">{{ pesoFn(data.total_owed) }}</div>
              </div>
              <div class="stat">
                <div class="label">Customers owing</div>
                <div class="value">{{ data.customers_owing }}</div>
              </div>
            </div>
            <div class="row" style="margin-top: 12px;">
              <a class="btn btn-block" routerLink="/store/utang">View utang</a>
            </div>
          </section>

          <!-- Quick links: Suppliers, Expenses, Reports and Payments are
               not on the sidebar, so they stay one tap away here. -->
          <section class="card" aria-label="More">
            <h2>More</h2>
            <div class="row">
              <a class="btn" routerLink="/store/suppliers">Suppliers</a>
              <a class="btn" routerLink="/store/expenses">Expenses</a>
              <a class="btn" routerLink="/store/reports">Reports</a>
              <a class="btn" routerLink="/store/payments">Payments</a>
            </div>
          </section>

          <!-- Announcements -->
          <section class="card" id="announcements" aria-label="Announcements">
            <h2>Announcements</h2>
            @if (data.announcements.length === 0) {
              <p class="muted">No announcements.</p>
            } @else {
              <div class="list">
                @for (item of data.announcements; track item.id) {
                  <div class="list-item">
                    <span class="title">{{ item.title }}</span>
                    <span>{{ item.body }}</span>
                    <span class="muted">Until {{ formatDateFn(item.ends_on) }}</span>
                  </div>
                }
              </div>
            }
          </section>

          <button class="btn btn-block" type="button" (click)="signOut()">Sign out</button>
        </div>
      }
    </div>
  `,
})
export class StoreDashboardComponent {
  private readonly api = inject(StoreApiService);
  private readonly auth = inject(StoreAuthService);
  private readonly router = inject(Router);

  protected readonly dashboard = signal<StoreDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly exporting = signal(false);
  protected readonly monthDays = signal<DailySale[] | null>(null);
  protected readonly chartRange = signal<'day' | 'week' | 'month'>('week');
  protected search = '';

  constructor() {
    this.api.getDashboard().subscribe({
      next: (data) => {
        this.dashboard.set(data);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected signOut(): void {
    this.auth.signOut();
  }

  protected isFreePlan(sub: { price: string | number }): boolean {
    return Number(sub.price) === 0;
  }

  protected searchProducts(): void {
    const query = this.search.trim();
    if (!query) return;
    void this.router.navigate(['/store/products'], { queryParams: { search: query } });
  }

  protected goToAnnouncements(): void {
    document.getElementById('announcements')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected exportToday(): void {
    const today = todayIso();
    this.exporting.set(true);
    this.api.downloadReportCsv('sales', { from: today, to: today }).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        downloadBlob(blob, `sales_${today}.csv`);
      },
      error: (error) => {
        this.exporting.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  // "Magandang umaga" in the owner's own language, in the browser's
  // local time, which is the owner's time.
  protected greeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Magandang umaga';
    if (hour < 18) return 'Magandang hapon';
    return 'Magandang gabi';
  }

  protected ownerName(data: StoreDashboard): string {
    return data.store.owner_name || data.store.store_name;
  }

  protected todayLabel(): string {
    return new Date().toLocaleDateString('en-GB', {
      timeZone: 'Asia/Manila',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  // Whole pesos on the dashboard cards, as in the design: ₱4,280.
  protected pesoWhole(amount: string | number): string {
    return '₱' + Math.round(Number(amount ?? 0)).toLocaleString('en-PH');
  }

  protected runningLowCount(data: StoreDashboard): number {
    return data.running_low_count ?? data.low_stock_count + data.out_of_stock_count;
  }

  // A percentage change only when the earlier total is above zero;
  // with nothing before it, there is no honest percentage to show.
  protected todayChange(data: StoreDashboard): { up: boolean; percent: number } | null {
    const yesterday = Number(data.yesterday_sales_total ?? 0);
    if (yesterday <= 0) return null;
    const change = (Number(data.today_sales_total) - yesterday) / yesterday;
    return { up: change >= 0, percent: Math.round(Math.abs(change) * 100) };
  }

  protected weekChange(data: StoreDashboard): { up: boolean; percent: number } | null {
    const prior = Number(data.prior_7_days_total ?? 0);
    if (prior <= 0) return null;
    const change = (this.weekTotal(data) - prior) / prior;
    return { up: change >= 0, percent: Math.round(Math.abs(change) * 100) };
  }

  protected weekTotal(data: StoreDashboard): number {
    return (data.daily_sales ?? []).reduce((sum, day) => sum + Number(day.total), 0);
  }

  protected chartTotal(days: DailySale[]): number {
    return days.reduce((sum, day) => sum + Number(day.total), 0);
  }

  protected setRange(range: 'day' | 'week' | 'month'): void {
    this.chartRange.set(range);
    if (range === 'month' && this.monthDays() === null) {
      const today = todayIso();
      this.api.getReportSummary({ from: today.slice(0, 8) + '01', to: today }).subscribe({
        next: (summary) => this.monthDays.set(summary.daily_sales),
        error: () => this.monthDays.set([]),
      });
    }
  }

  protected chartDays(data: StoreDashboard): DailySale[] {
    if (this.chartRange() === 'day') {
      const days = data.daily_sales ?? [];
      return days.length > 0 ? [days[days.length - 1]] : [];
    }
    if (this.chartRange() === 'month') {
      return this.monthDays() ?? [];
    }
    return data.daily_sales ?? [];
  }

  protected bestDay(days: DailySale[]): DailySale | null {
    if (days.length === 0) return null;
    const best = days.reduce((top, day) => (Number(day.total) > Number(top.total) ? day : top), days[0]);
    return Number(best.total) > 0 ? best : null;
  }

  protected isBestDay(days: DailySale[], day: DailySale): boolean {
    const best = this.bestDay(days);
    return best !== null && best.date === day.date && Number(day.total) > 0;
  }

  protected showValueLabel(days: DailySale[], day: DailySale): boolean {
    return days.length <= 7 || this.isBestDay(days, day);
  }

  protected chartHeight(total: string, days: DailySale[]): number {
    const max = Math.max(0, ...days.map((day) => Number(day.total)));
    if (max <= 0) return 4;
    return Math.max(4, Math.round((Number(total) / max) * 100));
  }

  protected dayName(date: string): string {
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return date;
    return parsed.toLocaleDateString('en-PH', { weekday: 'long' });
  }

  protected dayLabel(date: string): string {
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return date.slice(5);
    return parsed.toLocaleDateString('en-PH', { weekday: 'short' });
  }

  protected dayLabelFor(date: string): string {
    if (this.chartRange() === 'month') {
      const parsed = new Date(`${date}T00:00:00`);
      if (Number.isNaN(parsed.getTime())) return date.slice(8);
      return String(parsed.getDate());
    }
    if (this.chartRange() === 'day') return this.dayName(date).slice(0, 3);
    return this.dayLabel(date);
  }

  protected rangeLabel(days: DailySale[]): string {
    if (days.length === 0) return 'No sales in this range';
    const first = new Date(`${days[0].date}T00:00:00`);
    const last = new Date(`${days[days.length - 1].date}T00:00:00`);
    if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return '';
    const firstLabel = first.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const lastLabel = last.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    if (first.getMonth() === last.getMonth()) {
      return `${first.getDate()}–${lastLabel}`;
    }
    return `${firstLabel} – ${lastLabel}`;
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly formatDateTimeFn = formatDateTime;
  protected readonly paymentMethodLabelFn = paymentMethodLabel;
  protected readonly saleStatusLabelFn = saleStatusLabel;
  protected readonly saleStatusToneFn = saleStatusTone;
  protected readonly subscriptionStatusLabelFn = subscriptionStatusLabel;
  protected readonly subscriptionStatusToneFn = subscriptionStatusTone;
  protected readonly invoiceStatusLabelFn = invoiceStatusLabel;
  protected readonly invoiceStatusToneFn = invoiceStatusTone;
}
