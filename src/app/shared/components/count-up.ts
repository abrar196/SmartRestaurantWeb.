import { Component, effect, input, signal, untracked } from '@angular/core';

const taka = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const int = new Intl.NumberFormat('en-IN');

/** A number that animates from its old value to the new one (used for live KPIs). */
@Component({
  selector: 'app-count-up',
  template: `{{ text() }}`,
  styles: `:host { font-variant-numeric: tabular-nums; }`,
})
export class CountUp {
  readonly value = input.required<number>();
  readonly format = input<'taka' | 'int'>('int');

  private readonly shown = signal(0);
  readonly text = signal('0');
  private frame = 0;

  constructor() {
    effect(() => {
      const target = this.value() ?? 0;
      const fmt = this.format();
      untracked(() => this.animate(target, fmt));
    });
  }

  private animate(target: number, fmt: 'taka' | 'int'): void {
    cancelAnimationFrame(this.frame);
    const from = this.shown();
    const start = performance.now();
    const duration = Math.abs(target - from) < 1 ? 0 : 700;
    const render = (v: number) => this.text.set(fmt === 'taka' ? `৳${taka.format(Math.round(v))}` : int.format(Math.round(v)));

    const step = (t: number) => {
      const p = duration === 0 ? 1 : Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = from + (target - from) * eased;
      this.shown.set(v);
      render(v);
      if (p < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}
