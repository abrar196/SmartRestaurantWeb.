import { Component, inject, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { Floor, RestaurantTable } from '../../../core/api/api.models';
import { ClockService } from '../../../core/live/clock.service';
import { AppSkeleton } from '../../../shared/ui';
import { isLongSeated } from '../dashboard-utils';

/** Live floor map: every active table with its status, seated time and guests. */
@Component({
  selector: 'app-dash-floor-panel',
  imports: [RouterLink, MatTooltip, AppSkeleton],
  template: `
    <section class="card panel">
      <header>
        <div>
          <h2><i class="mi mi-map"></i> Live floor</h2>
          <small class="sub">{{ occupied() }} of {{ usableTables() }} tables in use · {{ guestsSeated() }} guests</small>
        </div>
        <div class="legend">
          <span><i class="sw Available"></i>Free</span>
          <span><i class="sw Occupied"></i>Occupied</span>
          <span><i class="sw Reserved"></i>Reserved</span>
          <span><i class="sw Cleaning"></i>Cleaning</span>
          <span><i class="sw long"></i>Over 1 h</span>
        </div>
      </header>
      @for (section of floor()?.sections ?? []; track section.sectionId) {
        @if (section.isActive && section.tables.length) {
          <h3>{{ section.name }}</h3>
          <div class="tables">
            @for (t of section.tables; track t.restaurantTableId) {
              <button type="button" [class]="'tbl ' + t.status" [class.long]="isLong(t)" [class.clickable]="canFloorPage()"
                [matTooltip]="tableTip(t)" matTooltipPosition="above" (click)="openTable()" [attr.aria-label]="tableTip(t)">
                <strong>{{ t.tableNumber }}</strong>
                @if (t.status === 'Occupied' && t.seatedSince) {
                  <small class="tabular"><i class="mi mi-schedule"></i>{{ clock.minutesSince(t.seatedSince) }}m</small>
                  <small class="guests"><i class="mi mi-person"></i>{{ t.currentGuestCount ?? 0 }}</small>
                } @else if (t.status === 'Reserved') {
                  <small><i class="mi mi-bookmark"></i>{{ t.capacity }}</small>
                } @else if (t.status === 'Cleaning') {
                  <small><i class="mi mi-cleaning_services"></i>{{ t.capacity }}</small>
                } @else {
                  <small><i class="mi mi-person"></i>{{ t.capacity }}</small>
                }
              </button>
            }
          </div>
        }
      } @empty {
        @if (!loaded()) { <app-skeleton height="8rem" /> } @else { <div class="calm"><i class="mi mi-grid_view"></i><p>No tables set up yet.</p></div> }
      }
      <div class="links">
        @if (canFloorPage()) { <a routerLink="/floor" class="go">Manage floor <i class="mi mi-arrow_forward"></i></a> }
        @if (canPos()) { <a routerLink="/orders" class="go">Open POS <i class="mi mi-arrow_forward"></i></a> }
      </div>
    </section>
  `,
  styleUrl: './dash-floor-panel.scss',
})
export class DashFloorPanel {
  private readonly router = inject(Router);
  readonly clock = inject(ClockService);

  readonly floor = input<Floor | null>(null);
  readonly occupied = input(0);
  readonly usableTables = input(0);
  readonly guestsSeated = input(0);
  /** False until the first load, so an empty floor shows a skeleton instead of "no tables". */
  readonly loaded = input(false);
  readonly canFloorPage = input(false);
  readonly canPos = input(false);

  isLong(t: RestaurantTable): boolean {
    return isLongSeated(t, (iso) => this.clock.minutesSince(iso));
  }

  tableTip(t: RestaurantTable): string {
    if (t.status === 'Occupied' && t.seatedSince) {
      return `Table ${t.tableNumber} · ${t.currentGuestCount ?? 0} guest(s) · seated ${this.clock.elapsed(t.seatedSince)}${this.isLong(t) ? ' · over an hour' : ''}`;
    }
    const label = t.status === 'Available' ? 'Free' : t.status === 'OutOfService' ? 'Out of service' : t.status;
    return `Table ${t.tableNumber} · ${label} · seats ${t.capacity}`;
  }

  openTable(): void {
    if (this.canFloorPage()) void this.router.navigateByUrl('/floor');
  }
}
