import { Component, input, output } from '@angular/core';
import { Alert } from '../../core/api/api.models';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { AppButton } from '../../shared/ui';

/** Latest alerts, shown in the bell's popover. The shell loads them; this only draws the list. */
@Component({
  selector: 'app-alerts-list',
  imports: [AppButton, DhakaPipe],
  template: `
    <div class="alerts" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()">
      <header>
        <strong>Alerts</strong>
        @if (canMarkAllRead()) {
          <app-button label="Mark all read" [text]="true" size="small" (clicked)="markAllRead.emit()" />
        }
      </header>
      @for (a of alerts(); track a.alertId) {
        <div [class]="'alert sev-' + a.severity + (a.isRead ? '' : ' unread')">
          <i [class]="icon(a)"></i>
          <div>
            <p>{{ a.message }}</p>
            <small>{{ a.createdAt | dhaka }}</small>
          </div>
        </div>
      } @empty {
        <p class="empty"><i class="mi mi-check_circle"></i> All clear</p>
      }
    </div>
  `,
  styleUrl: './alerts-list.scss',
})
export class AlertsList {
  readonly alerts = input<Alert[]>([]);
  readonly canMarkAllRead = input(false);
  readonly markAllRead = output<void>();

  icon(a: Alert): string {
    switch (a.alertType) {
      case 'LowStock': return 'mi mi-inventory_2';
      case 'ExpiryNear': return 'mi mi-event_upcoming';
      case 'ComplianceExpiry': return 'mi mi-task';
      case 'KitchenDelay': return 'mi mi-timer';
      case 'OrderCancelled': return 'mi mi-cancel';
      case 'PaymentFailed': return 'mi mi-credit_card';
      default: return 'mi mi-notifications';
    }
  }
}
