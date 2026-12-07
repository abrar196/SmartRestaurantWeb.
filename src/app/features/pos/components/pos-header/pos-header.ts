import { Component, computed, inject, output } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/live/clock.service';
import { LiveHubService } from '../../../../core/live/live-hub.service';
import { LiveIndicator } from '../../../../shared/components/live-indicator';
import { PosOrderStore } from '../../state/pos-order.store';

/** Top bar of the POS: where and who, the time, what is going on, and how fresh the screen is. */
@Component({
  selector: 'app-pos-header',
  imports: [LiveIndicator],
  template: `
    <header class="bar">
      <div class="who">
        <h1>Point of sale</h1>
        <p>
          <span><i class="mi mi-storefront"></i> {{ outlet() }}</span>
          <span><i class="mi mi-person"></i> {{ cashier() }}</span>
        </p>
      </div>

      <ul class="stats" aria-label="Right now">
        <li><strong>{{ occupied() }}</strong><span>tables in use</span></li>
        <li><strong>{{ store.tablelessSessions().length }}</strong><span>takeaway open</span></li>
        <li><strong>{{ store.activeOrderCount() }}</strong><span>orders open</span></li>
        @if (guestWaiting(); as n) {
          <li class="alert" role="status"><strong><i class="mi mi-smartphone"></i> {{ n }}</strong><span>guest order{{ n === 1 ? '' : 's' }} waiting</span></li>
        }
      </ul>

      <div class="right">
        <div class="time">
          <strong>{{ clock.dhakaTime() }}</strong>
          <span>{{ clock.dhakaDate() }}</span>
        </div>
        <span class="push" [class.on]="live.connected()" [title]="live.connected() ? 'Instant updates on' : 'Instant updates off: checking every few seconds'">
          <i class="mi" [class.mi-bolt]="live.connected()" [class.mi-sync]="!live.connected()"></i>
          {{ live.connected() ? 'Instant' : 'Polling' }}
        </span>
        <app-live-indicator [status]="store.poller.status()" [lastUpdated]="store.poller.lastUpdated()" (refresh)="store.refresh()" />
        <button type="button" class="cart-toggle" (click)="openCart.emit()" [attr.aria-label]="'Open order, ' + store.cartCount() + ' new items'">
          <i class="mi mi-shopping_cart"></i>
          @if (store.cartCount()) { <span class="badge">{{ store.cartCount() }}</span> }
        </button>
      </div>
    </header>
  `,
  styles: `
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem 1.5rem;
      margin-bottom: 0.9rem;
    }
    h1 { margin: 0; font-size: 1.35rem; }
    .who p {
      margin: 0.15rem 0 0;
      display: flex;
      gap: 0.9rem;
      font-size: 0.85rem;
      color: var(--app-text-muted-color);
      i { font-size: 1rem; vertical-align: -3px; }
    }
    .stats {
      flex: 1;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      list-style: none;
      margin: 0;
      padding: 0;
      li {
        display: flex;
        align-items: baseline;
        gap: 0.35rem;
        padding: 0.35rem 0.75rem;
        border-radius: 999px;
        background: var(--app-surface-0);
        border: 1px solid var(--app-surface-200);
        font-size: 0.8rem;
        color: var(--app-text-muted-color);
        strong { font-size: 1rem; color: var(--app-text-color); }
        &.alert {
          background: #f3e6c4;
          border-color: #e6c879;
          color: #4a3510;
          strong { color: #4a3510; }
          i { font-size: 0.95rem; vertical-align: -2px; }
        }
      }
    }
    .right { display: flex; align-items: center; gap: 0.75rem; }
    .time {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      line-height: 1.15;
      strong { font-variant-numeric: tabular-nums; }
      span { font-size: 0.75rem; color: var(--app-text-muted-color); }
    }
    .push {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      font-size: 0.75rem;
      color: var(--app-text-muted-color);
      i { font-size: 1rem; }
      &.on { color: var(--app-primary-700); }
    }
    .cart-toggle {
      display: none;
      position: relative;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: 0;
      background: var(--app-primary-color);
      color: var(--app-primary-contrast-color);
      cursor: pointer;
      i { font-size: 1.3rem; }
      .badge {
        position: absolute;
        top: -2px;
        right: -2px;
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        border-radius: 999px;
        background: var(--app-red-600);
        color: #fff;
        font-size: 0.72rem;
        font-weight: 700;
        line-height: 20px;
      }
    }
    @media (max-width: 1100px) {
      .cart-toggle { display: inline-block; }
    }
  `,
})
export class PosHeader {
  readonly store = inject(PosOrderStore);
  readonly clock = inject(ClockService);
  readonly live = inject(LiveHubService);
  private readonly auth = inject(AuthService);
  /** Tablet: the order panel is a drawer; this opens it. */
  readonly openCart = output<void>();

  readonly outlet = computed(() => this.auth.user()?.outletName ?? 'This outlet');
  readonly cashier = computed(() => this.auth.user()?.fullName ?? '');
  readonly occupied = computed(
    () => (this.store.floor()?.sections ?? []).flatMap((s) => s.tables).filter((t) => t.status === 'Occupied').length,
  );
  readonly guestWaiting = computed(() => this.store.guestPending().length);
}
