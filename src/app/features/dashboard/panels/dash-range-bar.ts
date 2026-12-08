import { Component, input, output, signal } from '@angular/core';
import { DashRange, MAX_CUSTOM_DAYS, RangeState } from '../dashboard-utils';

export type PresetRange = Exclude<DashRange, 'custom'>;

/** Date range picker for the dashboard: presets, a custom from/to, and the chosen range as a label. */
@Component({
  selector: 'app-dash-range-bar',
  template: `
    <div class="filters card">
      <div class="seg" role="group" aria-label="Date range">
        @for (r of ranges; track r.id) {
          <button type="button" [class.on]="state().range === r.id" [attr.aria-pressed]="state().range === r.id" (click)="rangeChange.emit(r.id); showCustom.set(false)">
            {{ r.label }}
          </button>
        }
        <button type="button" [class.on]="state().range === 'custom'" [attr.aria-pressed]="state().range === 'custom'" (click)="showCustom.set(!showCustom())">
          <i class="mi mi-calendar_month"></i> Custom
        </button>
      </div>
      @if (showCustom() || state().range === 'custom') {
        <div class="custom">
          <label>From <input type="date" [value]="state().from" [max]="maxDate()" (change)="customChange.emit({ which: 'from', value: $any($event.target).value })" /></label>
          <label>To <input type="date" [value]="state().to" [max]="maxDate()" (change)="customChange.emit({ which: 'to', value: $any($event.target).value })" /></label>
          <small class="muted">up to {{ maxCustomDays }} days</small>
        </div>
      }
      <span class="spacer"></span>
      <span class="range-pill"><i class="mi mi-event_note"></i> {{ rangeLabel() }}</span>
    </div>
  `,
  styleUrl: './dash-range-bar.scss',
})
export class DashRangeBar {
  readonly state = input.required<RangeState>();
  /** Latest selectable day (today). */
  readonly maxDate = input.required<string>();
  readonly rangeLabel = input('');
  readonly rangeChange = output<PresetRange>();
  readonly customChange = output<{ which: 'from' | 'to'; value: string }>();

  readonly showCustom = signal(false);
  readonly maxCustomDays = MAX_CUSTOM_DAYS;
  readonly ranges: { id: PresetRange; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: '7d', label: 'Last 7 days' },
    { id: 'month', label: 'This month' },
  ];
}
