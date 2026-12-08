import { Component, computed, inject, output } from '@angular/core';
import { LiveHubService } from '../../../../core/live/live-hub.service';
import { LiveIndicator } from '../../../../shared/components/live-indicator';
import { PosOrderStore, PosView } from '../../state/pos-order.store';

interface Tab {
  view: PosView;
  label: string;
  icon: string;
}

/**
 * Top bar of the POS: Menu, Tables and Orders tabs with live counts, and how fresh the screen is.
 * The app bar already shows the outlet, the user and the time.
 */
@Component({
  selector: 'app-pos-header',
  imports: [LiveIndicator],
  template: `
    <header class="bar">
      <nav class="tabs" role="tablist" aria-label="Point of sale">
        @for (t of tabs; track t.view) {
          <button type="button" role="tab" class="tab" [class.active]="store.view() === t.view" [attr.aria-selected]="store.view() === t.view"
            (click)="store.view.set(t.view)">
            <i [class]="t.icon"></i>
            <span>{{ t.label }}</span>
            @switch (t.view) {
              @case ('tables') {
                @if (store.tableCounts().total) { <span class="count">{{ store.tableCounts().occupied }}/{{ store.tableCounts().total }}</span> }
              }
              @case ('orders') {
                @if (store.openSessionCount()) { <span class="count">{{ store.openSessionCount() }}</span> }
                @if (guestWaiting(); as n) {
                  <span class="alert" [title]="n + ' order(s) from a guest phone waiting'"><i class="mi mi-smartphone"></i>{{ n }}</span>
                }
              }
            }
          </button>
        }
      </nav>

      <div class="right">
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
      justify-content: space-between;
      gap: 0.75rem 1.5rem;
      margin-bottom: 0.9rem;
    }
    .tabs {
      display: inline-flex;
      gap: 0.25rem;
      padding: 0.3rem;
      border-radius: 14px;
      background: var(--app-surface-0);
      box-shadow: var(--app-card-shadow);
      border: 1px solid rgba(15, 23, 42, 0.05);
    }
    .tab {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      min-height: 46px;
      padding: 0 1.1rem;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--app-text-muted-color);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s, color 0.15s;
      i { font-size: 1.25rem; }
      &:hover:not(.active) { background: var(--app-surface-50); color: var(--app-text-color); }
      &.active { background: var(--app-primary-color); color: var(--app-primary-contrast-color); }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; }
    }
    .count {
      min-width: 1.6rem;
      padding: 0.05rem 0.45rem;
      border-radius: 999px;
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
      background: var(--app-surface-100);
      color: var(--app-text-color);
    }
    .tab.active .count { background: rgba(255, 255, 255, 0.22); color: inherit; }
    .alert {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      padding: 0.05rem 0.45rem 0.05rem 0.3rem;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 700;
      color: #2f2208;
      background: linear-gradient(135deg, var(--app-gold-light), var(--app-gold));
      i { font-size: 0.9rem; }
    }
    .right { display: flex; align-items: center; gap: 0.75rem; }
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
      width: 46px;
      height: 46px;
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
    @media (max-width: 560px) {
      .tab { padding: 0 0.7rem; }
      .tab span:not(.count):not(.alert) { display: none; }
    }
  `,
})
export class PosHeader {
  readonly store = inject(PosOrderStore);
  readonly live = inject(LiveHubService);
  /** Tablet: the order panel is a drawer; this opens it. */
  readonly openCart = output<void>();

  readonly tabs: Tab[] = [
    { view: 'menu', label: 'Menu', icon: 'mi mi-restaurant_menu' },
    { view: 'tables', label: 'Tables', icon: 'mi mi-table_restaurant' },
    { view: 'orders', label: 'Orders', icon: 'mi mi-receipt_long' },
  ];

  readonly guestWaiting = computed(() => this.store.guestPending().length);
}
