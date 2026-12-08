import { RetryKey } from '../../core/http/retry-key';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, Observable, catchError, finalize, forkJoin, of, tap } from 'rxjs';
import { CashClosePreview, CloseDayRequest, DailyCashClose, PaymentMethod } from '../../core/api/api.models';
import { FinanceApiService } from '../../core/api/finance-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { addDays } from '../../core/time/business-time';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { BDT_DENOMINATIONS, CashCount, countTotal, expectedCash, roundMoney, varianceOf } from './cash-count';
import { AppButton, AppDialog, AppInput, AppNumber, ToastService } from '../../shared/ui';
import { MatTooltip } from '@angular/material/tooltip';

const METHOD_LABEL: Partial<Record<PaymentMethod, string>> = { Bkash: 'bKash', OnlineGateway: 'Online', RoomCharge: 'Room charge', DeliveryApp: 'Delivery app' };
const METHOD_COLOR: Partial<Record<PaymentMethod, string>> = {
  Cash: '#10b981', Card: '#3b82f6', Bkash: '#e2136e', Nagad: '#f7941d', Rocket: '#8c3494', Upay: '#0f9d58',
};
const draftKey = (date: string) => `srm.cashcount.${date}`;

/** Day-end cash close: live expected cash, note-by-note count, variance, close the day, history. */
import { OfflineService } from '../../core/offline/offline.service';
@Component({
  selector: 'app-cash-close-page',
  imports: [FormsModule, RouterLink, AppButton, AppDialog, AppNumber, AppInput, MatTooltip, CountUp, LiveIndicator, DhakaPipe, TakaPipe],
  templateUrl: './cash-close-page.html',
  styleUrl: './cash-close-page.scss',
})
export class CashClosePage {
  private readonly closeKey = new RetryKey();
  private readonly api = inject(FinanceApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);
  readonly offline = inject(OfflineService);

  readonly canClose = this.auth.hasPermission(Permission.CashClose);
  readonly canView = this.auth.hasPermission(Permission.CashCloseView);
  readonly denominations = BDT_DENOMINATIONS;

  readonly day = signal(this.clock.businessDate());
  readonly preview = signal<CashClosePreview | null>(null);
  readonly saved = signal<DailyCashClose | null>(null);
  readonly history = signal<DailyCashClose[]>([]);
  readonly busy = signal(false);

  readonly poller = createPoller(() => this.load(), 15_000);

  // ----- Count -----
  readonly count = signal<CashCount>({});
  /** Typed total instead of counting notes. */
  readonly manualTotal = signal<number | null>(null);
  readonly openingOverride = signal<number | null>(null);
  readonly notes = signal('');

  readonly countedFromNotes = computed(() => countTotal(this.count()));
  readonly counted = computed(() => this.manualTotal() ?? this.countedFromNotes());
  readonly hasCounted = computed(() => this.manualTotal() !== null || this.countedFromNotes() > 0);

  readonly opening = computed(() => this.openingOverride() ?? this.preview()?.suggestedOpeningCash ?? 0);
  readonly expected = computed(() => {
    const p = this.preview();
    return p ? expectedCash(this.opening(), p.cashSales, p.cashRefunds, p.cashExpenses, p.cashSupplierPayments ?? 0) : 0;
  });
  readonly variance = computed(() => varianceOf(this.counted(), this.expected()));

  readonly isToday = computed(() => this.day() === this.clock.businessDate());
  readonly dayLabel = computed(() =>
    new Date(`${this.day()}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  );

  readonly methods = computed(() => {
    const rows = (this.preview()?.byPaymentMethod ?? []).filter((m) => m.received || m.refunded);
    const max = Math.max(1, ...rows.map((m) => m.net));
    const total = rows.reduce((s, m) => s + m.net, 0);
    return rows
      .map((m) => ({ ...m, label: METHOD_LABEL[m.method] ?? m.method, color: METHOD_COLOR[m.method] ?? '#64748b', pct: (m.net / max) * 100, share: total ? (m.net / total) * 100 : 0 }))
      .sort((a, b) => b.net - a.net);
  });

  readonly blockers = computed(() => {
    /** text: the full line in the list; short: what the button says when it is the only thing left; target: where to fix it. */
    const out: { text: string; short: string; target: string }[] = [];
    const p = this.preview();
    if (!p) return out;
    if (p.openBillCount > 0)
      out.push({ text: `${p.openBillCount} bill(s) still open or partly paid`, short: `Settle ${p.openBillCount} open bill(s) first`, target: 'cc-open-bills' });
    if (!this.hasCounted()) out.push({ text: 'Count the cash in the drawer', short: 'Count the cash first', target: 'cc-count' });
    if (this.variance().kind !== 'balanced' && !this.notes().trim())
      out.push({ text: 'Explain the difference in the notes', short: 'Explain the difference first', target: 'cn' });
    return out;
  });
  /** The button says what is still missing, so a greyed-out button never looks like a locked page. */
  readonly closeLabel = computed(() => {
    const b = this.blockers();
    if (b.length === 0) return 'Close the day';
    if (b.length === 1) return b[0]!.short;
    return `${b.length} things to fix before closing`;
  });

  constructor() {
    effect(() => {
      const d = this.day();
      untracked(() => {
        this.preview.set(null);
        this.saved.set(null);
        this.openingOverride.set(null);
        this.notes.set('');
        this.restoreDraft(d);
        this.poller.refresh();
      });
    });
    // Keep the count safe across reloads until the day is closed.
    effect(() => {
      const c = this.count();
      const m = this.manualTotal();
      const d = untracked(() => this.day());
      if (untracked(() => this.saved())) return;
      try {
        sessionStorage.setItem(draftKey(d), JSON.stringify({ c, m }));
      } catch {
        /* storage full or blocked: the draft is a convenience only */
      }
    });
  }

  private load(): Observable<unknown> {
    const d = this.day();
    const history$ = this.canView ? this.api.listCloses(addDays(d, -30), d).pipe(catchError(() => of(null))) : of(null);
    const preview$ = this.canClose ? this.api.preview(d) : of(null);
    return forkJoin({ p: preview$, h: history$ }).pipe(
      tap(({ p, h }) => {
        if (this.day() !== d) return;
        this.preview.set(p);
        if (h) this.history.set([...h.items].sort((a, b) => b.businessDate.localeCompare(a.businessDate)));
        const closed = h?.items.find((x) => x.businessDate === d) ?? null;
        if (closed) this.saved.set(closed);
        else if (p?.alreadyClosed && this.canView && !this.saved()) {
          this.api.getClose(d).subscribe({ next: (c) => this.saved.set(c), error: () => {} });
        }
      }),
    );
  }

  shiftDay(n: number): void {
    const next = addDays(this.day(), n);
    if (next > this.clock.businessDate()) return;
    this.day.set(next);
  }

  // ----- Counting -----
  setCount(d: number, v: number | null): void {
    this.manualTotal.set(null);
    this.count.update((c) => ({ ...c, [d]: Math.max(0, Math.floor(v ?? 0)) }));
  }

  bump(d: number, by: number): void {
    this.setCount(d, (this.count()[d] ?? 0) + by);
  }

  clearCount(): void {
    this.count.set({});
    this.manualTotal.set(null);
  }

  useExpected(): void {
    this.manualTotal.set(this.expected());
  }

  private restoreDraft(d: string): void {
    try {
      const raw = sessionStorage.getItem(draftKey(d));
      const v = raw ? (JSON.parse(raw) as { c: CashCount; m: number | null }) : null;
      this.count.set(v?.c ?? {});
      this.manualTotal.set(v?.m ?? null);
    } catch {
      this.count.set({});
      this.manualTotal.set(null);
    }
  }

  // ----- Close -----
  readonly confirmOpen = signal(false);
  /** Briefly highlights the list of what is missing after a tap that could not close the day. */
  readonly flashBlockers = signal(false);
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  /** Always answers a tap: opens the confirm when ready, otherwise says what is missing and goes to the first thing to fix. */
  askClose(): void {
    const b = this.blockers();
    if (!b.length) {
      this.confirmOpen.set(true);
      return;
    }
    this.toast.add({
      severity: 'warn',
      summary: b.length === 1 ? 'One thing left before closing' : `${b.length} things left before closing`,
      detail: b.map((x) => x.text).join(' · '),
      life: 5000,
    });
    const el = document.getElementById(b[0]!.target);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLTextAreaElement) el.focus({ preventScroll: true });
    clearTimeout(this.flashTimer);
    this.flashBlockers.set(false);
    // Next frame, so a second tap restarts the animation.
    requestAnimationFrame(() => this.flashBlockers.set(true));
    this.flashTimer = setTimeout(() => this.flashBlockers.set(false), 1600);
  }

  closeDay(): void {
    if (this.busy()) return;
    const d = this.day();
    this.busy.set(true);
    this.api
      .closeDay(this.withKey({ businessDate: d, openingCash: this.openingOverride(), countedCash: roundMoney(this.counted()), notes: this.notes().trim() || null }))
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
        catchError((err) => {
          this.toast.add({ severity: 'error', summary: 'Day not closed', detail: toApiError(err).message, life: 7000 });
          return EMPTY;
        }),
      )
      .subscribe((c) => {
        this.closeKey.done();
        this.confirmOpen.set(false);
        this.saved.set(c);
        sessionStorage.removeItem(draftKey(d));
        this.toast.add({ severity: 'success', summary: 'Day closed', detail: `${d} closed. Counted ${c.countedCash.toLocaleString('en-IN')} BDT.`, life: 5000 });
      });
  }

  /** A retry of the same close returns the saved close instead of "already closed". */
  private withKey(request: CloseDayRequest): CloseDayRequest {
    return { ...request, idempotencyKey: this.closeKey.for(request) };
  }

  // ----- Helpers -----
  varianceText(v: number): string {
    return v === 0 ? 'Balanced' : v < 0 ? 'Short' : 'Over';
  }

  print(): void {
    window.print();
  }
}
