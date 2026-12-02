// Small helpers used by many pages.
import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Audience, BillingCycle, FieldErrors, InvoiceStatus, PaymentStatus, Plan, SubscriptionStatus } from './models';

// Turns any failed request into a message a person can read.
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      // No response at all: when the browser itself says offline, say
      // so plainly; when online, the server is the thing not answering.
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 'You are offline.';
      }
      return 'Cannot reach the server. Check that the backend is running.';
    }
    if (error.error && typeof error.error.message === 'string') {
      return error.error.message;
    }
  }
  return 'Something went wrong. Please try again.';
}

// True when a request never reached the server (no response at all).
export function isOfflineError(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 0;
}

// For writes that stay online-only (voids, utang payments, adjustments):
// a network failure is reported plainly as being offline.
export function writeErrorMessage(error: unknown): string {
  if (isOfflineError(error) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return 'You are offline.';
  }
  return errorMessage(error);
}

// A key for one sale, so sending the same sale twice only records it once.
export function newSaleKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sale-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
}

// The per-field messages from a failed request, or an empty object.
export function fieldErrors(error: unknown): FieldErrors {
  if (error instanceof HttpErrorResponse && error.error && error.error.errors) {
    return error.error.errors as FieldErrors;
  }
  return {};
}

// Builds ?search=...&page=... and leaves out empty values.
export function toParams(values: Record<string, string | number | null | undefined>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') {
      params = params.set(key, String(value));
    }
  }
  return params;
}

export function roleLabel(role: string): string {
  if (role === 'system') {
    return 'Automatic';
  }
  return role === 'super_user' ? 'Super User' : 'Admin';
}

// "100.00" -> "₱100.00", "1250.5" -> "₱1,250.50". Always two decimals.
const pesoFormatter = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function peso(amount: string | number | null | undefined): string {
  const value = Number(amount ?? 0);
  return '₱' + pesoFormatter.format(value);
}

export function billingCycleLabel(cycle: BillingCycle): string {
  return { monthly: 'Monthly', yearly: 'Yearly', one_time: 'One time' }[cycle];
}

// "₱100.00 / month", "₱1,000.00 / year", or "₱0.00 · 1 month only".
export function planPrice(plan: Pick<Plan, 'price' | 'billing_cycle'> & { duration_months?: number }): string {
  if (plan.billing_cycle === 'monthly') {
    return `${peso(plan.price)} / month`;
  }
  if (plan.billing_cycle === 'yearly') {
    return `${peso(plan.price)} / year`;
  }
  const duration = plan.duration_months ?? 1;
  const months = duration === 1 ? '1 month' : `${duration} months`;
  return `${peso(plan.price)} · ${months} only`;
}

export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['trial', 'active', 'past_due', 'expired', 'cancelled'];

export function subscriptionStatusLabel(status: SubscriptionStatus): string {
  return {
    trial: 'Trial',
    active: 'Active',
    past_due: 'Past due',
    expired: 'Expired',
    cancelled: 'Cancelled',
  }[status];
}

export function subscriptionStatusTone(status: SubscriptionStatus): string {
  return { trial: '', active: 'dark', past_due: 'amber', expired: 'red', cancelled: '' }[status];
}

export function invoiceStatusLabel(status: InvoiceStatus, isOverdue = false): string {
  if (status === 'unpaid') {
    return isOverdue ? 'Overdue' : 'Unpaid';
  }
  return status === 'paid' ? 'Paid' : 'Void';
}

export function invoiceStatusTone(status: InvoiceStatus, isOverdue = false): string {
  if (status === 'unpaid') {
    return isOverdue ? 'red' : 'amber';
  }
  return status === 'paid' ? 'dark' : '';
}

export function paymentStatusLabel(status: PaymentStatus): string {
  return { pending: 'Waiting for confirmation', confirmed: 'Confirmed', rejected: 'Rejected' }[status];
}

export function paymentStatusTone(status: PaymentStatus): string {
  return { pending: 'amber', confirmed: 'dark', rejected: 'red' }[status];
}

export function audienceLabel(audience: Audience): string {
  return { all: 'All stores', free: 'Free only', pro: 'Pro only' }[audience];
}

export function paymentMethodLabel(method: string): string {
  return { cash: 'Cash', gcash: 'GCash', maya: 'Maya', utang: 'Utang' }[method] ?? method;
}

export function saleStatusLabel(status: string): string {
  return status === 'voided' ? 'Voided' : 'Completed';
}

export function saleStatusTone(status: string): string {
  return status === 'voided' ? 'red' : 'dark';
}

export function movementReasonLabel(reason: string): string {
  return {
    sale: 'Sale',
    void: 'Void',
    adjustment: 'Adjustment',
    damaged: 'Damaged',
    expired: 'Expired',
    restock: 'Restock',
    initial: 'Initial stock',
  }[reason] ?? reason;
}

// A date as "Jan 5, 2026" in Manila time.
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return date.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric' });
}

// Days left until a date, counting whole days from today in Manila time.
export function daysLeft(until: string | null | undefined): number | null {
  if (!until) return null;
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila' }));
  today.setHours(0, 0, 0, 0);
  const end = new Date(until);
  end.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - today.getTime()) / 86400000);
}

// A date and time as "Jan 5, 2026, 3:04 PM" in Manila time.
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Today as YYYY-MM-DD, for date boxes.
export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

// Saves a file the API sent (a CSV export) to the Downloads folder.
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// Friendly names for the activity log.
const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.locked': 'Account locked',
  'profile.update': 'Profile updated',
  'password.change': 'Password changed',
  'password.reset_requested': 'Reset link requested',
  'password.reset_completed': 'Password reset',
  'admin.update': 'Admin account edited',
  'admin.enable': 'Admin account enabled',
  'admin.disable': 'Admin account disabled',
  'admin.reset_password': 'Admin password reset',
  'admin.unlock': 'Admin account unlocked',
  'store.create': 'Store created',
  'store.register': 'Store signed up',
  'store.update': 'Store edited',
  'store.restrict': 'Store restricted',
  'store.unrestrict': 'Store unrestricted',
  'store.reset_password': 'Store password reset',
  'settings.payment_qr': 'Payment QR code changed',
  'plan.create': 'Plan created',
  'plan.update': 'Plan edited',
  'plan.activate': 'Plan activated',
  'plan.deactivate': 'Plan deactivated',
  'plan.delete': 'Plan deleted',
  'subscription.create': 'Subscription added',
  'subscription.extend': 'Subscription extended',
  'subscription.cancel': 'Subscription cancelled',
  'subscription.change_plan': 'Plan changed',
  'subscription.expire': 'Subscription expired',
  'invoice.issue': 'Invoice issued',
  'invoice.void': 'Invoice voided',
  'payment.record': 'Payment recorded',
  'payment.confirm': 'Payment confirmed',
  'payment.reject': 'Payment rejected',
  'announcement.create': 'Announcement created',
  'announcement.update': 'Announcement edited',
  'announcement.delete': 'Announcement deleted',
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export function actionTone(action: string): string {
  const red = [
    'store.restrict',
    'auth.locked',
    'admin.disable',
    'subscription.cancel',
    'subscription.expire',
    'payment.reject',
    'invoice.void',
    'plan.delete',
    'announcement.delete',
  ];
  if (red.includes(action)) {
    return 'red';
  }
  if (action.includes('password') || action === 'plan.deactivate') {
    return 'amber';
  }
  return 'dark';
}
