import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { OfflineSaleResponse } from '../../core/api/api.models';
import { OfflineApiService } from '../../core/api/offline-api.service';
import { toApiError } from '../../core/http/api-error';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppButton, AppMessage, AppTag } from '../../shared/ui';

/**
 * Manager view of sales made on the POS while the server was unreachable: the provisional receipt number the customer has,
 * the official invoice number issued at sync, and any difference between what the device charged and the server's total.
 */
@Component({
  selector: 'app-offline-sales-page',
  imports: [FormsModule, MatSlideToggle, DhakaPipe, TakaPipe, AppButton, AppMessage, AppTag],
  template: `
    <div class="page-head">
      <div>
        <h1>Offline sales</h1>
        <p>Cash sales made while the server could not be reached. Match a customer's provisional receipt to its VAT invoice here.</p>
      </div>
      <div class="tools">
        <mat-slide-toggle [ngModel]="mismatchOnly()" (ngModelChange)="mismatchOnly.set($event); load()">Only differences</mat-slide-toggle>
        <app-button icon="mi mi-refresh" [text]="true" ariaLabel="Refresh" (clicked)="load()" />
      </div>
    </div>

    @if (error()) { <app-message severity="error">{{ error() }}</app-message> }

    <section class="card">
      <table>
        <thead>
          <tr><th>Sold</th><th>Provisional receipt</th><th>VAT invoice</th><th>For</th><th>Cashier</th><th>Synced by</th>
            <th class="num">Device total</th><th class="num">Server total</th><th class="num">Cash</th><th>Status</th></tr>
        </thead>
        <tbody>
          @for (s of rows(); track s.offlineSaleId) {
            <tr [class.diff]="s.mismatch">
              <td>{{ s.occurredAt | dhaka: 'dd MMM, h:mm a' }}</td>
              <td class="mono">{{ s.provisionalNumber }}</td>
              <td class="mono">{{ s.invoiceNumber ?? '—' }}</td>
              <td>{{ s.orderType === 'DineIn' ? 'Dine-in' + (s.tableLabel ? ' · ' + s.tableLabel : '') : 'Takeaway' }}</td>
              <td>{{ s.cashierName ?? '—' }}</td>
              <td>{{ s.syncedByName ?? '—' }}<br /><small>{{ s.receivedAt | dhaka: 'dd MMM, h:mm a' }}</small></td>
              <td class="num">{{ s.deviceTotal | taka }}</td>
              <td class="num">{{ s.serverTotal === null ? '—' : (s.serverTotal | taka) }}</td>
              <td class="num">{{ s.cashReceived | taka }}</td>
              <td>
                <app-tag [value]="s.status === 'Processing' ? 'Not finished' : s.status" [severity]="s.status === 'Synced' ? 'success' : s.status === 'Cancelled' ? 'secondary' : 'warn'" />
                @if (s.mismatch) { <small class="warn">Totals differ</small> }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="10" class="muted">{{ loading() ? 'Loading…' : 'No offline sales.' }}</td></tr>
          }
        </tbody>
      </table>
      @if (total() > rows().length) { <p class="muted">Showing the latest {{ rows().length }} of {{ total() }}.</p> }
    </section>
  `,
  styles: `
    .tools { display: flex; align-items: center; gap: 0.75rem; }
    .card { padding: 1rem 1.1rem; background: var(--app-surface-0); border-radius: var(--app-radius); box-shadow: var(--app-card-shadow); overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    th { text-align: left; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--app-text-muted-color); padding: 0.4rem; white-space: nowrap; }
    td { padding: 0.5rem 0.4rem; border-top: 1px solid var(--app-surface-100); vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .mono { font-family: ui-monospace, monospace; font-size: 0.8rem; white-space: nowrap; }
    small { color: var(--app-text-muted-color); }
    .warn { display: block; color: #9a3412; }
    tr.diff td { background: #fff7ed; }
    .muted { color: var(--app-text-muted-color); text-align: center; padding: 1rem; }
  `,
})
export class OfflineSalesPage {
  private readonly api = inject(OfflineApiService);
  readonly rows = signal<OfflineSaleResponse[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly mismatchOnly = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list({ mismatchOnly: this.mismatchOnly() || undefined, pageSize: 200 }).subscribe({
      next: (r) => {
        this.rows.set(r.items);
        this.total.set(r.totalCount);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(toApiError(err).message);
        this.loading.set(false);
      },
    });
  }
}
