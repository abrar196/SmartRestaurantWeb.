import { Component, computed, input, signal } from '@angular/core';
import { TakaPipe } from '../pipes/taka.pipe';

export interface BarDatum {
  key: string;
  /** Short axis label, e.g. "4 Dec". */
  label: string;
  value: number;
  /** Extra tooltip line, e.g. "23 bills". */
  detail?: string;
}

/** Rounds an axis maximum up to 1, 2, 2.5 or 5 × 10ⁿ. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * mag) return m * mag;
  return 10 * mag;
}

/**
 * Single-series vertical bar chart (one hue, no legend: the card title names the series).
 * Thin bars with a 2px gap, 4px rounded data end on the baseline, recessive grid,
 * full-height hover/focus targets with a tooltip, and sparse axis labels.
 */
@Component({
  selector: 'app-bar-chart',
  imports: [TakaPipe],
  template: `
    <div class="chart" [style.height.px]="height()" role="img" [attr.aria-label]="ariaLabel()">
      <div class="grid">
        @for (g of gridLines(); track g.v) {
          <div class="gl" [style.bottom.%]="g.pct"><span>{{ format() === 'taka' ? (g.v | taka) : g.v }}</span></div>
        }
      </div>
      <div class="bars" [style.gap.px]="data().length > 60 ? 1 : 2">
        @for (d of data(); track d.key; let i = $index) {
          <button type="button" class="col" [class.hot]="hover() === i" (mouseenter)="hover.set(i)" (mouseleave)="hover.set(null)"
            (focus)="hover.set(i)" (blur)="hover.set(null)" [attr.aria-label]="d.label + ': ' + d.value">
            <span class="bar" [style.height.%]="max() ? (d.value / max()) * 100 : 0"></span>
          </button>
        }
      </div>
      @if (hover() !== null && data()[hover()!]; as d) {
        <div class="tip" [style.left.%]="((hover()! + 0.5) / data().length) * 100" [class.flip]="hover()! > data().length * 0.7">
          <strong>{{ d.label }}</strong>
          <span>{{ format() === 'taka' ? (d.value | taka) : d.value }}</span>
          @if (d.detail) { <small>{{ d.detail }}</small> }
        </div>
      }
    </div>
    <div class="x">
      @for (d of data(); track d.key; let i = $index) {
        <span [style.visibility]="i % labelEvery() === 0 || i === data().length - 1 ? 'visible' : 'hidden'">{{ d.label }}</span>
      }
    </div>
  `,
  styles: `
    :host { display: block; --bar: #257de0; --bar-hot: #1b64be; }
    .chart { position: relative; margin-left: 64px; }
    .grid, .bars { position: absolute; inset: 0; }
    .gl { position: absolute; left: 0; right: 0; border-top: 1px solid var(--app-surface-200); }
    .gl:first-child { border-top-color: var(--app-surface-300); }
    .gl span { position: absolute; right: calc(100% + 8px); top: -0.6em; font-size: 0.7rem; color: var(--app-text-muted-color); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .bars { display: flex; align-items: stretch; }
    .col { flex: 1; min-width: 0; display: flex; align-items: flex-end; padding: 0; border: 0; background: transparent; cursor: default; }
    .col:focus-visible { outline: 2px solid var(--app-primary-color); outline-offset: 1px; }
    .col.hot { background: color-mix(in srgb, var(--bar) 8%, transparent); }
    .bar { display: block; width: 100%; min-height: 0; border-radius: 4px 4px 0 0; background: var(--bar); transition: height 0.5s ease, background 0.15s; }
    .col.hot .bar { background: var(--bar-hot); }
    .tip { position: absolute; top: 0; transform: translateX(8px); z-index: 2; display: flex; flex-direction: column; padding: 0.45rem 0.6rem; border-radius: 8px;
      background: var(--app-surface-900); color: #fff; font-size: 0.78rem; pointer-events: none; white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,0.18); }
    .tip.flip { transform: translateX(calc(-100% - 8px)); }
    .tip span { font-size: 0.95rem; font-weight: 700; font-variant-numeric: tabular-nums; }
    .tip small { opacity: 0.8; }
    .x { display: flex; margin: 0.35rem 0 0 64px; }
    .x span { flex: 1; min-width: 0; font-size: 0.68rem; color: var(--app-text-muted-color); text-align: center; white-space: nowrap; overflow: visible; }
  `,
})
export class BarChart {
  readonly data = input.required<BarDatum[]>();
  readonly height = input(220);
  readonly format = input<'taka' | 'int'>('taka');
  readonly ariaLabel = input('Bar chart');

  readonly hover = signal<number | null>(null);
  readonly max = computed(() => niceMax(Math.max(0, ...this.data().map((d) => d.value))));
  readonly gridLines = computed(() => [0, 0.5, 1].map((f) => ({ v: Math.round(this.max() * f), pct: f * 100 })));
  /** Show at most ~10 axis labels. */
  readonly labelEvery = computed(() => Math.max(1, Math.ceil(this.data().length / 10)));
}
