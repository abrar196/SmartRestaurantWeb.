import { Component, computed, input, output } from '@angular/core';
import { MatButton, MatButtonAppearance, MatIconButton } from '@angular/material/button';

export type ButtonSeverity = 'primary' | 'secondary' | 'success' | 'info' | 'warn' | 'danger' | 'error' | 'help' | 'contrast';

/**
 * The app's button: an Angular Material button with the options the pages need.
 *
 *   <app-button label="Save" icon="mi mi-check" [loading]="saving()" (clicked)="save()" />
 *   <app-button icon="mi mi-edit" [text]="true" severity="secondary" ariaLabel="Edit" (clicked)="edit()" />
 *
 * Without a label it renders a round icon button. `icon` takes the global icon classes ("mi mi-<name>").
 */
@Component({
  selector: 'app-button',
  imports: [MatButton, MatIconButton],
  host: { class: 'app-button', '[class.app-button-block]': 'block()' },
  template: `
    @if (label()) {
      <button
        [matButton]="appearance()"
        [type]="type()"
        [class]="classes()"
        [disabled]="disabled() || loading()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-busy]="loading() || null"
        (click)="clicked.emit($event)"
      >
        @if (iconClass() && iconPos() !== 'right') { <i [class]="iconClass()"></i> }
        {{ label() }}
        @if (iconClass() && iconPos() === 'right') { <i [class]="iconClass()"></i> }
      </button>
    } @else {
      <button
        matIconButton
        [type]="type()"
        [class]="classes()"
        [disabled]="disabled() || loading()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-busy]="loading() || null"
        (click)="clicked.emit($event)"
      >
        <i [class]="iconClass()"></i>
      </button>
    }
  `,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }
    :host.app-button-block { display: flex; }
    :host.app-button-block > button { width: 100%; }

    button { gap: 0.4rem; }
    button.mat-mdc-button-base:not(.mat-mdc-icon-button) { border-radius: 10px; }
    button i { font-size: 1.25rem; }
    button.mat-mdc-button-base:not(.mat-mdc-icon-button) i { margin: 0 -0.1rem; }

    /* Icon-only buttons: filled look unless [text] or [outlined]. */
    .mat-mdc-icon-button.v-filled {
      background: var(--sev, var(--mat-sys-primary));
      color: var(--sev-on, var(--mat-sys-on-primary));
      &:disabled { opacity: 0.45; }
    }
    .mat-mdc-icon-button.v-outlined { border: 1px solid currentColor; }
    .mat-mdc-icon-button { color: var(--sev, var(--mat-sys-on-surface-variant)); }
    .mat-mdc-icon-button.sev-primary { color: var(--sev, var(--mat-sys-primary)); }

    /* Severity colours drive the Material button tokens. */
    .sev-secondary { --sev: var(--app-surface-600); --sev-on: #fff; --sev-soft: var(--app-surface-100); }
    .sev-success { --sev: #15803d; --sev-on: #fff; --sev-soft: #dcfce7; }
    .sev-info { --sev: #2563eb; --sev-on: #fff; --sev-soft: #dbeafe; }
    .sev-warn { --sev: #c2410c; --sev-on: #fff; --sev-soft: #ffedd5; }
    .sev-danger, .sev-error { --sev: #dc2626; --sev-on: #fff; --sev-soft: #fee2e2; }
    .sev-help { --sev: #7c3aed; --sev-on: #fff; --sev-soft: #ede9fe; }
    .sev-contrast { --sev: #0f172a; --sev-on: #fff; --sev-soft: var(--app-surface-200); }
    [class*='sev-'] {
      --mat-button-filled-container-color: var(--sev, var(--mat-sys-primary));
      --mat-button-filled-label-text-color: var(--sev-on, var(--mat-sys-on-primary));
      --mat-button-text-label-text-color: var(--sev, var(--mat-sys-primary));
      --mat-button-outlined-label-text-color: var(--sev, var(--mat-sys-primary));
      --mat-button-outlined-outline-color: var(--sev, var(--mat-sys-outline));
    }
    /* Secondary filled buttons are soft grey, not dark. */
    .sev-secondary.mat-mdc-unelevated-button,
    .sev-secondary.v-filled {
      --mat-button-filled-container-color: var(--app-surface-100);
      --mat-button-filled-label-text-color: var(--app-surface-700);
      background: var(--app-surface-100);
      color: var(--app-surface-700);
    }

    /* Sizes */
    .size-small:not(.mat-mdc-icon-button) {
      --mat-button-filled-container-height: 32px;
      --mat-button-outlined-container-height: 32px;
      --mat-button-text-container-height: 32px;
      --mat-button-filled-horizontal-padding: 12px;
      --mat-button-outlined-horizontal-padding: 12px;
      --mat-button-text-horizontal-padding: 10px;
      font-size: 0.8125rem;
    }
    .size-large:not(.mat-mdc-icon-button) {
      --mat-button-filled-container-height: 48px;
      --mat-button-outlined-container-height: 48px;
      --mat-button-text-container-height: 48px;
      font-size: 1rem;
    }
    .mat-mdc-icon-button.size-small {
      --mat-icon-button-state-layer-size: 32px;
      width: 32px; height: 32px; padding: 0;
      i { font-size: 1.1rem; }
    }
    .mat-mdc-icon-button:not(.size-small) {
      --mat-icon-button-state-layer-size: 40px;
      width: 40px; height: 40px; padding: 0;
    }
    .mat-mdc-icon-button { display: inline-flex; align-items: center; justify-content: center; }
  `,
})
export class AppButton {
  readonly label = input<string | null | undefined>();
  readonly icon = input<string | null | undefined>();
  readonly iconPos = input<'left' | 'right'>('left');
  readonly severity = input<ButtonSeverity | null | undefined>();
  /** Text-only (no background). */
  readonly text = input(false);
  readonly outlined = input(false);
  /** Kept for markup compatibility: Material buttons are already rounded. */
  readonly rounded = input(false);
  readonly size = input<'small' | 'large' | null | undefined>();
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly ariaLabel = input<string | null | undefined>();
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  /** Extra classes for the inner <button>. "w-full" also makes the button fill its container. */
  readonly styleClass = input<string | null | undefined>();

  readonly clicked = output<MouseEvent>();

  readonly block = computed(() => /(^|\s)w-full(\s|$)/.test(this.styleClass() ?? ''));
  readonly appearance = computed<MatButtonAppearance>(() =>
    this.text() ? 'text' : this.outlined() ? 'outlined' : 'filled',
  );
  readonly iconClass = computed(() => (this.loading() ? 'mi mi-progress_activity mi-spin' : (this.icon() ?? '')));
  readonly classes = computed(() => {
    const variant = this.text() ? 'v-text' : this.outlined() ? 'v-outlined' : 'v-filled';
    const sev = this.severity() ? `sev-${this.severity()}` : 'sev-primary';
    const size = this.size() ? `size-${this.size()}` : '';
    return [variant, sev, size, this.styleClass() ?? ''].filter(Boolean).join(' ');
  });
}
