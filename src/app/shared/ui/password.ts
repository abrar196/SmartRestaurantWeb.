import { Component, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { AppInput } from './input';

/** Password box with a show/hide button; works with ngModel and formControlName. */
@Component({
  selector: 'app-password',
  imports: [AppInput],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AppPassword), multi: true }],
  host: { class: 'app-password' },
  template: `
    <input
      appInput
      [id]="inputId() ?? ''"
      [type]="shown() ? 'text' : 'password'"
      [value]="value()"
      [attr.autocomplete]="autocomplete()"
      [attr.aria-label]="ariaLabel() || null"
      [disabled]="isDisabled()"
      (input)="onInput($any($event.target).value)"
      (blur)="onTouched()"
    />
    <button type="button" class="eye" [attr.aria-label]="shown() ? 'Hide password' : 'Show password'" [attr.aria-pressed]="shown()" (click)="shown.set(!shown())">
      <i [class]="shown() ? 'mi mi-visibility_off' : 'mi mi-visibility'"></i>
    </button>
  `,
  styles: `
    :host { position: relative; display: block; }
    input { width: 100%; padding-right: 2.75rem; }
    .eye {
      position: absolute;
      right: 0.35rem;
      top: 50%;
      transform: translateY(-50%);
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--app-text-muted-color);
      cursor: pointer;
      &:hover { background: var(--app-surface-100); }
    }
  `,
})
export class AppPassword implements ControlValueAccessor {
  readonly inputId = input<string | null | undefined>();
  readonly autocomplete = input<string>('current-password');
  readonly ariaLabel = input<string | null | undefined>();

  readonly value = signal('');
  readonly shown = signal(false);
  readonly isDisabled = signal(false);

  private onChange: (v: string) => void = () => {};
  protected onTouched: () => void = () => {};

  writeValue(v: unknown): void { this.value.set(typeof v === 'string' ? v : ''); }
  registerOnChange(fn: (v: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.isDisabled.set(d); }

  protected onInput(v: string): void {
    this.value.set(v);
    this.onChange(v);
  }
}
