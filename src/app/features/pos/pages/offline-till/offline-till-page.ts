import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OfflineService } from '../../../../core/offline/offline.service';
import { AppMessage } from '../../../../shared/ui';
import { OfflinePos } from '../../components/offline/offline-pos';
import { OfflineSalesList } from '../../components/offline/offline-sales-list';

/**
 * /orders for staff who may sell offline but not take table orders (the Cashier role: offline.sell).
 * While the server answers, it explains the page and lists this device's offline sales; when the server cannot be
 * reached, it becomes the offline till. It never loads the POS order data, which a cashier is not allowed to read.
 */
@Component({
  selector: 'app-offline-till-page',
  imports: [RouterLink, AppMessage, OfflinePos, OfflineSalesList],
  template: `
    @if (!offline.reachable()) {
      <app-offline-pos />
    } @else {
      <section class="card">
        <h2><i class="mi mi-wifi_off"></i> Offline till</h2>
        <p>
          When the internet or the server goes down, this page turns into the offline till: cash takeaway and walk-in
          sales from the menu saved on this device. They sync by themselves when the connection is back.
        </p>
        @if (offline.blockedReason(); as why) {
          <app-message severity="warn">{{ why }}</app-message>
        } @else {
          <app-message severity="success">This device is ready to sell offline.</app-message>
        }
        <p class="muted">While online, take payments under <a routerLink="/bills">Bills</a>.</p>
      </section>
      @if (offline.sales().length) {
        <section class="card"><app-offline-sales-list /></section>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; height: 100%; }
    .card {
      padding: 1.1rem 1.25rem;
      background: var(--app-surface-0);
      border-radius: var(--app-radius);
      box-shadow: var(--app-card-shadow);
    }
    h2 { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 0.5rem; font-size: 1.15rem; }
    p { max-width: 62ch; }
  `,
})
export class OfflineTillPage {
  readonly offline = inject(OfflineService);
}
