import { Component, computed, input } from '@angular/core';

export type TagSeverity = 'success' | 'info' | 'warn' | 'danger' | 'error' | 'secondary' | 'contrast' | 'primary';

/** Small coloured status label: <app-tag value="Paid" severity="success" />. */
@Component({
  selector: 'app-tag',
  host: { '[class]': "'app-tag sev-' + (severity() ?? 'primary')" },
  template: `{{ value() }}<ng-content />`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.15rem 0.5rem;
      border-radius: 6px;
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 1.4;
      white-space: nowrap;
      background: var(--bg);
      color: var(--fg);
      --bg: var(--app-primary-100);
      --fg: var(--app-primary-800);
    }
    :host(.sev-success) { --bg: #dcfce7; --fg: #15803d; }
    :host(.sev-info) { --bg: #dbeafe; --fg: #1d4ed8; }
    :host(.sev-warn) { --bg: #ffedd5; --fg: #c2410c; }
    :host(.sev-danger), :host(.sev-error) { --bg: #fee2e2; --fg: #b91c1c; }
    :host(.sev-secondary) { --bg: var(--app-surface-100); --fg: var(--app-surface-600); }
    :host(.sev-contrast) { --bg: #0f172a; --fg: #fff; }
  `,
})
export class AppTag {
  readonly value = input<string | number | null | undefined>();
  readonly severity = input<TagSeverity | string | null | undefined>();
}

/** Inline notice: <app-message severity="error">Could not save.</app-message>. */
@Component({
  selector: 'app-message',
  host: { '[class]': "'app-message sev-' + severity()", role: 'status' },
  template: `<i [class]="icon()"></i><div class="body"><ng-content /></div>`,
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      padding: 0.7rem 0.9rem;
      border-radius: 10px;
      border: 1px solid var(--bd);
      background: var(--bg);
      color: var(--fg);
      font-size: 0.9rem;
      line-height: 1.4;
    }
    i { font-size: 1.25rem; }
    .body { flex: 1; display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; }
    :host(.sev-info) { --bg: #eff6ff; --fg: #1e40af; --bd: #bfdbfe; }
    :host(.sev-success) { --bg: #f0fdf4; --fg: #166534; --bd: #bbf7d0; }
    :host(.sev-warn) { --bg: #fff7ed; --fg: #9a3412; --bd: #fed7aa; }
    :host(.sev-error) { --bg: #fef2f2; --fg: #991b1b; --bd: #fecaca; }
  `,
})
export class AppMessage {
  readonly severity = input<'info' | 'success' | 'warn' | 'error'>('info');
  readonly icon = computed(() => {
    switch (this.severity()) {
      case 'success': return 'mi mi-check_circle';
      case 'warn': return 'mi mi-warning';
      case 'error': return 'mi mi-error';
      default: return 'mi mi-info';
    }
  });
}

/** Loading placeholder block: <app-skeleton height="8rem" />. */
@Component({
  selector: 'app-skeleton',
  host: {
    class: 'app-skeleton',
    'aria-hidden': 'true',
    '[style.width]': 'width()',
    '[style.height]': 'height()',
    '[style.border-radius]': 'borderRadius()',
  },
  template: ``,
  styles: `
    :host {
      display: block;
      width: 100%;
      height: 1rem;
      border-radius: 8px;
      background: linear-gradient(90deg, var(--app-surface-100) 25%, var(--app-surface-200) 50%, var(--app-surface-100) 75%);
      background-size: 200% 100%;
      animation: app-skeleton 1.3s ease-in-out infinite;
    }
    @keyframes app-skeleton { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  `,
})
export class AppSkeleton {
  readonly width = input<string | null | undefined>();
  readonly height = input<string | null | undefined>();
  readonly borderRadius = input<string | null | undefined>();
}
