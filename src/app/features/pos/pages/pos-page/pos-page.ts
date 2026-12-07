import { Component, OnInit, effect, inject, signal } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { OfflineService } from '../../../../core/offline/offline.service';
import { AppButton, AppDialog, AppMessage, AppSkeleton } from '../../../../shared/ui';
import { MenuPanel } from '../../components/menu-panel/menu-panel';
import { OfflinePos } from '../../components/offline/offline-pos';
import { OfflineSalesList } from '../../components/offline/offline-sales-list';
import { OrderTicket } from '../../components/order-ticket/order-ticket';
import { PosHeader } from '../../components/pos-header/pos-header';
import { TableSelector } from '../../components/table-selector/table-selector';
import { PosPaymentService } from '../../services/pos-payment.service';
import { PosCartStore } from '../../state/pos-cart.store';
import { PosOrderStore } from '../../state/pos-order.store';

/**
 * Orders / POS page. Header on top; tables | menu | order below. On a tablet the order panel becomes a drawer
 * opened from the header. Live: server push hints refresh it at once; polling every 10 s is the fallback.
 * Offline (API unreachable): the offline till takes over.
 */
@Component({
  selector: 'app-pos-page',
  imports: [AppButton, AppDialog, AppMessage, AppSkeleton, PosHeader, TableSelector, MenuPanel, OrderTicket, OfflinePos, OfflineSalesList],
  providers: [PosOrderStore, PosCartStore, PosPaymentService],
  template: `
    <app-pos-header (openCart)="drawerOpen.set(true)" />

    @if (!offline.reachable()) {
      <app-offline-pos />
    } @else if (store.loadError(); as err) {
      <app-message severity="error">
        {{ err }}
        <app-button label="Retry" [text]="true" size="small" (clicked)="store.load()" />
      </app-message>
    } @else if (store.loading()) {
      <div class="pos">
        <app-skeleton height="100%" borderRadius="14px" />
        <app-skeleton height="100%" borderRadius="14px" />
        @if (!compact()) { <app-skeleton height="100%" borderRadius="14px" /> }
      </div>
    } @else {
      @if (offline.waiting().length || offline.failed().length) {
        <app-message [severity]="offline.failed().length ? 'warn' : 'info'" class="offline-note">
          {{ offline.waiting().length }} offline sale(s) waiting to sync, {{ offline.failed().length }} need a manager.
          <app-button [label]="showOffline() ? 'Hide' : 'Show'" [text]="true" size="small" (clicked)="showOffline.set(!showOffline())" />
        </app-message>
      }
      @if (showOffline()) {
        <section class="offline-list"><app-offline-sales-list /></section>
      }
      <div class="pos" [class.compact]="compact()">
        <app-table-selector />
        <app-menu-panel />
        @if (!compact()) {
          <app-order-ticket />
        }
      </div>
    }

    @if (compact()) {
      <app-dialog header="Order" position="right" width="min(440px, 100vw)" [visible]="drawerOpen()" (visibleChange)="drawerOpen.set($event)">
        <app-order-ticket class="in-drawer" />
      </app-dialog>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .offline-note { margin-bottom: 0.75rem; }
    .offline-list {
      margin-bottom: 1rem;
      padding: 1rem 1.1rem;
      background: var(--app-surface-0);
      border-radius: var(--app-radius);
      box-shadow: var(--app-card-shadow);
    }
    .pos {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(230px, 1fr) minmax(340px, 2fr) minmax(340px, 1.4fr);
      gap: 1rem;
      &.compact { grid-template-columns: minmax(220px, 1fr) minmax(320px, 2fr); }
    }
    .in-drawer { box-shadow: none; border: 0; }
    @media (max-width: 700px) {
      .pos.compact { grid-template-columns: 1fr; }
    }
  `,
})
export class PosPage implements OnInit {
  readonly store = inject(PosOrderStore);
  readonly offline = inject(OfflineService);
  readonly showOffline = signal(false);
  readonly drawerOpen = signal(false);

  /** Tablet and smaller: the order panel moves into a drawer so the menu keeps its room. */
  readonly compact = toSignal(inject(BreakpointObserver).observe('(max-width: 1100px)').pipe(map((r) => r.matches)), { initialValue: false });

  constructor() {
    // Picking a table on a tablet opens the order drawer, so the waiter sees what they are adding to.
    let last: number | null = null;
    effect(() => {
      const id = this.store.selectedSessionId();
      if (id !== null && id !== last && this.compact()) this.drawerOpen.set(true);
      last = id;
    });
  }

  ngOnInit(): void {
    this.store.load();
  }
}
