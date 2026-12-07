import { Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppNumber } from '../../../../shared/ui';
import { DiscountRequest } from '../../models/pos.models';
import { discountProblem } from '../../utils/pos-validation.utils';

/** Discount on the bill: a percent or a fixed amount, always with a reason. The server applies the outlet's limits. */
@Component({
  selector: 'app-discount-dialog',
  imports: [FormsModule, MatButtonToggleGroup, MatButtonToggle, AppDialog, AppButton, AppInput, AppNumber, TakaPipe],
  template: `
    <app-dialog header="Discount" [visible]="visible()" (visibleChange)="!$event && closed.emit()" width="380px">
      <div class="form">
        <mat-button-toggle-group hideSingleSelectionIndicator aria-label="Discount type" [ngModel]="mode()" (ngModelChange)="mode.set($event)">
          <mat-button-toggle value="percent">Percent</mat-button-toggle>
          <mat-button-toggle value="amount">Amount</mat-button-toggle>
        </mat-button-toggle-group>

        @if (mode() === 'percent') {
          <label for="dp">Percent</label>
          <app-number inputId="dp" [(ngModel)]="percent" [min]="0" [max]="100" [maxFractionDigits]="2" suffix="%" />
          <div class="quick">
            @for (p of [5, 10, 15, 20]; track p) {
              <button type="button" (click)="percent = p">{{ p }}%</button>
            }
          </div>
        } @else {
          <label for="da">Amount</label>
          <app-number inputId="da" [(ngModel)]="amount" mode="currency" [min]="0" [max]="subtotal()" />
        }

        <label for="dr">Reason (required)</label>
        <textarea appInput id="dr" rows="2" maxlength="200" [(ngModel)]="reason" placeholder="e.g. Regular guest, food delay"></textarea>
        <small class="muted">On a subtotal of {{ subtotal() | taka }}. VAT and service charge are worked out again after the discount.</small>
        @if (problem(); as p) {
          @if (touched()) { <p class="problem" role="alert">{{ p }}</p> }
        }
      </div>
      <ng-template #footer>
        <app-button label="Cancel" severity="secondary" [text]="true" (clicked)="closed.emit()" />
        <app-button label="Apply discount" icon="mi mi-check" [loading]="busy()" (clicked)="apply()" />
      </ng-template>
    </app-dialog>
  `,
  styles: `
    .form { display: flex; flex-direction: column; gap: 0.4rem; }
    label { font-size: 0.85rem; font-weight: 600; margin-top: 0.35rem; }
    .quick {
      display: flex;
      gap: 0.35rem;
      button {
        flex: 1;
        min-height: 36px;
        border: 1px solid var(--app-surface-300);
        border-radius: 8px;
        background: var(--app-surface-0);
        cursor: pointer;
        font: inherit;
        &:hover { background: var(--app-primary-50); }
      }
    }
    .muted { color: var(--app-text-muted-color); font-size: 0.78rem; }
    .problem { margin: 0; color: var(--app-red-700); font-size: 0.85rem; }
  `,
})
export class DiscountDialog {
  readonly visible = input(false);
  readonly subtotal = input.required<number>();
  readonly busy = input(false);
  readonly applied = output<DiscountRequest>();
  readonly closed = output<void>();

  readonly mode = signal<'percent' | 'amount'>('percent');
  percent: number | null = null;
  amount: number | null = null;
  reason = '';
  readonly touched = signal(false);

  /** A method, not computed(): the form fields are plain properties bound with ngModel. */
  problem(): string | null {
    return discountProblem(this.request(), this.subtotal());
  }

  constructor() {
    effect(() => {
      if (this.visible()) {
        this.percent = null;
        this.amount = null;
        this.reason = '';
        this.touched.set(false);
      }
    });
  }

  private request(): DiscountRequest {
    return this.mode() === 'percent'
      ? { percent: this.percent, amount: null, reason: this.reason }
      : { percent: null, amount: this.amount, reason: this.reason };
  }

  apply(): void {
    this.touched.set(true);
    const req = this.request();
    if (discountProblem(req, this.subtotal())) return; // the message shows now that touched is set
    this.applied.emit(req);
  }
}
