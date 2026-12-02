// Offline sales queue (Batch 6). Only sales are queued, in
// localStorage — no service worker, no IndexedDB. When a sale cannot
// reach the server, its payload (with its client_sale_key) is saved,
// the cart clears, and the queue is sent in order when the phone is
// back online. A sale the server refuses stays visible with its reason
// and is never silently dropped.
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HelperApiService } from './helper-api.service';
import { errorMessage, isOfflineError } from './helpers';
import { StoreApiService } from './store-api.service';

export const OFFLINE_QUEUE_KEY = 'saristone_offline_sales';

export interface QueuedSale {
  client_sale_key: string;
  payload: Record<string, unknown>;
  created_at: string;
  total: number;
  items_count: number;
  status: 'pending' | 'failed';
  error?: string;
}

function readQueue(): QueuedSale[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? (JSON.parse(raw) as QueuedSale[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

@Injectable({ providedIn: 'root' })
export class OfflineQueueService {
  private readonly router = inject(Router);
  private readonly storeApi = inject(StoreApiService);
  private readonly helperApi = inject(HelperApiService);

  private readonly queue = signal<QueuedSale[]>(readQueue());
  readonly items = this.queue.asReadonly();
  private flushing = false;

  pendingCount(): number {
    return this.queue().filter((item) => item.status === 'pending').length;
  }

  enqueue(payload: Record<string, unknown>, total: number, itemsCount: number): void {
    const key = String(payload['client_sale_key'] ?? '');
    if (!key) return;
    const items = this.queue().filter((item) => item.client_sale_key !== key);
    items.push({
      client_sale_key: key,
      payload,
      created_at: new Date().toISOString(),
      total,
      items_count: itemsCount,
      status: 'pending',
    });
    this.save(items);
  }

  discard(clientSaleKey: string): void {
    this.save(this.queue().filter((item) => item.client_sale_key !== clientSaleKey));
  }

  private save(items: QueuedSale[]): void {
    this.queue.set(items);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
    } catch {
      // A full localStorage keeps the queue in memory for this session.
    }
  }

  private send(payload: Record<string, unknown>) {
    // Helpers sell through the helper router, owners through the store router.
    if (this.router.url.startsWith('/helper')) {
      return this.helperApi.createSale(payload);
    }
    return this.storeApi.createSale(payload);
  }

  // Sends queued sales oldest first. A network failure stops the pass
  // (the phone is still offline); the pass is tried once more after a
  // short delay in case the signal only just came back. A server
  // refusal marks that sale failed with the server's message and the
  // rest still go.
  async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        let stoppedForNetwork = false;
        for (const item of this.queue().filter((entry) => entry.status === 'pending')) {
          try {
            await firstValueFrom(this.send(item.payload));
            this.save(this.queue().filter((entry) => entry.client_sale_key !== item.client_sale_key));
          } catch (error) {
            if (isOfflineError(error) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
              stoppedForNetwork = true;
              break;
            }
            this.save(
              this.queue().map((entry) =>
                entry.client_sale_key === item.client_sale_key ? { ...entry, status: 'failed' as const, error: errorMessage(error) } : entry,
              ),
            );
          }
        }
        if (!stoppedForNetwork) break;
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    } finally {
      this.flushing = false;
    }
  }

  // Re-sends one queued sale as-is. A network failure leaves it pending;
  // a server refusal marks it failed with the server's message.
  async retry(clientSaleKey: string): Promise<void> {
    const item = this.queue().find((entry) => entry.client_sale_key === clientSaleKey);
    if (!item) return;
    try {
      await firstValueFrom(this.send(item.payload));
      this.save(this.queue().filter((entry) => entry.client_sale_key !== clientSaleKey));
    } catch (error) {
      if (isOfflineError(error) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        this.save(this.queue().map((entry) => (entry.client_sale_key === clientSaleKey ? { ...entry, status: 'pending' as const } : entry)));
        return;
      }
      this.save(
        this.queue().map((entry) =>
          entry.client_sale_key === clientSaleKey ? { ...entry, status: 'failed' as const, error: errorMessage(error) } : entry,
        ),
      );
    }
  }
}
