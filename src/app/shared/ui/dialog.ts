import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  TemplateRef,
  ViewEncapsulation,
  contentChild,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';

/**
 * Modal dialog, or a side drawer with position="right". It is a native <dialog> styled as a
 * Material dialog and stays inside the page's DOM, so page styles keep applying to its content.
 *
 *   <app-dialog [visible]="open()" (visibleChange)="open.set($event)" header="Edit" width="420px">
 *     ...content...
 *     <ng-template #footer><app-button label="Save" (clicked)="save()" /></ng-template>
 *   </app-dialog>
 *
 * Esc and the close button emit visibleChange(false); the page decides whether to close.
 */
@Component({
  selector: 'app-dialog',
  imports: [NgTemplateOutlet, MatIconButton],
  encapsulation: ViewEncapsulation.None,
  template: `
    <dialog
      #dlg
      class="app-dialog"
      [class]="'app-dialog ' + (position() === 'right' ? 'app-drawer ' : '') + (styleClass() ?? '')"
      [style.width]="width()"
      [attr.aria-label]="header() || null"
      (cancel)="onCancel($event)"
    >
      <header class="app-dialog-head">
        <h2>{{ header() }}</h2>
        <button matIconButton type="button" class="app-dialog-close" aria-label="Close" (click)="visibleChange.emit(false)">
          <i class="mi mi-close"></i>
        </button>
      </header>
      <div class="app-dialog-body">
        <ng-content />
      </div>
      @if (footer(); as f) {
        <footer class="app-dialog-foot">
          <ng-container [ngTemplateOutlet]="f" />
        </footer>
      }
    </dialog>
  `,
  styles: `
    app-dialog { display: contents; }
    dialog.app-dialog {
      padding: 0;
      border: 0;
      border-radius: 16px;
      width: 440px;
      max-width: calc(100vw - 1rem);
      max-height: calc(100dvh - 2rem);
      color: var(--app-text-color);
      background: var(--app-surface-0);
      box-shadow: 0 24px 48px rgba(15, 23, 42, 0.22);
      font-family: var(--app-font);
    }
    dialog.app-dialog[open] {
      display: flex;
      flex-direction: column;
      animation: app-dialog-in 0.18s ease-out;
    }
    dialog.app-drawer {
      margin: 0 0 0 auto;
      width: 30rem;
      height: 100dvh;
      max-height: 100dvh;
      border-radius: 16px 0 0 16px;
    }
    dialog.app-drawer[open] { animation: app-drawer-in 0.22s ease-out; }
    .app-dialog-head {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 1rem 0.75rem 0.5rem 1.25rem;
      h2 { margin: 0; flex: 1; font-size: 1.15rem; font-weight: 700; }
    }
    .app-dialog-close { color: var(--app-text-muted-color); }
    .app-dialog-body {
      flex: 1;
      overflow: auto;
      padding: 0.25rem 1.25rem 1.25rem;
    }
    .app-dialog-foot {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.75rem 1.25rem 1rem;
      border-top: 1px solid var(--app-surface-100);
    }
    html:has(dialog.app-dialog[open]) { overflow: hidden; }
    @keyframes app-dialog-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
    @keyframes app-drawer-in { from { transform: translateX(40px); opacity: 0.4; } }
  `,
})
export class AppDialog {
  readonly visible = input(false);
  readonly header = input<string | null | undefined>();
  /** CSS width, e.g. "420px". It never exceeds the screen width. */
  readonly width = input<string | null | undefined>();
  readonly position = input<'center' | 'right'>('center');
  /** Extra classes for the <dialog> element. */
  readonly styleClass = input<string | null | undefined>();
  readonly visibleChange = output<boolean>();

  readonly footer = contentChild<TemplateRef<unknown>>('footer');
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const el = this.dlg().nativeElement;
      // jsdom (unit tests) has no showModal/close; fall back to the open attribute.
      if (this.visible() && !el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      } else if (!this.visible() && el.open) {
        if (typeof el.close === 'function') el.close();
        else el.removeAttribute('open');
      }
    });
  }

  protected onCancel(e: Event): void {
    // Esc: let the page decide (it may refuse while saving).
    e.preventDefault();
    this.visibleChange.emit(false);
  }
}
