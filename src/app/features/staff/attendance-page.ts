import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, of, tap } from 'rxjs';
import { AttendanceRegister, AttendanceRegisterRow, AttendanceStatus, MonthlyAttendance } from '../../core/api/api.models';
import { StaffApiService } from '../../core/api/staff-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { addDays } from '../../core/time/business-time';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { AppButton, AppDialog, AppInput, AppSelect, AppSkeleton, ToastService } from '../../shared/ui';
import { isSuperAdmin, isSuperAdminOnlyRole, timeLabel } from '../admin/admin-rules';
import { MARKABLE, STATUS_META, addMonths, dayHead, dhakaTimeInput, minutesLabel, monthLabel, monthOf } from './attendance-rules';

type Tab = 'day' | 'month';

interface EditForm {
  row: AttendanceRegisterRow;
  status: AttendanceStatus;
  checkIn: string;
  checkOut: string;
  note: string;
}

/**
 * Attendance register (attendance.manage). Day tab: one row per employee, tap a status, or open a row to enter times and a note.
 * Month tab: employees × days with totals. The server decides Present or Late from the check-in time.
 */
@Component({
  selector: 'app-attendance-page',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppSelect, AppSkeleton, LiveIndicator, DhakaPipe],
  templateUrl: './attendance-page.html',
  styleUrls: ['../admin/admin-shared.scss', './attendance-page.scss'],
})
export class AttendancePage {
  private readonly api = inject(StaffApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly meta = STATUS_META;
  readonly markable = MARKABLE;
  readonly allStatuses = Object.keys(STATUS_META) as AttendanceStatus[];
  readonly statusOptions = MARKABLE.map((s) => ({ label: STATUS_META[s].label, value: s }));
  readonly minutes = minutesLabel;
  readonly timeLabel = timeLabel;
  readonly monthLabel = monthLabel;

  readonly tab = signal<Tab>('day');
  readonly date = signal(this.clock.businessDate());
  readonly month = signal(monthOf(this.clock.businessDate()));

  readonly register = signal<AttendanceRegister | null>(null);
  readonly sheet = signal<MonthlyAttendance | null>(null);
  readonly savingId = signal<number | null>(null);
  readonly search = signal('');

  private readonly iAmSuper = computed(() => isSuperAdmin(this.auth.user()?.roleName));
  private readonly myId = computed(() => this.auth.user()?.employeeId);

  readonly poller = createPoller(() => this.load(), 30_000);

  readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    const rows = this.register()?.rows ?? [];
    return q ? rows.filter((r) => r.fullName.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q)) : rows;
  });

  /** Counts for the chips above the register. */
  readonly counts = computed(() => {
    const c: Record<AttendanceStatus | 'Unmarked', number> = { Present: 0, Late: 0, HalfDay: 0, Absent: 0, Leave: 0, WeeklyOff: 0, Holiday: 0, Unmarked: 0 };
    for (const r of this.register()?.rows ?? []) c[r.record?.status ?? 'Unmarked']++;
    return c;
  });

  readonly sheetDays = computed(() => (this.sheet()?.rows[0]?.days ?? []).map((d) => ({ date: d.date, ...dayHead(d.date) })));
  readonly isToday = computed(() => this.date() === this.clock.businessDate());
  readonly isThisMonth = computed(() => this.month() === monthOf(this.clock.businessDate()));

  constructor() {
    effect(() => {
      this.tab();
      this.date();
      this.month();
      untracked(() => this.poller.refresh());
    });
  }

  private load(): Observable<unknown> {
    if (this.tab() === 'day') {
      const date = this.date();
      return this.api.register(date).pipe(tap((r) => date === this.date() && this.register.set(r)));
    }
    const month = this.month();
    return month ? this.api.month(month).pipe(tap((m) => month === this.month() && this.sheet.set(m))) : of(null);
  }

  // ----- navigation -----
  shiftDate(days: number): void {
    const next = addDays(this.date(), days);
    if (next > this.clock.businessDate()) return;
    this.register.set(null);
    this.date.set(next);
  }

  setDate(v: string): void {
    if (!v || v > this.clock.businessDate()) return;
    this.register.set(null);
    this.date.set(v);
  }

  shiftMonth(n: number): void {
    const next = addMonths(this.month(), n);
    if (next > monthOf(this.clock.businessDate())) return;
    this.sheet.set(null);
    this.month.set(next);
  }

  setMonth(v: string): void {
    if (!v || v > monthOf(this.clock.businessDate())) return;
    this.sheet.set(null);
    this.month.set(v);
  }

  // ----- rules mirrored from the API (it checks again) -----
  /** Why this row cannot be changed by me, or null. */
  lockReason(row: AttendanceRegisterRow): string | null {
    if (this.iAmSuper()) return null;
    if (row.employeeId === this.myId()) return 'You cannot mark your own attendance';
    if (isSuperAdminOnlyRole(row.roleName)) return 'Only the SuperAdmin marks this person';
    return null;
  }

  // ----- quick mark -----
  quickMark(row: AttendanceRegisterRow, status: AttendanceStatus): void {
    if (this.lockReason(row) || this.savingId() !== null) return;
    const rec = row.record;
    if (rec && (rec.status === status || (status === 'Present' && rec.status === 'Late'))) return;
    // Keep the times of a worked day when switching between worked statuses.
    const keep = STATUS_META[status].worked && rec?.checkInAt;
    this.save(row, {
      status,
      checkInTime: keep ? `${dhakaTimeInput(rec!.checkInAt)}:00` : null,
      checkOutTime: keep && rec!.checkOutAt ? `${dhakaTimeInput(rec!.checkOutAt)}:00` : null,
      note: rec?.note ?? null,
    });
  }

  // ----- edit dialog -----
  readonly editing = signal<EditForm | null>(null);

  openEdit(row: AttendanceRegisterRow): void {
    if (this.lockReason(row)) return;
    const rec = row.record;
    this.editing.set({
      row,
      status: rec ? (rec.status === 'Late' ? 'Present' : rec.status) : 'Present',
      checkIn: dhakaTimeInput(rec?.checkInAt),
      checkOut: dhakaTimeInput(rec?.checkOutAt),
      note: rec?.note ?? '',
    });
  }

  editError(f: EditForm): string | null {
    const worked = STATUS_META[f.status].worked;
    if (!worked && (f.checkIn || f.checkOut)) return 'Times are only for a worked day';
    if (f.checkOut && !f.checkIn) return 'Enter the check-in time first';
    // Before 04:00 counts as after midnight, so compare on a shifted clock.
    const shifted = (t: string) => ((Number(t.slice(0, 2)) + 20) % 24) * 60 + Number(t.slice(3, 5));
    if (f.checkIn && f.checkOut && shifted(f.checkOut) < shifted(f.checkIn)) return 'Check-out must be after check-in';
    return null;
  }

  saveEdit(): void {
    const f = this.editing();
    if (!f || this.editError(f)) return;
    const worked = STATUS_META[f.status].worked;
    this.save(
      f.row,
      {
        status: f.status,
        checkInTime: worked && f.checkIn ? `${f.checkIn}:00` : null,
        checkOutTime: worked && f.checkOut ? `${f.checkOut}:00` : null,
        note: f.note.trim() || null,
      },
      () => this.editing.set(null),
    );
  }

  private save(row: AttendanceRegisterRow, body: Parameters<StaffApiService['mark']>[2], done?: () => void): void {
    const date = this.date();
    this.savingId.set(row.employeeId);
    this.api
      .mark(row.employeeId, date, body)
      .pipe(finalize(() => this.savingId.set(null)))
      .subscribe({
        next: (record) => {
          this.register.update((r) =>
            r && r.businessDate === date ? { ...r, rows: r.rows.map((x) => (x.employeeId === row.employeeId ? { ...x, record } : x)) } : r,
          );
          if (record.status === 'Late' && body.status !== 'Late')
            this.toast.add({ severity: 'warn', summary: `${row.fullName} was late`, detail: `${minutesLabel(record.lateMinutes)} after shift start and grace`, life: 3500 });
          done?.();
        },
        error: (err) => {
          this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 });
          this.poller.refresh();
        },
      });
  }

  /** Every unmarked active employee I may mark becomes Present (for days when everyone came). */
  readonly bulkBusy = signal(false);
  readonly unmarkedMarkable = computed(() => this.rows().filter((r) => !r.record && r.isActive && !this.lockReason(r)));

  markRestPresent(): void {
    const list = this.unmarkedMarkable();
    if (!list.length || this.bulkBusy()) return;
    this.bulkBusy.set(true);
    const date = this.date();
    let left = list.length;
    let failed = 0;
    for (const row of list) {
      this.api
        .mark(row.employeeId, date, { status: 'Present', checkInTime: null, checkOutTime: null, note: null })
        .pipe(
          finalize(() => {
            if (--left > 0) return;
            this.bulkBusy.set(false);
            this.poller.refresh();
            if (failed) this.toast.add({ severity: 'error', summary: 'Some were not saved', detail: `${failed} of ${list.length} failed. Try them one by one.`, life: 6000 });
            else this.toast.add({ severity: 'success', summary: 'Marked present', detail: `${list.length} employees`, life: 3000 });
          }),
        )
        .subscribe({ error: () => failed++ });
    }
  }
}
