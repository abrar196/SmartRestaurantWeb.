import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KitchenTicket } from '../../../core/api/api.models';
import { ClockService } from '../../../core/live/clock.service';

/** The next kitchen tickets (late first) with their elapsed time against the target. */
@Component({
  selector: 'app-dash-kitchen-panel',
  imports: [RouterLink],
  template: `
    <section class="card panel">
      <header>
        <h2><i class="mi mi-bolt"></i> Kitchen</h2>
        <div class="pills">
          <span class="pill blue">{{ newCount() }} new</span>
          <span class="pill amber">{{ cookingCount() }} cooking</span>
        </div>
      </header>
      @for (t of queue().slice(0, 5); track t.kitchenTicketId) {
        <div class="ticket" [class.late]="t.isLate">
          <div class="t-main">
            <strong>{{ t.tableNumbers ?? (t.orderType === 'Delivery' ? 'Delivery' : 'Takeaway') }}</strong>
            <small>{{ t.ticketNumber }} · {{ t.stationName }} · {{ t.items.length }} item(s)</small>
          </div>
          <div class="t-side">
            <span class="timer tabular">{{ clock.elapsed(t.createdAt) }}</span>
            <span class="status">{{ t.status }}</span>
          </div>
          <div class="bar"><span [style.width.%]="progress(t)"></span></div>
        </div>
      } @empty {
        <div class="calm"><i class="mi mi-check_circle"></i><p>Kitchen is clear</p></div>
      }
      <a routerLink="/kitchen" class="go">Open kitchen display <i class="mi mi-arrow_forward"></i></a>
    </section>
  `,
  styleUrl: './dash-kitchen-panel.scss',
})
export class DashKitchenPanel {
  readonly clock = inject(ClockService);

  /** Tickets in display order (late first, then oldest). */
  readonly queue = input<KitchenTicket[]>([]);
  readonly newCount = input(0);
  readonly cookingCount = input(0);

  /** Elapsed time as a share of the target prep time, capped at 100. */
  progress(t: KitchenTicket): number {
    return Math.min(100, (this.clock.minutesSince(t.createdAt) / Math.max(1, t.targetPrepMinutes)) * 100);
  }
}
