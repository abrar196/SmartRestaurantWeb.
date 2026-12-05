import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { EMPTY, Observable, catchError, finalize, forkJoin, of, tap } from 'rxjs';
import { CashClosePreview, DailyCashClose, PaymentMethod } from '../../core/api/api.models';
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

const METHOD_LABEL: Partial<Record<PaymentMethod, string>> = { Bkash: 'bKash', OnlineGateway: 'Online', RoomCharge: 'Room charge' };
const METHOD_COLOR: Partial<Record<PaymentMethod, string>> = {
  Cash: '#10b981', Card: '#3b82f6', Bkash: '#e2136e', Nagad: '#f7941d', Rocket: '#8c3494', Upay: '#0f9d58',
};
const draftKey = (date: string) => `srm.cashcount.${date}`;

/** Day-end cash close: live expected cash, note-by-note count, variance, close the day, history. */
@Component({
  selector: 'app-cash-close-page',
  imports: [FormsModule, RouterLink, ButtonModule, DialogModule, InputNumberModule, TextareaModule, TooltipModule, CountUp, LiveIndicator, DhakaPipe, TakaPipe],
  templateUrl: './cash-close-page.html',
  styleUrl: './cash-close-page.scss',
})
export class CashClosePage {
  private readonly api = inject(FinanceApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  readonly clock = inject(ClockService);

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
    return p ? expectedCash(this.opening(), p.cashSales, p.cashRefunds, p.cashExpenses) : 0;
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
    const out: string[] = [];
    const p = this.preview();
    if (!p) return out;
    if (p.openBillCount > 0) out.push(`${p.openBillCount} bill(s) still open or partly paid`);
    if (!this.hasCounted()) out.push('Count the cash in the drawer');
    if (this.variance().kind !== 'balanced' && !this.notes().trim()) out.push('Explain the difference in the notes');
    return out;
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

  askClose(): void {
    if (this.blockers().length) return;
    this.confirmOpen.set(true);
  }

  closeDay(): void {
    if (this.busy()) return;
    const d = this.day();
    this.busy.set(true);
    this.api
      .closeDay({ businessDate: d, openingCash: this.openingOverride(), countedCash: roundMoney(this.counted()), notes: this.notes().trim() || null })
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
        this.confirmOpen.set(false);
        this.saved.set(c);
        sessionStorage.removeItem(draftKey(d));
        this.toast.add({ severity: 'success', summary: 'Day closed', detail: `${d} closed. Counted ${c.countedCash.toLocaleString('en-IN')} BDT.`, life: 5000 });
      });
  }

  // ----- Helpers -----
  varianceText(v: number): string {
    return v === 0 ? 'Balanced' : v < 0 ? 'Short' : 'Over';
  }

  print(): void {
    window.print();
  }
}
