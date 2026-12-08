import { Component, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { SalesReport } from '../../../core/api/api.models';
import { TakaPipe } from '../../../shared/pipes/taka.pipe';
import { AppSkeleton } from '../../../shared/ui';
import { DonutItem, PaymentDonut } from '../dash-charts';

/** One sales channel (dine-in, takeaway, …) with its share (0–100) of the range's sales. */
export type ChannelShare = SalesReport['byOrderType'][number] & { pct: number };

/** Payment methods of the range as a donut, plus the split by sales channel. */
@Component({
  selector: 'app-dash-payments-panel',
  imports: [RouterLink, MatTooltip, AppSkeleton, TakaPipe, PaymentDonut],
  template: `
    <section class="card panel">
      <header>
        <div>
          <h2><i class="mi mi-credit_card"></i> Payment methods</h2>
          <small class="sub">{{ rangeLabel() }}</small>
        </div>
        <a class="go-sm" [routerLink]="'/reports'" [queryParams]="reportParams()">Details <i class="mi mi-arrow_forward"></i></a>
      </header>
      @if (loading()) {
        <app-skeleton height="10rem" />
      } @else if (items().length) {
        <app-payment-donut [items]="items()" />
        @if (channels().length) {
          <div class="channels">
            <small class="muted">Sales channels</small>
            <div class="chan-bar">
              @for (o of channels(); track o.orderType) {
                <span [class]="'c-' + o.orderType" [style.flex]="o.pct || 0.0001" [matTooltip]="channelLabel(o.orderType) + ': ' + (o.amount | taka) + ' · ' + o.orderCount + ' orders'"></span>
              }
            </div>
            <div class="chan-legend">
              @for (o of channels(); track o.orderType) {
                <span><i [class]="'sw c-' + o.orderType"></i>{{ channelLabel(o.orderType) }} <b>{{ o.orderCount }}</b></span>
              }
            </div>
          </div>
        }
      } @else {
        <div class="calm"><i class="mi mi-account_balance_wallet"></i><p>No payments in this range</p></div>
      }
    </section>
  `,
  styleUrl: './dash-payments-panel.scss',
})
export class DashPaymentsPanel {
  readonly loading = input(false);
  readonly items = input<DonutItem[]>([]);
  /** Channels in their fixed order (dine-in, takeaway, delivery, room service). */
  readonly channels = input<ChannelShare[]>([]);
  readonly rangeLabel = input('');
  /** Query params for the payments report on the same range. */
  readonly reportParams = input<Record<string, string>>({});

  channelLabel(t: string): string {
    return t === 'DineIn' ? 'Dine-in' : t === 'RoomService' ? 'Room service' : t;
  }
}
