import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GuestSession } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/live/clock.service';
import { AppButton, AppDialog, AppInput, AppTag } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { activeTables, sessionLabel } from '../../utils/session.utils';

type Kind = 'table' | 'takeaway' | 'app';

/**
 * Orders view: every open ticket (tables, takeaways, delivery-app orders) as a card, newest first. Tapping one opens
 * it in the order panel. Delivery-app orders (Foodpanda / Pathao) are started here, when switched on in Settings.
 */
@Component({
  selector: 'app-open-orders',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppTag],
  template: `
    <section class="panel">
      <header class="head">
        <div>
          <h2>Open orders</h2>
          <p class="muted">{{ store.sessions().length }} open · tap one to see and add to it</p>
        </div>
        <div class="filters" role="group" aria-label="Show">
          @for (f of filters; track f.value) {
            <button type="button" [class.on]="filter() === f.value" (click)="filter.set(f.value)">
              {{ f.label }} <span>{{ countOf(f.value) }}</span>
            </button>
          }
          @if (canOpenApp()) {
            <app-button icon="mi mi-delivery_dining" label="App order" [outlined]="true" [disabled]="store.busy()" (clicked)="newAppOrder()" />
          }
        </div>
      </header>

      <div class="grid">
        @for (s of visible(); track s.guestSessionId) {
          <button type="button" class="card flash-in" [class.selected]="s.guestSessionId === store.selectedSessionId()" [class]="'card kind-' + kind(s)"
            (click)="store.selectSession(s.guestSessionId)">
            <span class="top">
              <span class="icon"><i [class]="icon(s)"></i></span>
              <span class="title">
                <strong>{{ label(s) }}</strong>
                <small>{{ sub(s) }}</small>
              </span>
              @if (guestOrders(s); as n) {
                <span class="guest" [title]="n + ' order(s) from a guest phone waiting'"><i class="mi mi-smartphone"></i>{{ n }}</span>
              }
            </span>
            <span class="meta">
              <span><i class="mi mi-schedule"></i> {{ clock.since(s.seatedAt) }}</span>
              <span><i class="mi mi-receipt_long"></i> {{ s.orderCount }} order{{ s.orderCount === 1 ? '' : 's' }}</span>
              @if (s.openBillId) { <app-tag severity="warn" value="Bill open" /> }
            </span>
          </button>
        } @empty {
          <div class="empty">
            <i class="mi mi-receipt_long"></i>
            <p>No open orders{{ filter() === 'all' ? '' : ' of this kind' }}. Start one from the Menu.</p>
            <app-button label="Go to menu" icon="mi mi-restaurant_menu" [text]="true" (clicked)="store.newOrder()" />
          </div>
        }
      </div>
    </section>

    <app-dialog header="Delivery app order" [visible]="appDialog()" (visibleChange)="!$event && appDialog.set(false)" width="380px">
      <div class="app-form">
        <span class="lbl">App</span>
        <div class="app-pick">
          @for (p of store.apps().platforms; track p.deliveryPlatformId) {
            <button type="button" [class.on]="appForm.platformId === p.deliveryPlatformId" (click)="appForm.platformId = p.deliveryPlatformId">
              {{ p.name }}
              @if (p.priceMarkupPercent) { <small>+{{ p.priceMarkupPercent }}%</small> }
            </button>
          }
        </div>
        <label for="appCode">App's order number *</label>
        <input appInput id="appCode" maxlength="40" autocomplete="off" placeholder="As shown on the app's tablet" [(ngModel)]="appForm.code" (keyup.enter)="openAppOrder()" />
        <label for="appCustomer">Customer first name</label>
        <input appInput id="appCustomer" maxlength="60" autocomplete="off" [(ngModel)]="appForm.customer" />
        <p class="muted">Add the items next. They are priced at the app's price. The bill is paid with "Delivery app".</p>
      </div>
      <ng-template #footer>
        <app-button label="Cancel" severity="secondary" [text]="true" (clicked)="appDialog.set(false)" />
        <app-button label="Start order" [disabled]="!appForm.code.trim() || !appForm.platformId" [loading]="store.busy()" (clicked)="openAppOrder()" />
      </ng-template>
    </app-dialog>
  `,
  styleUrl: '../_pos-panel.scss',
  styles: `
    .panel { padding: 1.1rem 1.25rem 1.5rem; }
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.75rem;
      margin-bottom: 1rem;
      h2 { margin: 0; font-size: 1.15rem; }
      p { margin: 0.2rem 0 0; }
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      > button {
        min-height: 40px;
        padding: 0 0.85rem;
        border-radius: 10px;
        border: 1px solid var(--app-surface-200);
        background: var(--app-surface-0);
        font: inherit;
        font-weight: 600;
        font-size: 0.85rem;
        cursor: pointer;
        span { margin-left: 0.2rem; color: var(--app-text-muted-color); font-weight: 500; }
        &.on { background: var(--app-primary-50); border-color: var(--app-primary-300); color: var(--app-primary-800); }
      }
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 0.85rem;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 0.9rem 1rem;
      text-align: left;
      border-radius: 16px;
      border: 1px solid var(--app-surface-200);
      background: var(--app-surface-0);
      font: inherit;
      cursor: pointer;
      transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
      &:hover { transform: translateY(-2px); box-shadow: var(--app-card-shadow-hover); border-color: var(--app-primary-300); }
      &:focus-visible { outline: 3px solid var(--app-primary-400); outline-offset: 2px; }
      &.selected { border-color: var(--app-primary-color); box-shadow: 0 0 0 3px var(--app-primary-200); }
    }
    .top { display: flex; align-items: center; gap: 0.65rem; }
    .icon {
      flex: none;
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      i { font-size: 1.35rem; }
    }
    .kind-table .icon { background: #fff7ed; color: #c2410c; }
    .kind-takeaway .icon { background: var(--app-primary-50); color: var(--app-primary-700); }
    .kind-app .icon { background: #fdf2f8; color: #be185d; }
    .title { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .title small { color: var(--app-text-muted-color); font-size: 0.78rem; }
    .guest {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      padding: 0.1rem 0.45rem 0.1rem 0.3rem;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 700;
      color: #2f2208;
      background: linear-gradient(135deg, var(--app-gold-light), var(--app-gold));
      i { font-size: 0.85rem; }
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem 0.9rem;
      font-size: 0.8rem;
      color: var(--app-text-muted-color);
      i { font-size: 0.95rem; vertical-align: -2px; }
    }
    .empty {
      grid-column: 1 / -1;
      text-align: center;
      padding: 3rem 1rem;
      color: var(--app-text-muted-color);
      i { font-size: 2.2rem; opacity: 0.5; }
      p { margin: 0.5rem 0; }
    }
    .app-form { display: grid; gap: 0.4rem; }
    .app-form .lbl, .app-form label { font-size: 0.8rem; font-weight: 600; margin-top: 0.4rem; }
    .app-pick { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .app-pick button {
      border: 1px solid var(--app-surface-200); background: var(--app-surface-0); border-radius: var(--app-radius);
      padding: 0.5rem 0.8rem; font: inherit; font-weight: 600; cursor: pointer;
    }
    .app-pick button.on { border-color: var(--app-primary-color); box-shadow: inset 0 0 0 1px var(--app-primary-color); }
    .app-pick small { font-weight: 400; color: var(--app-text-muted-color); margin-left: 0.25rem; }
  `,
})
export class OpenOrders {
  readonly store = inject(PosOrderStore);
  readonly clock = inject(ClockService);
  private readonly auth = inject(AuthService);

  readonly filters: { value: Kind | 'all'; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'table', label: 'Tables' },
    { value: 'takeaway', label: 'Takeaway' },
    { value: 'app', label: 'Apps' },
  ];
  readonly filter = signal<Kind | 'all'>('all');

  readonly sorted = computed(() => [...this.store.sessions()].sort((a, b) => b.seatedAt.localeCompare(a.seatedAt)));
  readonly visible = computed(() => this.sorted().filter((s) => this.filter() === 'all' || this.kind(s) === this.filter()));
  readonly label = sessionLabel;

  kind(s: GuestSession): Kind {
    return s.deliveryApp ? 'app' : activeTables(s).length ? 'table' : 'takeaway';
  }

  countOf(k: Kind | 'all'): number {
    return k === 'all' ? this.store.sessions().length : this.store.sessions().filter((s) => this.kind(s) === k).length;
  }

  icon(s: GuestSession): string {
    return { table: 'mi mi-table_restaurant', takeaway: 'mi mi-shopping_bag', app: 'mi mi-delivery_dining' }[this.kind(s)];
  }

  sub(s: GuestSession): string {
    if (s.deliveryApp) return s.deliveryApp.customerName ?? (s.deliveryApp.pickedUpAt ? 'Picked up' : 'Waiting for rider');
    return activeTables(s).length ? `${s.guestCount} guest${s.guestCount === 1 ? '' : 's'}` : 'Takeaway / delivery';
  }

  guestOrders(s: GuestSession): number {
    return this.store.guestPendingBySession().get(s.guestSessionId) ?? 0;
  }

  // Delivery-app order dialog (Foodpanda / Pathao). Shown only when switched on in Settings and an app is set up.
  readonly canOpenApp = computed(() => {
    this.auth.user();
    return this.store.apps().enabled && this.store.apps().platforms.length > 0 && this.auth.hasPermission(Permission.OrderCreate);
  });
  readonly appDialog = signal(false);
  appForm = { platformId: 0, code: '', customer: '' };

  newAppOrder(): void {
    this.appForm = { platformId: this.store.apps().platforms[0]?.deliveryPlatformId ?? 0, code: '', customer: '' };
    this.appDialog.set(true);
  }

  openAppOrder(): void {
    const code = this.appForm.code.trim();
    if (!this.appForm.platformId || !code) return;
    this.store.openAppOrder(
      { deliveryPlatformId: this.appForm.platformId, platformOrderCode: code, customerName: this.appForm.customer.trim() || null, riderName: null },
      () => this.appDialog.set(false),
    );
  }
}
