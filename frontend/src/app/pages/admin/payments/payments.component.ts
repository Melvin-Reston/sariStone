import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage, formatDate, invoiceStatusLabel, invoiceStatusTone, paymentStatusLabel, paymentStatusTone, peso, todayIso } from '../../../core/helpers';
import { Invoice, Payment } from '../../../core/models';
import { AdminApiService } from '../../../core/admin-api.service';
import { DropdownComponent, DropdownOption } from '../../../shared/dropdown.component';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-payments',
  imports: [FormsModule, DropdownComponent, RowMenuComponent],
  template: `
    <div class="page-head">
      <p class="dash-crumb">SariStone <span aria-hidden="true">/</span> <strong>Payments</strong></p>
      <h1>Payments &amp; Invoices</h1>
      <p>Review QR payments, record payments by hand, and view invoices.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    <div class="tabs" role="tablist">
      <button type="button" role="tab" [attr.aria-selected]="tab() === 'payments'" [class.active]="tab() === 'payments'" (click)="tab.set('payments')">Payments</button>
      <button type="button" role="tab" [attr.aria-selected]="tab() === 'invoices'" [class.active]="tab() === 'invoices'" (click)="tab.set('invoices')">Invoices</button>
    </div>

    @if (tab() === 'payments') {
      <form class="search-row" (ngSubmit)="refreshPayments()">
        <app-dropdown name="status" variant="compact" ariaLabel="Payment status" [options]="paymentStatusOptions" [(ngModel)]="paymentStatus"></app-dropdown>
        <button class="btn" type="submit">Filter</button>
      </form>

      @if (loadingPayments()) {
        <p>Loading…</p>
      } @else if (payments().length === 0) {
        <div class="empty">
          <p><strong>No payments found.</strong></p>
        </div>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Store</th>
                <th>Amount</th>
                <th>Reference</th>
                <th>Paid on</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (payment of payments(); track payment.id) {
                <tr>
                  <td><strong>{{ payment.store_name }}</strong><br /><span class="muted">{{ payment.invoice_number }}</span></td>
                  <td class="amount">{{ pesoFn(payment.amount) }}</td>
                  <td>{{ payment.reference_number }}</td>
                  <td class="nowrap">{{ formatDateFn(payment.paid_on) }}</td>
                  <td><span class="pill {{ paymentStatusToneFn(payment.status) }}">{{ paymentStatusLabelFn(payment.status) }}</span></td>
                  <td><app-row-menu [label]="'Actions for payment from ' + payment.store_name" [items]="paymentMenu(payment)"></app-row-menu></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (selectedPayment(); as payment) {
        <section class="card detail-panel" aria-label="Review payment">
          <div class="row-between">
            <h2>Review payment</h2>
            <button class="btn btn-small" type="button" (click)="closeReview()">Close</button>
          </div>
          <div class="receipt-row"><span>Store</span><strong>{{ payment.store_name }}</strong></div>
          <div class="receipt-row"><span>Invoice</span><span>{{ payment.invoice_number }}</span></div>
          <div class="receipt-row"><span>Amount</span><strong class="amount">{{ pesoFn(payment.amount) }}</strong></div>
          <div class="receipt-row"><span>Reference</span><span>{{ payment.reference_number }}</span></div>
          <div class="receipt-row"><span>Paid on</span><span>{{ formatDateFn(payment.paid_on) }}</span></div>
          <div class="receipt-row"><span>Sent by</span><span>{{ payment.source === 'store' ? 'Store (QR payment)' : 'Admin (by hand)' }}</span></div>
          @if (payment.note) {
            <div class="receipt-row"><span>Note</span><span>{{ payment.note }}</span></div>
          }
          @if (payment.status === 'rejected' && payment.rejection_reason) {
            <div class="receipt-row"><span>Rejection reason</span><span>{{ payment.rejection_reason }}</span></div>
          }
          @if (screenshotUrl()) {
            <img class="qr-image" [src]="screenshotUrl()" alt="Payment screenshot" />
          }

          @if (payment.status === 'pending') {
            <div class="stack">
              <button class="btn btn-primary btn-block" type="button" (click)="confirm(payment)">Confirm payment</button>
              <div class="field">
                <label for="reject_reason">Rejection reason</label>
                <input id="reject_reason" type="text" name="reject_reason" [(ngModel)]="rejectReason" required />
                <span class="hint">At least 5 characters. The store sees this reason.</span>
              </div>
              <button class="btn btn-block" type="button" (click)="reject(payment)" [disabled]="rejectReason.trim().length < 5">Reject payment</button>
            </div>
          }
        </section>
      }

      <section class="card">
        <h2>Record a payment by hand</h2>
        <p class="muted">The amount is the invoice amount. Use this when a store paid outside the app.</p>
        <div class="field">
          <label for="invoice_id">Invoice</label>
          <app-dropdown name="invoice_id" inputId="invoice_id" ariaLabel="Invoice" placeholder="Choose an invoice" [options]="invoiceOptions()" [(ngModel)]="handInvoiceId"></app-dropdown>
        </div>
        <div class="field">
          <label for="hand_reference">Reference number</label>
          <input id="hand_reference" type="text" name="hand_reference" [(ngModel)]="handReference" required />
        </div>
        <div class="field">
          <label for="hand_paid_on">Date paid</label>
          <input id="hand_paid_on" type="date" name="hand_paid_on" [(ngModel)]="handPaidOn" required />
        </div>
        <div class="field">
          <label for="hand_screenshot">Screenshot (optional, PNG, JPG or WEBP, up to 2 MB)</label>
          <input id="hand_screenshot" type="file" name="hand_screenshot" accept="image/png,image/jpeg,image/webp" (change)="onHandFile($event)" />
        </div>
        <div class="field">
          <label for="hand_note">Note (optional)</label>
          <input id="hand_note" type="text" name="hand_note" [(ngModel)]="handNote" />
        </div>
        <button class="btn btn-primary btn-block" type="button" (click)="recordHandPayment()" [disabled]="!handInvoiceId || !handReference">Record payment</button>
      </section>
    } @else {
      <form class="search-row" (ngSubmit)="refreshInvoices()">
        <app-dropdown name="invoice_status" variant="compact" ariaLabel="Invoice status" [options]="invoiceStatusOptions" [(ngModel)]="invoiceStatus"></app-dropdown>
        <button class="btn" type="submit">Filter</button>
      </form>

      @if (loadingInvoices()) {
        <p>Loading…</p>
      } @else if (invoices().length === 0) {
        <div class="empty">
          <p><strong>No invoices found.</strong></p>
        </div>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Store</th>
                <th>Amount</th>
                <th>Due</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              @for (invoice of invoices(); track invoice.id) {
                <tr>
                  <td class="nowrap">{{ invoice.invoice_number }}</td>
                  <td>{{ invoice.store_name }}</td>
                  <td class="amount">{{ pesoFn(invoice.amount) }}</td>
                  <td class="nowrap">{{ formatDateFn(invoice.due_date) }}</td>
                  <td><span class="pill {{ invoiceStatusToneFn(invoice.status, invoice.is_overdue) }}">{{ invoiceStatusLabelFn(invoice.status, invoice.is_overdue) }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    }
  `,
})
export class PaymentsComponent {
  private readonly api = inject(AdminApiService);

  protected readonly tab = signal<'payments' | 'invoices'>('payments');
  protected readonly payments = signal<Payment[]>([]);
  protected readonly invoices = signal<Invoice[]>([]);
  protected readonly selectedPayment = signal<Payment | null>(null);
  protected readonly screenshotUrl = signal('');
  protected readonly loadingPayments = signal(true);
  protected readonly loadingInvoices = signal(true);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly paymentStatusOptions: DropdownOption[] = [
    { value: '', label: 'All statuses' },
    { value: 'pending', label: 'Waiting for confirmation' },
    { value: 'confirmed', label: 'Confirmed' },
    { value: 'rejected', label: 'Rejected' },
  ];

  protected readonly invoiceStatusOptions: DropdownOption[] = [
    { value: '', label: 'All statuses' },
    { value: 'unpaid', label: 'Unpaid' },
    { value: 'paid', label: 'Paid' },
    { value: 'void', label: 'Void' },
  ];

  protected paymentStatus = '';
  protected invoiceStatus = '';
  protected rejectReason = '';

  protected handInvoiceId: number | null = null;
  protected handReference = '';
  protected handPaidOn = todayIso();
  protected handNote = '';
  protected handFile: File | null = null;

  constructor() {
    this.refreshPayments();
    this.refreshInvoices();
  }

  protected unpaidInvoices(): Invoice[] {
    return this.invoices().filter((invoice) => invoice.status === 'unpaid');
  }

  protected refreshPayments(): void {
    this.api.listPayments({ status: this.paymentStatus }).subscribe({
      next: (response) => {
        this.payments.set(response.items);
        this.loadingPayments.set(false);
      },
      error: (error) => {
        this.loadingPayments.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected refreshInvoices(): void {
    this.api.listInvoices({ status: this.invoiceStatus }).subscribe({
      next: (response) => {
        this.invoices.set(response.items);
        this.loadingInvoices.set(false);
      },
      error: (error) => {
        this.loadingInvoices.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected paymentMenu(payment: Payment): RowMenuItem[] {
    return [{ label: 'Review', onSelect: () => this.selectPayment(payment) }];
  }

  protected selectPayment(payment: Payment): void {
    this.error.set('');
    this.notice.set('');
    this.rejectReason = '';
    this.setScreenshotUrl('');
    this.selectedPayment.set(payment);
    if (payment.has_screenshot) {
      this.api.paymentScreenshot(payment.id).subscribe({
        next: (blob) => this.setScreenshotUrl(URL.createObjectURL(blob)),
        error: () => undefined,
      });
    }
  }

  protected closeReview(): void {
    this.setScreenshotUrl('');
    this.selectedPayment.set(null);
  }

  protected setScreenshotUrl(url: string): void {
    const current = this.screenshotUrl();
    if (current) URL.revokeObjectURL(current);
    this.screenshotUrl.set(url);
  }

  protected confirm(payment: Payment): void {
    this.api.confirmPayment(payment.id).subscribe({
      next: () => {
        this.notice.set('Payment confirmed.');
        this.closeReview();
        this.refreshPayments();
        this.refreshInvoices();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected reject(payment: Payment): void {
    this.api.rejectPayment(payment.id, this.rejectReason).subscribe({
      next: () => {
        this.notice.set('Payment rejected. The store can send it again.');
        this.closeReview();
        this.refreshPayments();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected onHandFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.handFile = input.files?.[0] ?? null;
  }

  protected recordHandPayment(): void {
    if (!this.handInvoiceId || !this.handReference) return;
    this.error.set('');
    const form = new FormData();
    form.set('reference_number', this.handReference);
    form.set('paid_on', this.handPaidOn);
    form.set('note', this.handNote);
    if (this.handFile) {
      form.set('screenshot', this.handFile);
    }
    this.api.recordPayment(this.handInvoiceId, form).subscribe({
      next: () => {
        this.notice.set('Payment recorded.');
        this.handReference = '';
        this.handNote = '';
        this.handFile = null;
        this.refreshPayments();
        this.refreshInvoices();
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected invoiceOptions(): DropdownOption[] {
    return this.unpaidInvoices().map((invoice) => ({
      value: invoice.id,
      label: invoice.invoice_number,
      meta: `${invoice.store_name} — ${this.pesoFn(invoice.amount)}`,
    }));
  }

  protected readonly paymentStatusLabelFn = paymentStatusLabel;
  protected readonly paymentStatusToneFn = paymentStatusTone;
  protected readonly invoiceStatusLabelFn = invoiceStatusLabel;
  protected readonly invoiceStatusToneFn = invoiceStatusTone;
}
