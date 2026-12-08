import { Component, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { AppSkeleton } from '../../../shared/ui';
import { StaffToday } from '../dashboard-utils';

/** Today's attendance at a glance; the whole card opens the attendance page. */
@Component({
  selector: 'app-dash-staff-panel',
  imports: [RouterLink, MatTooltip, AppSkeleton],
  template: `
    <a class="card panel" routerLink="/attendance" aria-label="Staff today: open attendance">
      <header>
        <h2><i class="mi mi-badge"></i> Staff today</h2>
        <i class="mi mi-arrow_forward go-icon"></i>
      </header>
      @if (staff(); as s) {
        @if (s.holiday) { <p class="holiday"><i class="mi mi-celebration"></i> {{ s.holiday }}</p> }
        <div class="staff-big">
          <strong class="tabular">{{ s.present }}<span class="of"> / {{ s.total }}</span></strong>
          <small>present · {{ s.onDuty }} on duty now</small>
        </div>
        <div class="staff-bar">
          <span class="b-present" [style.flex]="s.present - s.late || 0.0001" [matTooltip]="(s.present - s.late) + ' on time'"></span>
          <span class="b-late" [style.flex]="s.late || 0.0001" [matTooltip]="s.late + ' late'"></span>
          <span class="b-away" [style.flex]="s.away || 0.0001" [matTooltip]="s.away + ' absent or on leave'"></span>
          <span class="b-none" [style.flex]="s.unmarked + s.off || 0.0001" [matTooltip]="s.unmarked + ' not marked · ' + s.off + ' off'"></span>
        </div>
        <div class="staff-legend">
          <span><i class="sw b-late"></i>{{ s.late }} late</span>
          <span><i class="sw b-away"></i>{{ s.away }} away</span>
          <span><i class="sw b-none"></i>{{ s.unmarked }} not marked</span>
        </div>
        @if (s.lateNames.length) { <small class="muted">Late: {{ s.lateNames.join(', ') }}</small> }
      } @else {
        <app-skeleton height="5rem" />
      }
    </a>
  `,
  styleUrl: './dash-staff-panel.scss',
})
export class DashStaffPanel {
  /** `null` while loading. */
  readonly staff = input<StaffToday | null>(null);
}
