import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LocalSale, OfflineService } from '../../../../core/offline/offline.service';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppTag } from '../../../../shared/ui';
import { OfflineReceipt } from './offline-receipt';

/** Offline sales kept on this device: waiting, sent (with the official invoice number), or refused by the server. */
@Component({
  selector: 'app-offline-sales-list',
  imports: [DatePipe, TakaPipe, AppButton, AppTag, OfflineReceipt],
  template: `
    <h2>Offline sales on this device</h2>
    @if (offline.sales().length === 0) {
      <p class="muted">No offline sales.</p>
    } @else {
      <table class="list">
        <thead><tr><th>Time</th><th>Receipt</th><th>For</th><th class="num">Total</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (s of offline.sales(); track s.clientSaleId) {
            <tr [class.cancelled]="s.cancelled">
              <td>{{ s.occurredAt | date: 'dd MMM, h:mm a' }}</td>
              <td class="mono">{{ s.provisionalNumber }}</td>
              <td>{{ s.orderType === 'DineIn' ? 'Dine-in' + (s.tableLabel ? ' · ' + s.tableLabel : '') : 'Takeaway' }}</td>
              <td class="num">{{ s.totals.total | taka }}</td>
              <td>
                @switch (s.status) {
                  @case ('waiting') { <app-tag [value]="s.cancelled ? 'Cancel waiting to sync' : 'Waiting to sync'" severity="warn" /> }
                  @case ('syncing') { <app-tag value="Sending…" severity="info" /> }
                  @case ('synced') {
                    <app-tag [value]="s.cancelled ? 'Cancelled' : 'Invoice ' + (s.invoiceNumber ?? '')" [severity]="s.cancelled ? 'secondary' : 'success'" />
                    @if (s.mismatch) { <small class="warn">Server total {{ s.serverTotal | taka }}: check with a manager</small> }
                  }
                  @case ('failed') { <app-tag value="Needs a manager" severity="danger" /><small class="warn">{{ s.error }}</small> }
                }
              </td>
              <td class="actions">
                <app-button icon="mi mi-print" [text]="true" size="small" ariaLabel="Reprint receipt" (clicked)="reprint(s)" />
                @if ((s.status === 'waiting' || s.status === 'failed') && !s.cancelled) {
                  <app-button label="Cancel" severity="danger" [text]="true" size="small" (clicked)="cancel(s)" />
                }
                @if (s.status === 'failed') {
                  <app-button label="Retry" [text]="true" size="small" (clicked)="offline.retry(s.clientSaleId)" />
                  <app-button label="Remove" severity="secondary" [text]="true" size="small" (clicked)="discard(s)" />
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    }
    <app-offline-receipt [sale]="printing()" [pack]="offline.pack()" [kitchen]="false" />
  `,
  styles: `
    h2 { font-size: 1rem; font-weight: 700; margin: 0 0 0.6rem; }
    .muted { color: var(--app-text-muted-color); font-size: 0.9rem; }
    .list { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    th { text-align: left; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--app-text-muted-color); padding: 0.3rem 0.4rem; }
    td { padding: 0.4rem; border-top: 1px solid var(--app-surface-100); vertical-align: middle; }
    .num { text-align: right; white-space: nowrap; }
    .mono { font-family: ui-monospace, monospace; font-size: 0.8rem; }
    .warn { display: block; margin-top: 0.15rem; color: #9a3412; font-size: 0.75rem; }
    .actions { white-space: nowrap; text-align: right; }
    tr.cancelled td:not(.actions) { text-decoration: line-through; opacity: 0.7; }
  `,
})
export class OfflineSalesList {
  readonly offline = inject(OfflineService);
  readonly printing = signal<LocalSale | null>(null);

  reprint(s: LocalSale): void {
    this.printing.set(s);
    // window.print() waits for the print dialog; clearing afterwards keeps only one receipt in the page for the next print.
    setTimeout(() => {
      window.print();
      this.printing.set(null);
    }, 50);
  }

  cancel(s: LocalSale): void {
    if (confirm(`Cancel offline sale ${s.provisionalNumber}? Give the customer their money back. The cancellation is recorded when the system is online.`)) {
      void this.offline.cancel(s.clientSaleId);
    }
  }

  discard(s: LocalSale): void {
    if (confirm(`Remove ${s.provisionalNumber} from this device? Do this only after a manager has entered the sale by hand.`)) {
      void this.offline.discard(s.clientSaleId);
    }
  }
}
