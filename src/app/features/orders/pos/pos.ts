import { Component, OnInit, computed, inject } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { LiveIndicator } from '../../../shared/components/live-indicator';
import { PosMenu } from './pos-menu';
import { PosStore } from './pos.store';
import { PosTables } from './pos-tables';
import { PosTicket } from './pos-ticket';

/** Orders / POS page: tables | menu | ticket. Live: refreshes every 10 seconds while the tab is visible. */
@Component({
  selector: 'app-pos',
  imports: [ButtonModule, MessageModule, SkeletonModule, LiveIndicator, PosTables, PosMenu, PosTicket],
  providers: [PosStore],
  template: `
    <div class="page-head">
      <div>
        <h1>Point of sale</h1>
        <p>{{ occupied() }} table(s) occupied · {{ store.tablelessSessions().length }} takeaway open</p>
      </div>
      <app-live-indicator [status]="store.poller.status()" [lastUpdated]="store.poller.lastUpdated()" (refresh)="store.refresh()" />
    </div>

    @if (store.loadError(); as err) {
      <p-message severity="error">
        {{ err }}
        <p-button label="Retry" [text]="true" size="small" (onClick)="store.load()" />
      </p-message>
    } @else if (store.loading()) {
      <div class="pos">
        <p-skeleton height="100%" borderRadius="14px" />
        <p-skeleton height="100%" borderRadius="14px" />
        <p-skeleton height="100%" borderRadius="14px" />
      </div>
    } @else {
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

  readonly occupied = computed(
    () => (this.store.floor()?.sections ?? []).flatMap((s) => s.tables).filter((t) => t.status === 'Occupied').length,
  );

  ngOnInit(): void {
    this.store.load();
  }
}
