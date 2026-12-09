import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Expense } from '../../core/api/api.models';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput } from '../../shared/ui';

type Mode = 'view' | 'approve' | 'reject' | 'void';

/** Full record of one expense (who was paid, VAT, bill numbers, approval trail) with approve / reject / void actions. */
@Component({
  selector: 'app-expense-detail',
  imports: [FormsModule, AppButton, AppDialog, AppInput, DhakaPipe, TakaPipe],
  templateUrl: './expense-detail.html',
  styleUrl: './expense-detail.scss',
})
export class ExpenseDetail {
  readonly expense = input<Expense | null>(null);
  readonly methodLabel = input<string>('');
  readonly canApprove = input(false);
  readonly canVoid = input(false);
  readonly myEmployeeId = input<number | null>(null);
  readonly busy = input(false);

  readonly closed = output<void>();
  readonly approve = output<string | null>();
  readonly reject = output<string>();
  readonly voided = output<string>();

  readonly mode = signal<Mode>('view');
  text = '';

  /** Nobody approves their own expense (the API refuses it too). */
  readonly ownEntry = computed(() => this.expense()?.recordedById === this.myEmployeeId());
  readonly canReview = computed(() => {
    const e = this.expense();
    return !!e && this.canApprove() && e.status === 'Pending' && !e.isVoided && !this.ownEntry();
  });
  readonly canVoidThis = computed(() => {
    const e = this.expense();
    return !!e && this.canVoid() && e.status === 'Approved' && !e.isVoided;
  });

  readonly title = computed(() => {
    switch (this.mode()) {
      case 'approve':
        return 'Approve expense';
      case 'reject':
        return 'Reject expense';
      case 'void':
        return 'Void expense';
      default:
        return 'Expense details';
    }
  });

  start(m: Mode): void {
    this.text = '';
    this.mode.set(m);
  }

  close(): void {
    this.mode.set('view');
    this.closed.emit();
  }

  /** Reject and void need a reason of at least 3 letters; an approval note is optional. */
  textOk(): boolean {
    return this.mode() === 'approve' || this.text.trim().length >= 3;
  }

  confirm(): void {
    if (!this.textOk() || this.busy()) return;
    const t = this.text.trim();
    if (this.mode() === 'approve') this.approve.emit(t || null);
    if (this.mode() === 'reject') this.reject.emit(t);
    if (this.mode() === 'void') this.voided.emit(t);
  }

  /** Called by the page after a successful action. */
  done(): void {
    this.mode.set('view');
  }
}
