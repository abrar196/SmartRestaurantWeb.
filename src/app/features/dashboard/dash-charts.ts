import { Component, computed, input, signal } from '@angular/core';
import { niceMax } from '../../shared/components/bar-chart';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { HourBucket, donutSlices, sparkPath } from './dashboard-utils';

/** Tiny trend line under a KPI value. Decorative: the value and delta beside it carry the meaning. */
@Component({
  selector: 'app-sparkline',
  template: `
    @if (path().line) {
      <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" preserveAspectRatio="none" aria-hidden="true">
        <path class="area" [attr.d]="path().area" />
        <path class="line" [attr.d]="path().line" vector-effect="non-scaling-stroke" />
      </svg>
      @if (path().last; as p) {
        <span class="end" [style.left.%]="(p.x / w) * 100" [style.top.%]="(p.y / h) * 100"></span>
      }
    }
  `,
  styles: `
    :host { position: relative; display: block; height: 30px; --c: var(--app-primary-500); }
    svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .line { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .area { fill: var(--c); opacity: 0.1; }
    .end { position: absolute; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 2px var(--app-surface-0); }
  `,
})
export class Sparkline {
  readonly values = input.required<number[]>();
  readonly w = 120;
  readonly h = 30;
  readonly path = computed(() => sparkPath(this.values(), this.w, this.h));
}

/**
 * Sales by hour: today's bars, with the comparison day as a pale bar behind each one.
 * Two series, so a legend is shown; tooltip on hover/focus with both values.
 */
@Component({
  selector: 'app-hourly-chart',
  imports: [TakaPipe],
  template: `
    <div class="legend">
      <span><i class="sw now"></i>{{ seriesLabel() }}</span>
      <span><i class="sw cmp"></i>{{ compareLabel() }}</span>
    </div>
    <div class="plot" role="img" [attr.aria-label]="'Sales by hour, ' + seriesLabel() + ' compared with ' + compareLabel()">
      <div class="grid">
        @for (g of grid(); track g.v) {
          <div class="gl" [style.bottom.%]="g.pct"><span>{{ g.v | taka }}</span></div>
        }
      </div>
      <div class="cols">
        @for (b of data(); track b.slot; let i = $index) {
          <button type="button" class="col" [class.hot]="hover() === i" [class.now]="b.slot === currentSlot()"
            (mouseenter)="hover.set(i)" (mouseleave)="hover.set(null)" (focus)="hover.set(i)" (blur)="hover.set(null)"
            [attr.aria-label]="b.label + ': ' + b.value + ' taka, ' + compareLabel() + ' ' + b.compare + ' taka'">
            <span class="bar cmp" [style.height.%]="(b.compare / max()) * 100"></span>
            <span class="bar now" [style.height.%]="(b.value / max()) * 100"></span>
          </button>
        }
      </div>
      @if (hover() !== null && data()[hover()!]; as b) {
        <div class="tip" [style.left.%]="((hover()! + 0.5) / data().length) * 100" [class.flip]="hover()! > data().length * 0.65">
          <strong>{{ b.label }}–{{ next(b.slot) }}</strong>
          <span><i class="sw now"></i>{{ b.value | taka }} <small>· {{ b.bills }} bill{{ b.bills === 1 ? '' : 's' }}</small></span>
          <span><i class="sw cmp"></i>{{ b.compare | taka }} <small>{{ compareLabel() }}</small></span>
        </div>
      }
    </div>
    <div class="x">
      @for (b of data(); track b.slot; let i = $index) {
        <span [style.visibility]="i % every() === 0 ? 'visible' : 'hidden'">{{ b.label }}</span>
      }
    </div>
  `,
  styles: `
    :host { display: block; --now: var(--app-primary-600); --now-hot: var(--app-primary-800); --cmp: #d6cfbf; }
    .legend { display: flex; gap: 1rem; justify-content: flex-end; margin: -0.2rem 0 0.6rem; font-size: 0.75rem; color: var(--app-text-muted-color); }
    .legend span, .tip span { display: inline-flex; align-items: center; gap: 0.35rem; }
    .sw { display: inline-block; width: 10px; height: 10px; border-radius: 3px; }
    .sw.now { background: var(--now); }
    .sw.cmp { background: var(--cmp); }
    .plot { position: relative; height: 210px; margin-left: 58px; }
    .grid { position: absolute; inset: 0; pointer-events: none; }
    .gl { position: absolute; left: 0; right: 0; border-top: 1px solid var(--app-surface-100); }
    .gl span { position: absolute; right: calc(100% + 8px); top: -0.55rem; font-size: 0.68rem; color: var(--app-text-muted-color); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .cols { position: absolute; inset: 0; display: flex; gap: 2px; align-items: stretch; }
    .col { position: relative; flex: 1; min-width: 0; padding: 0; border: 0; background: none; cursor: default; border-radius: 6px; }
    .col:focus-visible { outline: 2px solid var(--app-gold); outline-offset: 1px; }
    .col.hot { background: rgba(31, 85, 53, 0.05); }
    .bar { position: absolute; bottom: 0; border-radius: 4px 4px 0 0; transition: height 0.5s ease; }
    .bar.cmp { left: 8%; right: 8%; background: var(--cmp); }
    .bar.now { left: 24%; right: 24%; background: var(--now); }
    .col.hot .bar.now { background: var(--now-hot); }
    .col.now .bar.now { background: linear-gradient(180deg, var(--app-gold), var(--now)); }
    .x { display: flex; gap: 2px; margin: 0.35rem 0 0 58px; }
    .x span { flex: 1; min-width: 0; text-align: center; font-size: 0.68rem; color: var(--app-text-muted-color); overflow: hidden; }
    .tip { position: absolute; bottom: calc(100% - 1.5rem); transform: translate(-50%, -100%); z-index: 2; display: flex; flex-direction: column; gap: 0.15rem;
      min-width: 150px; padding: 0.5rem 0.65rem; border-radius: 10px; background: var(--app-surface-900); color: #fff; font-size: 0.78rem; pointer-events: none; box-shadow: 0 8px 24px rgba(0,0,0,0.18); }
    .tip.flip { transform: translate(-90%, -100%); }
    .tip small { color: #cbd5e1; font-size: 0.7rem; }
    .tip .sw.cmp { background: #a8a08f; }
  `,
})
export class HourlyChart {
  readonly data = input.required<HourBucket[]>();
  readonly seriesLabel = input('Today');
  readonly compareLabel = input('Same day last week');
  readonly currentSlot = input<number | null>(null);

  readonly hover = signal<number | null>(null);
  readonly max = computed(() => niceMax(Math.max(0, ...this.data().flatMap((b) => [b.value, b.compare]))));
  readonly grid = computed(() => [0, 0.5, 1].map((f) => ({ v: Math.round(this.max() * f), pct: f * 100 })));
  readonly every = computed(() => (this.data().length > 16 ? 3 : this.data().length > 10 ? 2 : 1));

  next(slot: number): string {
    const h = (slot + 1) % 24;
    return h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`;
  }
}

export interface DonutItem {
  key: string;
  label: string;
  color: string;
  amount: number;
  count: number;
}

/** Payment-method donut; the list beside it is the legend (name, share, amount), so no colour stands alone. */
@Component({
  selector: 'app-payment-donut',
  imports: [TakaPipe],
  template: `
    <div class="wrap">
      <div class="ring">
        <svg viewBox="-60 -60 120 120" role="img" [attr.aria-label]="ariaLabel() + ', total ' + total()">
          @for (s of slices(); track s.item.key) {
            <path [attr.d]="s.d" [style.fill]="s.item.color" [class.dim]="active() !== null && active() !== s.item.key"
              (mouseenter)="active.set(s.item.key)" (mouseleave)="active.set(null)" />
          }
        </svg>
        <div class="center">
          @if (focused(); as f) {
            <small>{{ f.label }}</small>
            <strong>{{ f.amount | taka }}</strong>
            <small>{{ pctOf(f) }}%</small>
          } @else {
            <small>{{ centerLabel() }}</small>
            <strong [class]="'tone-' + centerTone()">{{ centerValue() ?? total() | taka }}</strong>
            <small>{{ centerSub() ?? count() + ' payments' }}</small>
          }
        </div>
      </div>
      <ul>
        @for (i of items(); track i.key) {
          <li [class.on]="active() === i.key" (mouseenter)="active.set(i.key)" (mouseleave)="active.set(null)"
            tabindex="0" (focus)="active.set(i.key)" (blur)="active.set(null)">
            <i class="dot" [style.background]="i.color"></i>
            <span class="name">{{ i.label }}</span>
            <span class="pct tabular">{{ pctOf(i) }}%</span>
            <strong class="tabular">{{ i.amount | taka }}</strong>
          </li>
        }
      </ul>
    </div>
  `,
  styles: `
    :host { display: block; }
    .wrap { display: grid; grid-template-columns: 150px 1fr; gap: 1.1rem; align-items: center; }
    @media (max-width: 480px) { .wrap { grid-template-columns: 1fr; justify-items: center; } }
    .ring { position: relative; width: 150px; height: 150px; }
    svg { width: 100%; height: 100%; }
    path { stroke: var(--app-surface-0); stroke-width: 1; transition: opacity 0.15s, transform 0.15s; cursor: default; }
    path.dim { opacity: 0.3; }
    .center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; pointer-events: none; line-height: 1.2; }
    .center strong { font-size: 1rem; font-variant-numeric: tabular-nums; }
    .center strong.tone-good { color: #047857; }
    .center strong.tone-bad { color: var(--app-red-600); }
    .center small { font-size: 0.7rem; color: var(--app-text-muted-color); max-width: 90px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    ul { list-style: none; margin: 0; padding: 0; width: 100%; }
    li { display: grid; grid-template-columns: 12px 1fr auto auto; gap: 0.6rem; align-items: center; padding: 0.38rem 0.5rem; border-radius: 8px; font-size: 0.86rem; outline: none; }
    li.on, li:focus-visible { background: var(--app-surface-100); }
    .dot { width: 10px; height: 10px; border-radius: 3px; }
    .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pct { color: var(--app-text-muted-color); font-size: 0.78rem; }
  `,
})
export class PaymentDonut {
  readonly items = input.required<DonutItem[]>();
  /** What the ring shows in its centre when nothing is hovered. Defaults suit the payments chart. */
  readonly centerLabel = input('Total');
  readonly centerValue = input<number | null>(null);
  readonly centerSub = input<string | null>(null);
  readonly centerTone = input<'neutral' | 'good' | 'bad'>('neutral');
  readonly ariaLabel = input('Payments by method');
  readonly active = signal<string | null>(null);

  readonly total = computed(() => this.items().reduce((s, i) => s + i.amount, 0));
  readonly count = computed(() => this.items().reduce((s, i) => s + i.count, 0));
  readonly slices = computed(() => donutSlices(this.items(), (i) => i.amount));
  readonly focused = computed(() => this.items().find((i) => i.key === this.active()) ?? null);

  pctOf(i: DonutItem): number {
    return this.total() ? Math.round((i.amount / this.total()) * 100) : 0;
  }
}
