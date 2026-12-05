import { Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import { MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatSelect } from '@angular/material/select';

/**
 * Drop-down list (Material select in an outline form field), used with ngModel.
 *
 *   <app-select inputId="sup" [options]="suppliers()" optionLabel="name" optionValue="supplierId"
 *               [(ngModel)]="supplierId" [filter]="true" [showClear]="true" placeholder="None" />
 *
 * Without optionValue the whole option is the value; without optionLabel the option itself is shown.
 */
@Component({
  selector: 'app-select',
  imports: [MatFormField, MatSelect, MatOption, MatSuffix, MatIconButton],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AppSelect), multi: true }],
  host: { class: 'app-select', '[class.app-select-small]': "size() === 'small'" },
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-select
        [id]="inputId() ?? ''"
        [value]="value()"
        [placeholder]="placeholder() ?? ''"
        [disabled]="isDisabled()"
        [aria-label]="ariaLabel() ?? ''"
        panelWidth=""
        (selectionChange)="choose($event.value)"
        (openedChange)="!$event && query.set('')"
      >
        @if (filter()) {
          <div class="app-select-search">
            <i class="mi mi-search"></i>
            <input
              type="text"
              placeholder="Search…"
              autocomplete="off"
              [value]="query()"
              (input)="query.set($any($event.target).value)"
              (keydown)="$event.stopPropagation()"
            />
          </div>
        }
        @if (showClear() && placeholder()) {
          <mat-option [value]="null" class="app-select-none">{{ placeholder() }}</mat-option>
        }
        @for (o of visible(); track $index) {
          <mat-option [value]="valueOf(o)" [disabled]="isOptionDisabled(o)">{{ labelOf(o) }}</mat-option>
        }
        @if (filter() && !visible().length) {
          <mat-option disabled>No results</mat-option>
        }
      </mat-select>
      @if (loading()) {
        <i matSuffix class="mi mi-progress_activity mi-spin app-select-busy"></i>
      } @else if (showClear() && value() !== null && value() !== undefined && !isDisabled()) {
        <button matIconButton matSuffix type="button" class="app-select-clear" aria-label="Clear" (click)="$event.stopPropagation(); choose(null)">
          <i class="mi mi-close"></i>
        </button>
      }
    </mat-form-field>
  `,
  styles: `
    :host { display: inline-block; vertical-align: middle; min-width: 10rem; }
    mat-form-field { width: 100%; }
    .app-select-clear {
      --mat-icon-button-state-layer-size: 28px;
      width: 28px; height: 28px; padding: 0; margin-right: 4px;
      display: inline-flex; align-items: center; justify-content: center;
      i { font-size: 1rem; }
    }
    .app-select-busy { margin-right: 8px; color: var(--app-text-muted-color); }
    .app-select-search {
      position: sticky;
      top: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.5rem 0.75rem;
      background: var(--mat-sys-surface-container, #fff);
      border-bottom: 1px solid var(--app-surface-200);
      i { color: var(--app-text-muted-color); }
      input { flex: 1; border: 0; outline: 0; font: inherit; background: transparent; padding: 0.25rem 0; }
    }
    .app-select-none { color: var(--app-text-muted-color); }
  `,
})
export class AppSelect<T = unknown> implements ControlValueAccessor {
  readonly options = input<readonly T[] | null | undefined>([]);
  readonly optionLabel = input<string | null | undefined>();
  readonly optionValue = input<string | null | undefined>();
  readonly optionDisabled = input<string | null | undefined>();
  readonly placeholder = input<string | null | undefined>();
  readonly filter = input(false);
  /** Field(s) searched by the filter; defaults to optionLabel. Comma-separated for several. */
  readonly filterBy = input<string | null | undefined>();
  readonly showClear = input(false);
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly inputId = input<string | null | undefined>();
  readonly ariaLabel = input<string | null | undefined>();
  readonly size = input<'small' | 'large' | null | undefined>();

  readonly value = signal<unknown>(null);
  readonly query = signal('');
  private readonly formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  readonly visible = computed(() => {
    const all = this.options() ?? [];
    const q = this.query().trim().toLowerCase();
    if (!q) return all;
    const fields = (this.filterBy() || this.optionLabel() || '').split(',').map((f) => f.trim()).filter(Boolean);
    return all.filter((o) => {
      const texts = fields.length ? fields.map((f) => this.read(o, f)) : [o];
      return texts.some((t) => String(t ?? '').toLowerCase().includes(q));
    });
  });

  private onChange: (v: unknown) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: unknown): void { this.value.set(v ?? null); }
  registerOnChange(fn: (v: unknown) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.formDisabled.set(d); }

  protected choose(v: unknown): void {
    this.value.set(v);
    this.onChange(v);
    this.onTouched();
  }

  labelOf(o: T): string {
    const f = this.optionLabel();
    return String((f ? this.read(o, f) : o) ?? '');
  }

  valueOf(o: T): unknown {
    const f = this.optionValue();
    return f ? this.read(o, f) : o;
  }

  isOptionDisabled(o: T): boolean {
    const f = this.optionDisabled();
    return f ? !!this.read(o, f) : false;
  }

  private read(o: T, path: string): unknown {
    return path.split('.').reduce<unknown>((acc, k) => (acc == null ? acc : (acc as Record<string, unknown>)[k]), o);
  }
}
