import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatTooltip } from '@angular/material/tooltip';
import { OfflineService } from './offline.service';

/** Top-bar pill: offline, sales waiting to sync, or sales that need a manager. Hidden when all is well. */
@Component({
  selector: 'app-offline-indicator',
  imports: [RouterLink, MatTooltip],
  template: `
    @if (state(); as s) {
      <a class="pill" [class]="'pill ' + s.kind" routerLink="/orders" [matTooltip]="s.tip" matTooltipPosition="below">
        <i [class]="'mi ' + s.icon" [class.mi-spin]="s.kind === 'sync'"></i>
        <span>{{ s.text }}</span>
      </a>
    }
  `,
  styles: `
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.3rem 0.75rem;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      i { font-size: 1rem; }
    }
    .off { color: #fff; background: #b91c1c; box-shadow: 0 0 0 3px rgba(185, 28, 28, 0.18); }
    .sync { color: #4a3510; background: #f3e6c4; border: 1px solid #e6c879; }
    .fail { color: #7c2d12; background: #ffedd5; border: 1px solid #fdba74; }
    @media (max-width: 700px) { span { display: none; } }
  `,
})
export class OfflineIndicator {
  private readonly offline = inject(OfflineService);

  readonly state = computed(() => {
    const waiting = this.offline.waiting().length;
    const failed = this.offline.failed().length;
    if (!this.offline.reachable()) {
      return {
        kind: 'off', icon: 'mi-cloud_off',
        text: waiting ? `Offline · ${waiting} saved` : 'Offline',
        tip: 'The server cannot be reached. The POS keeps selling (cash) and saves sales on this device.',
      };
    }
    if (waiting) return { kind: 'sync', icon: 'mi-sync', text: `Syncing ${waiting}`, tip: 'Sending offline sales to the server.' };
    if (failed) return { kind: 'fail', icon: 'mi-warning', text: `${failed} offline sale(s) need a manager`, tip: 'Open the POS to see why.' };
    return null;
  });
}
