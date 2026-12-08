import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { LiveIndicator } from '../../../shared/components/live-indicator';
import { OfflineService } from '../../../core/offline/offline.service';
import { OfflinePos } from './offline-pos';
import { OfflineSalesList } from './offline-sales-list';
import { PosMenu } from './pos-menu';
import { PosStore } from './pos.store';
import { PosTables } from './pos-tables';
import { PosTicket } from './pos-ticket';
import { AppButton, AppMessage, AppSkeleton } from '../../../shared/ui';

/** Orders / POS page: tables | menu | ticket. Live: refreshes every 10 seconds while the tab is visible. */
@Component({
  selector: 'app-pos',
  imports: [AppButton, AppMessage, AppSkeleton, LiveIndicator, PosTables, PosMenu, PosTicket, OfflinePos, OfflineSalesList],
  providers: [PosStore],
  template: `
    <div class="page-head">
      <div>
        <h1>Point of sale</h1>
        <p>{{ occupied() }} table(s) occupied · {{ store.tablelessSessions().length }} takeaway open</p>
      </div>
      <app-live-indicator [status]="store.poller.status()" [lastUpdated]="store.poller.lastUpdated()" (refresh)="store.refresh()" />
    </div>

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
        <app-skeleton height="100%" borderRadius="14px" />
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
      <div class="pos">
        <app-pos-tables />
        <app-pos-menu />
        <app-pos-ticket />
      </div>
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
    }
    @media (max-width: 1100px) {
      .pos {
        grid-template-columns: 1fr 1fr;
      }
      app-pos-tables {
        grid-column: 1 / -1;
      }
    }
    @media (max-width: 700px) {
      .pos {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class Pos implements OnInit {
  readonly store = inject(PosStore);
  readonly offline = inject(OfflineService);
  readonly showOffline = signal(false);

  readonly occupied = computed(
    () => (this.store.floor()?.sections ?? []).flatMap((s) => s.tables).filter((t) => t.status === 'Occupied').length,
  );

  ngOnInit(): void {
    this.store.load();
  }
}
