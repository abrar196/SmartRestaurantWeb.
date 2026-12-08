import { Component, OnInit, effect, inject, signal } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { OfflineService } from '../../../../core/offline/offline.service';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppMessage, AppSkeleton } from '../../../../shared/ui';
import { MenuPanel } from '../../components/menu-panel/menu-panel';
import { OfflinePos } from '../../components/offline/offline-pos';
import { OfflineSalesList } from '../../components/offline/offline-sales-list';
import { OpenOrders } from '../../components/open-orders/open-orders';
import { OrderTicket } from '../../components/order-ticket/order-ticket';
import { PosHeader } from '../../components/pos-header/pos-header';
import { TableSelector } from '../../components/table-selector/table-selector';
import { PosPaymentService } from '../../services/pos-payment.service';
import { PosCartStore } from '../../state/pos-cart.store';
import { PosOrderStore } from '../../state/pos-order.store';

/**
 * Orders / POS page. Header with Menu, Tables and Orders tabs; the chosen view on the left and the order panel always
 * on the right. On a tablet the order panel becomes a drawer opened from the header. Live: server push hints refresh
 * it at once; polling every 10 s is the fallback. Offline (API unreachable): the offline till takes over.
 */
@Component({
  selector: 'app-pos-page',
  imports: [TakaPipe, AppButton, AppDialog, AppMessage, AppSkeleton, PosHeader, TableSelector, MenuPanel, OpenOrders, OrderTicket, OfflinePos, OfflineSalesList],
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
      <div class="pos" [class.compact]="compact()">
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
        @switch (store.view()) {
          @case ('tables') { <app-table-selector class="main" /> }
          @case ('orders') { <app-open-orders class="main" /> }
          @default { <app-menu-panel class="main" /> }
        }
        @if (!compact()) {
          <app-order-ticket />
        }
      </div>
      <!-- Narrow screen: the order lives in a drawer, so this bar keeps it in sight and opens it. -->
      @if (compact() && store.cartCount() > 0) {
        <button type="button" class="order-bar" (click)="drawerOpen.set(true)">
          <span class="ob-count">{{ store.cartCount() }}</span>
          <span class="ob-text"><strong>View order</strong><small>Review and send to kitchen</small></span>
          <strong class="ob-total">{{ store.cartEstimate()?.total ?? store.cartTotal() | taka }}</strong>
          <i class="mi mi-chevron_right"></i>
        </button>
      }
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
      grid-template-columns: minmax(0, 1fr) clamp(360px, 30vw, 430px);
      gap: 1rem;
      &.compact { grid-template-columns: minmax(0, 1fr); }
    }
    .main { min-height: 0; }
    .order-bar {
      flex: none;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-top: 0.75rem;
      padding: 0.6rem 0.9rem;
      border: 0;
      border-radius: 14px;
      background: var(--app-primary-color);
      color: var(--app-primary-contrast-color);
      font: inherit;
      text-align: left;
      cursor: pointer;
      box-shadow: 0 8px 20px -10px var(--app-primary-600);
      &:focus-visible { outline: 3px solid var(--app-primary-300); outline-offset: 2px; }
      i { font-size: 1.4rem; }
    }
    .ob-count {
      min-width: 30px;
      height: 30px;
      padding: 0 0.4rem;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      background: rgba(255, 255, 255, 0.22);
    }
    .ob-text { flex: 1; display: flex; flex-direction: column; line-height: 1.2; small { opacity: 0.85; font-size: 0.75rem; } }
    .ob-total { font-size: 1.05rem; font-variant-numeric: tabular-nums; }
    .in-drawer { box-shadow: none; border: 0; height: 100%; }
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
    // Picking a table or ticket on a tablet opens the order drawer, so the waiter sees what they are adding to.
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
