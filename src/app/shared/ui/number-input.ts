import { Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatFormField, MatPrefix, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';

/**
 * Number field (Material outline form field) with lakh/crore grouping, used with ngModel.
 *
 *   <app-number inputId="price" [(ngModel)]="price" mode="currency" [min]="0" />      → ৳ 1,25,000.00
 *   <app-number [(ngModel)]="qty" [min]="1" [showButtons]="true" />                   → whole numbers
 *   <app-number [(ngModel)]="kg" [maxFractionDigits]="3" suffix=" kg" />
 *
 * Whole numbers unless maxFractionDigits is given; currency mode always has 2 decimals (BDT).
 * While focused the field shows the plain number; on blur it is clamped to min/max and grouped.
 */
@Component({
  selector: 'app-number',
  imports: [MatFormField, MatInput, MatPrefix, MatSuffix, MatIconButton],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AppNumber), multi: true }],
  host: { class: 'app-number' },
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      @if (showButtons() && buttonLayout() === 'horizontal') {
        <button matIconButton matPrefix type="button" class="step" aria-label="Decrease" [disabled]="isDisabled()" (click)="stepBy(-1)">
          <i class="mi mi-remove"></i>
        </button>
      }
      @if (prefixText()) { <span matTextPrefix class="affix">{{ prefixText() }}&nbsp;</span> }
      <input
        matInput
        [id]="inputId() ?? ''"
        type="text"
        [attr.inputmode]="maxDigits() > 0 ? 'decimal' : 'numeric'"
        autocomplete="off"
        [value]="text()"
        [placeholder]="placeholder() ?? ''"
        [disabled]="isDisabled()"
        [attr.aria-label]="ariaLabel() || null"
        (focus)="onFocus()"
        (input)="onInput($any($event.target).value)"
        (blur)="onBlur()"
        (keydown.arrowup)="$event.preventDefault(); stepBy(1)"
        (keydown.arrowdown)="$event.preventDefault(); stepBy(-1)"
      />
      @if (suffix()) { <span matTextSuffix class="affix">{{ suffix() }}</span> }
      @if (showButtons()) {
        <span matSuffix class="steps">
          @if (buttonLayout() !== 'horizontal') {
            <button matIconButton type="button" class="step" aria-label="Decrease" [disabled]="isDisabled()" (click)="stepBy(-1)">
              <i class="mi mi-remove"></i>
            </button>
          }
          <button matIconButton type="button" class="step" aria-label="Increase" [disabled]="isDisabled()" (click)="stepBy(1)">
            <i class="mi mi-add"></i>
          </button>
        </span>
      }
    </mat-form-field>
  `,
  styles: `
    :host { display: inline-block; vertical-align: middle; }
    mat-form-field { width: 100%; }
    input { font-variant-numeric: tabular-nums; }
    .affix { color: var(--app-text-muted-color); white-space: pre; }
    .steps { display: inline-flex; }
    .step {
      --mat-icon-button-state-layer-size: 32px;
      width: 32px; height: 32px; padding: 0;
      display: inline-flex; align-items: center; justify-content: center;
      i { font-size: 1.1rem; }
    }
  `,
})
export class AppNumber implements ControlValueAccessor {
  readonly inputId = input<string | null | undefined>();
  readonly min = input<number | null | undefined>();
  readonly max = input<number | null | undefined>();
  readonly step = input(1);
  /** "currency" shows ৳ and 2 decimals. */
  readonly mode = input<'decimal' | 'currency'>('decimal');
  readonly minFractionDigits = input<number | null | undefined>();
  readonly maxFractionDigits = input<number | null | undefined>();
  readonly prefix = input<string | null | undefined>();
  readonly suffix = input<string | null | undefined>();
  readonly placeholder = input<string | null | undefined>();
  readonly showButtons = input(false);
  readonly buttonLayout = input<'horizontal' | 'stacked' | 'vertical'>('stacked');
  readonly ariaLabel = input<string | null | undefined>();
  readonly disabled = input(false);

  private readonly value = signal<number | null>(null);
  private readonly focused = signal(false);
  private readonly draft = signal<string | null>(null);
  private readonly formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  readonly maxDigits = computed(() => (this.mode() === 'currency' ? 2 : (this.maxFractionDigits() ?? 0)));
  readonly minDigits = computed(() =>
    Math.min(this.mode() === 'currency' ? 2 : (this.minFractionDigits() ?? 0), this.maxDigits()),
  );
  readonly prefixText = computed(() => this.prefix() ?? (this.mode() === 'currency' ? '৳' : ''));

  private readonly grouped = computed(
    () =>
      new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: this.minDigits(),
        maximumFractionDigits: this.maxDigits(),
      }),
  );

  readonly text = computed(() => {
    if (this.focused() && this.draft() !== null) return this.draft()!;
    const v = this.value();
    if (v === null) return '';
    return this.focused() ? this.plain(v) : this.grouped().format(v);
  });

  private onChange: (v: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: unknown): void {
    const n = typeof v === 'number' ? v : v === null || v === undefined || v === '' ? null : Number(v);
    this.value.set(n === null || Number.isNaN(n) ? null : n);
    this.draft.set(null);
  }
  registerOnChange(fn: (v: number | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.formDisabled.set(d); }

  protected onFocus(): void {
    this.focused.set(true);
    this.draft.set(null);
  }

  protected onInput(raw: string): void {
    this.draft.set(raw);
    const n = this.parse(raw);
    if (n === undefined) return; // not a number yet, e.g. "-" or "12."
    this.value.set(n);
    this.onChange(n);
  }

  protected onBlur(): void {
    this.focused.set(false);
    this.draft.set(null);
    const v = this.value();
    if (v !== null) {
      const fixed = this.clamp(this.round(v));
      if (fixed !== v) {
        this.value.set(fixed);
        this.onChange(fixed);
      }
    }
    this.onTouched();
  }

  protected stepBy(dir: 1 | -1): void {
    if (this.isDisabled()) return;
    const next = this.clamp(this.round((this.value() ?? 0) + dir * this.step()));
    this.value.set(next);
    this.draft.set(null);
    this.onChange(next);
  }

  /** null = empty, undefined = not parseable yet. */
  private parse(raw: string): number | null | undefined {
    const s = raw.replace(/[৳,\s]/g, '').replace(this.suffix() ?? '\u0000', '');
    if (s === '') return null;
    const allowNeg = (this.min() ?? -1) < 0;
    const re = this.maxDigits() > 0 ? (allowNeg ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/) : allowNeg ? /^-?\d*$/ : /^\d*$/;
    if (!re.test(s) || s === '-' || s === '.' || s.endsWith('.')) return undefined;
    const n = Number(s);
    return Number.isFinite(n) ? n : undefined;
  }

  private round(v: number): number {
    const f = 10 ** this.maxDigits();
    return Math.round(v * f) / f;
  }

  private clamp(v: number): number {
    const min = this.min();
    const max = this.max();
    if (min !== null && min !== undefined && v < min) return min;
    if (max !== null && max !== undefined && v > max) return max;
    return v;
  }

  private plain(v: number): string {
    return this.minDigits() > 0 ? v.toFixed(this.minDigits()) : String(v);
  }
}
