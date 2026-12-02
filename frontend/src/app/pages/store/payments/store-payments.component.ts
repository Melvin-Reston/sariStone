import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  errorMessage,
  formatDate,
  invoiceStatusLabel,
  invoiceStatusTone,
  paymentStatusLabel,
  paymentStatusTone,
  peso,
  todayIso,
} from '../../../core/helpers';
import { Invoice, Payment, PaymentSettings } from '../../../core/models';
import { StoreApiService } from '../../../core/store-api.service';
import { RowMenuComponent, RowMenuItem } from '../../../shared/row-menu.component';

@Component({
  selector: 'app-store-payments',
  imports: [FormsModule, RowMenuComponent],
  template: `
    <div class="page-head">
      <h1>Payments &amp; Invoices</h1>
      <p>Your invoices, receipts, and payments.</p>
    </div>

    @if (error()) {
      <div class="error-box" role="alert">{{ error() }}</div>
    }
    @if (notice()) {
      <div class="success-box" role="status">{{ notice() }}</div>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else {
      <div class="stack">
        @if (!selected()) {
          @if (invoices().length === 0) {
            <div class="empty">
              <p><strong>No invoices yet.</strong></p>
              <p>When a payment is due, the invoice will appear here.</p>
            </div>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Plan</th>
                    <th>Amount</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (invoice of invoices(); track invoice.id) {
                    <tr>
                      <td class="nowrap">{{ invoice.invoice_number }}</td>
                      <td>{{ invoice.plan_name }}</td>
                      <td class="amount">{{ pesoFn(invoice.amount) }}</td>
                      <td class="nowrap">{{ formatDateFn(invoice.due_date) }}</td>
                      <td>
                        <span class="pill {{ invoiceStatusToneFn(invoice.status, invoice.is_overdue) }}">
                          {{ invoiceStatusLabelFn(invoice.status, invoice.is_overdue) }}
                        </span>
                        @if (invoice.latest_payment_status === 'pending') {
                          <span class="pill amber">Waiting for confirmation</span>
                        }
                      </td>
                      <td><app-row-menu [label]="'Actions for invoice ' + invoice.invoice_number" [items]="invoiceMenu(invoice)"></app-row-menu></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        } @else if (selected(); as detail) {
          <button class="btn btn-small" type="button" (click)="close()">← All invoices</button>

          <section class="receipt" aria-label="Receipt">
            <div class="row-between">
              <h2>Receipt {{ detail.invoice.invoice_number }}</h2>
              <span class="pill {{ invoiceStatusToneFn(detail.invoice.status, detail.invoice.is_overdue) }}">
                {{ invoiceStatusLabelFn(detail.invoice.status, detail.invoice.is_overdue) }}
              </span>
            </div>
            <div class="receipt-row"><span>Plan</span><strong>{{ detail.invoice.plan_name }}</strong></div>
            <div class="receipt-row"><span>Amount</span><strong class="amount">{{ pesoFn(detail.invoice.amount) }}</strong></div>
            <div class="receipt-row"><span>Period</span><span>{{ formatDateFn(detail.invoice.period_start) }} – {{ formatDateFn(detail.invoice.period_end) }}</span></div>
            <div class="receipt-row"><span>Issued</span><span>{{ formatDateFn(detail.invoice.issued_at) }}</span></div>
            <div class="receipt-row"><span>Due</span><span>{{ formatDateFn(detail.invoice.due_date) }}</span></div>
            @if (detail.invoice.status === 'paid' && detail.invoice.paid_at) {
              <div class="receipt-row"><span>Paid</span><span>{{ formatDateFn(detail.invoice.paid_at) }}</span></div>
            }
            @if (detail.invoice.status === 'void' && detail.invoice.void_reason) {
              <div class="receipt-row"><span>Void reason</span><span>{{ detail.invoice.void_reason }}</span></div>
            }
          </section>

          <!-- Payment history -->
          <section class="card" aria-label="Payment history">
            <h2>Payment history</h2>
            @if (detail.payments.length === 0) {
              <p class="muted">No payments sent for this invoice yet.</p>
            } @else {
              <div class="list">
                @for (payment of detail.payments; track payment.id) {
                  <div class="list-item">
                    <span class="title">{{ pesoFn(payment.amount) }} · Ref. {{ payment.reference_number }}</span>
                    <span><span class="pill {{ paymentStatusToneFn(payment.status) }}">{{ paymentStatusLabelFn(payment.status) }}</span></span>
                    <span class="muted">Paid on {{ formatDateFn(payment.paid_on) }}</span>
                    @if (payment.status === 'rejected' && payment.rejection_reason) {
                      <span>Reason: {{ payment.rejection_reason }}</span>
                    }
                    @if (payment.note) {
                      <span class="muted">{{ payment.note }}</span>
                    }
                  </div>
                }
              </div>
            }
          </section>

          <!-- Pay flow: shown for an unpaid invoice with no payment waiting -->
          @if (detail.invoice.status === 'unpaid' && detail.invoice.latest_payment_status !== 'pending') {
            <section class="card" aria-label="Pay this invoice">
              <h2>Pay {{ pesoFn(detail.invoice.amount) }}</h2>
              @if (paymentInfo(); as info) {
                @if (info.has_qr) {
                  <p><strong>{{ info.label || 'Scan to pay' }}</strong></p>
                  @if (qrUrl()) {
                    <img class="qr-image" [src]="qrUrl()" alt="Payment QR code" />
                  }
                  @if (info.account_name) {
                    <p>Account name: <strong>{{ info.account_name }}</strong></p>
                  }
                  @if (info.instructions) {
                    <p>{{ info.instructions }}</p>
                  }
                } @else {
                  <div class="banner amber">
                    <p><strong>No payment QR code has been set yet.</strong> Please contact the administrator before paying.</p>
                  </div>
                }
              }
              <form (ngSubmit)="submitPayment()" novalidate>
                <div class="field">
                  <label for="reference">Reference number</label>
                  <input id="reference" type="text" name="reference" [(ngModel)]="referenceNumber" required />
                </div>
                <div class="field">
                  <label for="paid_on">Date paid</label>
                  <input id="paid_on" type="date" name="paid_on" [(ngModel)]="paidOn" required />
                </div>
                <div class="field">
                  <label for="screenshot">Payment screenshot (PNG, JPG or WEBP, up to 2 MB)</label>
                  <input id="screenshot" type="file" name="screenshot" accept="image/png,image/jpeg,image/webp" (change)="onFile($event)" required />
                </div>
                <div class="field">
                  <label for="note">Note (optional)</label>
                  <input id="note" type="text" name="note" [(ngModel)]="note" />
                </div>
                <button class="btn btn-primary btn-block" type="submit" [disabled]="sending() || !referenceNumber || !screenshotFile">Send payment for confirmation</button>
              </form>
            </section>
          } @else if (detail.invoice.latest_payment_status === 'pending') {
            <div class="banner amber">
              <p><strong>Waiting for confirmation.</strong> Your payment was sent and is being checked. You will see the result here.</p>
            </div>
          }
        }
      </div>
    }
  `,
})
export class StorePaymentsComponent {
  private readonly api = inject(StoreApiService);

  protected readonly invoices = signal<Invoice[]>([]);
  protected readonly selected = signal<{ invoice: Invoice; payments: Payment[] } | null>(null);
  protected readonly paymentInfo = signal<PaymentSettings | null>(null);
  protected readonly qrUrl = signal('');
  protected readonly loading = signal(true);
  protected readonly sending = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected referenceNumber = '';
  protected paidOn = todayIso();
  protected note = '';
  protected screenshotFile: File | null = null;

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.api.listInvoices().subscribe({
      next: (response) => {
        this.invoices.set(response.items);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected invoiceMenu(invoice: Invoice): RowMenuItem[] {
    return [{ label: 'View receipt', onSelect: () => this.open(invoice.id) }];
  }

  protected open(id: number): void {
    this.error.set('');
    this.notice.set('');
    this.api.getInvoice(id).subscribe({
      next: (detail) => {
        this.selected.set(detail);
        this.referenceNumber = '';
        this.note = '';
        this.paidOn = todayIso();
        this.screenshotFile = null;
        this.setQrUrl('');
        this.api.getPaymentInfo().subscribe({
          next: (info) => {
            this.paymentInfo.set(info);
            if (info.has_qr) {
              this.api.paymentQrImage().subscribe({
                next: (blob) => this.setQrUrl(URL.createObjectURL(blob)),
                error: (error) => this.error.set(errorMessage(error)),
              });
            }
          },
          error: (error) => this.error.set(errorMessage(error)),
        });
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected close(): void {
    this.setQrUrl('');
    this.selected.set(null);
    this.refresh();
  }

  protected setQrUrl(url: string): void {
    const current = this.qrUrl();
    if (current) URL.revokeObjectURL(current);
    this.qrUrl.set(url);
  }

  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.screenshotFile = input.files?.[0] ?? null;
  }

  protected submitPayment(): void {
    const detail = this.selected();
    const file = this.screenshotFile;
    if (!detail || !file) return;
    this.error.set('');
    this.sending.set(true);
    const form = new FormData();
    form.set('reference_number', this.referenceNumber);
    form.set('paid_on', this.paidOn);
    form.set('note', this.note);
    form.set('screenshot', file);
    this.api.submitPayment(detail.invoice.id, form).subscribe({
      next: (response) => {
        this.sending.set(false);
        this.notice.set(response.message);
        this.open(detail.invoice.id);
        this.refresh();
      },
      error: (error) => {
        this.sending.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected readonly pesoFn = peso;
  protected readonly formatDateFn = formatDate;
  protected readonly invoiceStatusLabelFn = invoiceStatusLabel;
  protected readonly invoiceStatusToneFn = invoiceStatusTone;
  protected readonly paymentStatusLabelFn = paymentStatusLabel;
  protected readonly paymentStatusToneFn = paymentStatusTone;
}
