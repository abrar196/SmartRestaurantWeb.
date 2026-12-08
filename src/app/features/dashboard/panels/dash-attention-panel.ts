import { Component, input, output } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { AttentionItem } from '../dashboard-utils';

/** What needs a manager now: late tickets, long-seated tables, an unclosed day and unread alerts. */
@Component({
  selector: 'app-dash-attention-panel',
  imports: [RouterLink, MatTooltip],
  template: `
    <section class="card panel">
      <header>
        <h2><i class="mi mi-flag"></i> Needs attention</h2>
        @if (items().length) { <span class="pill red">{{ items().length }}</span> }
      </header>
      @for (a of items().slice(0, 7); track a.key) {
        <div [class]="'att sev-' + a.severity">
          <span class="att-icon"><i [class]="a.icon"></i></span>
          <div class="att-main">
            <p>{{ a.title }} @if (a.count > 1) { <span class="count">×{{ a.count }}</span> }</p>
            <small>{{ a.detail }}</small>
            <div class="att-actions">
              @if (a.action; as act) {
                <a [routerLink]="act.route" [queryParams]="act.queryParams ?? null" class="act">{{ act.label }} <i class="mi mi-arrow_forward"></i></a>
              }
              @if (a.ids.length && canDismiss()) {
                <button type="button" class="dismiss" [disabled]="dismissing() === a.key" (click)="dismiss.emit(a)" matTooltip="Mark as read">Dismiss</button>
              }
            </div>
          </div>
        </div>
      } @empty {
        <div class="calm"><i class="mi mi-verified"></i><p>Nothing needs you right now.</p></div>
      }
      @if (items().length > 7) { <small class="muted more">+{{ items().length - 7 }} more in the alerts bell</small> }
    </section>
  `,
  styleUrl: './dash-attention-panel.scss',
})
export class DashAttentionPanel {
  readonly items = input<AttentionItem[]>([]);
  readonly canDismiss = input(false);
  /** Key of the item being dismissed, to disable its button. */
  readonly dismissing = input<string | null>(null);
  readonly dismiss = output<AttentionItem>();
}
