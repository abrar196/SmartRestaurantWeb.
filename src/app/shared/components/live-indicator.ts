import { Component, computed, inject, input, output } from '@angular/core';
import { ClockService } from '../../core/live/clock.service';
import { LiveStatus } from '../../core/live/poller';
import { MatTooltip } from '@angular/material/tooltip';

/** Pulsing "Live · updated 4s ago" badge. Click to refresh now. */
@Component({
  selector: 'app-live-indicator',
  imports: [MatTooltip],
  template: `
    <button type="button" [class]="'live s-' + status()" (click)="refresh.emit()" [matTooltip]="'Refresh now'" matTooltipPosition="below">
      <span class="dot"></span>
      <span class="label">{{ label() }}</span>
      <span class="ago">· {{ clock.ago(lastUpdated()) }}</span>
    </button>
  `,
  styles: `
    .live {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.3rem 0.7rem;
      border-radius: 999px;
      border: 1px solid transparent;
      font: inherit;
      font-size: 0.8rem;
      cursor: pointer;
      background: var(--app-surface-0);
      box-shadow: var(--app-card-shadow);
      transition: transform 0.15s;
      &:active { transform: scale(0.97); }
    }
    .label { font-weight: 600; }
    .ago { color: var(--app-text-muted-color); font-variant-numeric: tabular-nums; }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
      position: relative;
    }
    .s-live { color: var(--app-green-700); }
    .s-live .dot::after {
      content: '';
      position: absolute;
      inset: -4px;
      border-radius: 50%;
      border: 2px solid currentColor;
      animation: ping 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;
    }
    .s-connecting { color: var(--app-blue-600); }
    .s-paused { color: var(--app-surface-500); }
    .s-error { color: var(--app-accent); }
    @keyframes ping {
      75%, 100% { transform: scale(1.8); opacity: 0; }
    }
  `,
})
export class LiveIndicator {
  readonly clock = inject(ClockService);
  readonly status = input.required<LiveStatus>();
  readonly lastUpdated = input<number | null>(null);
  readonly refresh = output<void>();

  readonly label = computed(() => {
    switch (this.status()) {
      case 'live': return 'Live';
      case 'connecting': return 'Connecting';
      case 'paused': return 'Paused';
      case 'error': return 'Reconnecting';
    }
  });
}
