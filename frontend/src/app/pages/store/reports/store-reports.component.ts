import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { downloadBlob, errorMessage, formatDate, peso, todayIso } from '../../../core/helpers';
import { ReportSummary } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';

@Component({
  selector: 'app-store-reports',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <h1>Reports</h1>
      <p>{{ from }} to {{ to }}</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }

    <div class="stack">
      <section class="card" aria-label="Date range">
        <div class="row">
          <button class="btn {{ preset === 'today' ? 'btn-primary' : '' }}" type="button" (click)="applyPreset('today')">Today</button>
          <button class="btn {{ preset === 'week' ? 'btn-primary' : '' }}" type="button" (click)="applyPreset('week')">This week</button>
          <button class="btn {{ preset === 'month' ? 'btn-primary' : '' }}" type="button" (click)="applyPreset('month')">This month</button>
        </div>
        <div class="row" style="margin-top: 12px;">
          <div class="field" style="flex: 1 1 140px; margin-bottom: 0;">
            <label for="from">From</label>
            <input id="from" type="date" name="from" [(ngModel)]="from" (ngModelChange)="applyCustom()" />
          </div>
          <div class="field" style="flex: 1 1 140px; margin-bottom: 0;">
            <label for="to">To</label>
            <input id="to" type="date" name="to" [(ngModel)]="to" (ngModelChange)="applyCustom()" />
          </div>
        </div>
      </section>

      @if (loading()) {
        <p>Loading…</p>
      } @else if (summary(); as data) {
        <section class="card" aria-label="Summary">
          <h2>Summary</h2>
          <div class="grid-3">
            <div class="stat">
              <div class="label">Sales</div>
              <div class="value amount">{{ pesoFn(data.sales_total) }}</div>
              <div class="sub">{{ data.sales_count }} sale{{ data.sales_count === 1 ? '' : 's' }}</div>
            </div>
            <div class="stat">
              <div class="label">Sales profit</div>
              <div class="value amount">{{ pesoFn(data.sales_profit) }}</div>
              <div class="sub">Sales minus cost</div>
            </div>
            <div class="stat">
              <div class="label">Expenses</div>
              <div class="value amount">{{ pesoFn(data.expenses_total) }}</div>
            </div>
            <div class="stat">
              <div class="label">Profit</div>
              <div class="value amount">{{ pesoFn(data.profit) }}</div>
              <div class="sub">Sales profit minus expenses</div>
            </div>
            <div class="stat">
              <div class="label">Utang owed</div>
              <div class="value amount">{{ pesoFn(data.utang_total_owed) }}</div>
            </div>
          </div>
        </section>

        <section class="card" aria-label="Sales by day">
          <h2>Sales by day</h2>
          @if (data.daily_sales.length === 0) {
            <p class="muted">No sales in this range.</p>
          } @else {
            <div class="chart chart--plain" role="img" [attr.aria-label]="'Sales by day, totalling ' + pesoFn(data.sales_total)">
              @for (day of data.daily_sales; track day.date) {
                <div class="chart-col">
                  <div class="chart-track">
                    <div class="chart-bar" [style.height.%]="chartHeight(day.total, data)" [title]="formatDateFn(day.date) + ': ' + pesoFn(day.total)"></div>
                  </div>
                  <span class="chart-day">{{ data.daily_sales.length > 14 ? dayNumber(day.date) : dayLabel(day.date) }}</span>
                </div>
              }
            </div>
            <p class="muted">{{ formatDateFn(data.from) }} to {{ formatDateFn(data.to) }} · voided sales excluded</p>
          }
        </section>

        <section class="card" aria-label="Best sellers">
          <h2>Best sellers</h2>
          @if (data.best_sellers.length === 0) {
            <p class="muted">No sales in this range.</p>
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

        <section class="card" aria-label="Low stock">
          <h2>Low stock</h2>
          @if (data.low_stock.length === 0) {
            <p class="muted">No products are low on stock.</p>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Stock</th>
                    <th>Level</th>
                  </tr>
                </thead>
                <tbody>
                  @for (item of data.low_stock; track item.id) {
                    <tr>
                      <td><strong>{{ item.name }}</strong></td>
                      <td>{{ item.stock }} {{ item.unit }}</td>
                      <td>{{ item.low_stock_level }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }

      <section class="card" aria-label="Downloads">
        <h2>Download CSV</h2>
        <div class="row">
          <button class="btn" type="button" (click)="download('sales')" [disabled]="downloading()">Sales</button>
          <button class="btn" type="button" (click)="download('utang')" [disabled]="downloading()">Utang</button>
          <button class="btn" type="button" (click)="download('stock')" [disabled]="downloading()">Stock</button>
          <button class="btn" type="button" (click)="exportToday()" [disabled]="downloading()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/></svg>
            Export today
          </button>
        </div>
      </section>
    </div>
  `,
})
export class StoreReportsComponent {
  private readonly api = inject(StoreApiService);

  protected readonly summary = signal<ReportSummary | null>(null);
  protected readonly loading = signal(true);
  protected readonly downloading = signal(false);
  protected readonly error = signal('');
  protected preset: 'today' | 'week' | 'month' | 'custom' = 'month';

  protected from = '';
  protected to = '';

  constructor() {
    this.applyPreset('month');
  }

  protected applyPreset(kind: 'today' | 'week' | 'month'): void {
    this.preset = kind;
    const today = todayIso();
    if (kind === 'today') {
      this.from = today;
      this.to = today;
    } else if (kind === 'week') {
      const date = new Date(`${today}T00:00:00`);
      const day = date.getDay() === 0 ? 7 : date.getDay();
      date.setDate(date.getDate() - (day - 1));
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const dayOfMonth = String(date.getDate()).padStart(2, '0');
      this.from = `${date.getFullYear()}-${month}-${dayOfMonth}`;
      this.to = today;
    } else {
      this.from = today.slice(0, 8) + '01';
      this.to = today;
    }
    this.refresh();
  }

  protected applyCustom(): void {
    this.preset = 'custom';
    if (this.from && this.to) this.refresh();
  }

  protected refresh(): void {
    this.loading.set(true);
    this.api.getReportSummary({ from: this.from, to: this.to }).subscribe({
      next: (data) => {
        this.summary.set(data);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected download(kind: 'sales' | 'utang' | 'stock'): void {
    this.downloading.set(true);
    this.api.downloadReportCsv(kind, { from: this.from, to: this.to }).subscribe({
      next: (blob) => {
        this.downloading.set(false);
        downloadBlob(blob, `${kind}_${this.from}_to_${this.to}.csv`);
      },
      error: (error) => {
        this.downloading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  // Moved here from the Dashboard page head: today's sales CSV, with the
  // same endpoint, parameters, and filename the Dashboard button used.
  protected exportToday(): void {
    const today = todayIso();
    this.downloading.set(true);
    this.api.downloadReportCsv('sales', { from: today, to: today }).subscribe({
      next: (blob) => {
        this.downloading.set(false);
        downloadBlob(blob, `sales_${today}.csv`);
      },
      error: (error) => {
        this.downloading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected dayLabel(date: string): string {
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return date.slice(5);
    return parsed.toLocaleDateString('en-PH', { weekday: 'short', day: 'numeric' });
  }

  protected dayNumber(date: string): string {
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return date.slice(8);
    return String(parsed.getDate());
  }

  protected chartHeight(total: string, data: ReportSummary): number {
    const max = Math.max(0, ...(data.daily_sales ?? []).map((day) => Number(day.total)));
    if (max <= 0) return 4;
    return Math.max(6, Math.round((Number(total) / max) * 100));
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
}
