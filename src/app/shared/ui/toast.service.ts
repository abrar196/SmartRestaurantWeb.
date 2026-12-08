import { Component, Injectable, inject } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';

export type ToastSeverity = 'success' | 'info' | 'warn' | 'error';

export interface ToastMessage {
  severity?: ToastSeverity | string;
  summary?: string;
  detail?: string;
  /** Milliseconds on screen. Default 3000. */
  life?: number;
}

const ICONS: Record<string, string> = {
  success: 'mi mi-check_circle',
  info: 'mi mi-info',
  warn: 'mi mi-warning',
  error: 'mi mi-error',
};

/** Short notifications in the top-right corner (Material snack bar). */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);

  add(message: ToastMessage): void {
    const severity = message.severity ?? 'info';
    this.snackBar.openFromComponent(ToastView, {
      data: { ...message, severity },
      duration: message.life ?? 3000,
      horizontalPosition: 'right',
      verticalPosition: 'top',
      panelClass: ['app-toast', `app-toast-${severity}`],
      politeness: severity === 'error' ? 'assertive' : 'polite',
    });
  }
}

@Component({
  selector: 'app-toast-view',
  template: `
    <div class="toast">
      <i [class]="icon"></i>
      <div class="text">
        @if (data.summary) { <strong>{{ data.summary }}</strong> }
        @if (data.detail) { <span>{{ data.detail }}</span> }
      </div>
      <button type="button" class="close" aria-label="Dismiss" (click)="ref.dismiss()"><i class="mi mi-close"></i></button>
    </div>
  `,
  styles: `
    .toast { display: flex; align-items: flex-start; gap: 0.6rem; min-width: 260px; max-width: 380px; }
    .toast > i { font-size: 1.35rem; margin-top: 0.05rem; }
    .text { flex: 1; display: flex; flex-direction: column; gap: 0.15rem; line-height: 1.35; }
    strong { font-weight: 700; }
    span { opacity: 0.9; font-size: 0.875rem; }
    .close { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0; opacity: 0.7; }
    .close:hover { opacity: 1; }
  `,
})
export class ToastView {
  readonly data = inject<ToastMessage>(MAT_SNACK_BAR_DATA);
  readonly ref = inject<MatSnackBarRef<ToastView>>(MatSnackBarRef);
  readonly icon = ICONS[this.data.severity ?? 'info'] ?? ICONS['info'];
}
