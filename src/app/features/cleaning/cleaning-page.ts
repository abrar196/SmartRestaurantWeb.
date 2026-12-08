import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { Observable, finalize, tap } from 'rxjs';
import {
  CleaningArea, CleaningBoard, CleaningBoardTask, CleaningFrequency, CleaningLog, CleaningReport, CleaningStaffOption, CleaningTask,
} from '../../core/api/api.models';
import { CleaningApiService } from '../../core/api/cleaning-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { addDays } from '../../core/time/business-time';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { AppButton, AppDialog, AppInput, AppNumber, AppSelect, AppSkeleton, ToastService } from '../../shared/ui';
import { FREQUENCIES, STATE_META, canVoid, frequencyLabel, periodLabel, presetRange, recordedByMe, scoreColor, shortDate } from './cleaning-rules';

type Tab = 'board' | 'report' | 'setup';

interface RecordForm {
  task: CleaningBoardTask;
  doneBy: number | null;
  note: string;
}

interface AreaForm {
  id: number | null;
  name: string;
  description: string;
  sortOrder: number | null;
  isActive: boolean;
}

interface TaskForm {
  id: number | null;
  areaId: number;
  areaName: string;
  name: string;
  instructions: string;
  frequency: CleaningFrequency;
  timesPerDay: number | null;
  sortOrder: number | null;
  isActive: boolean;
}

/**
 * Cleanliness. Board: today's checklist; staff tap "Done" (cleaning.log). Managers (cleaning.manage) look at earlier days,
 * record cleaning for someone else, inspect (pass / fail) and use the Report and Set-up tabs. The API checks every rule again.
 */
@Component({
  selector: 'app-cleaning-page',
  imports: [FormsModule, MatSlideToggle, AppButton, AppDialog, AppInput, AppNumber, AppSelect, AppSkeleton, LiveIndicator, DhakaPipe],
  templateUrl: './cleaning-page.html',
  styleUrls: ['../admin/admin-shared.scss', './cleaning-page.scss'],
})
export class CleaningPage {
  private readonly api = inject(CleaningApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly isManager = this.auth.hasPermission(Permission.CleaningManage);
  readonly canLog = this.auth.hasPermission(Permission.CleaningLog) || this.isManager;
  private readonly me = computed(() => this.auth.user()?.employeeId ?? null);

  readonly stateMeta = STATE_META;
  readonly frequencies = FREQUENCIES;
  readonly frequencyLabel = frequencyLabel;
  readonly periodLabel = periodLabel;
  readonly scoreColor = scoreColor;
  readonly shortDate = shortDate;

  readonly tab = signal<Tab>('board');
  readonly today = computed(() => this.clock.businessDate());

  // ================= board =================
  readonly date = signal<string | null>(null); // null = today
  readonly board = signal<CleaningBoard | null>(null);
  readonly busyTask = signal<number | null>(null);
  readonly open = signal<Set<number>>(new Set());

  readonly poller = createPoller(() => this.load(), 60_000);

  private load(): Observable<unknown> {
    if (this.tab() === 'report') return this.loadReport();
    if (this.tab() === 'setup') return this.loadAreas();
    const date = this.date();
    return this.api.board(date ?? undefined).pipe(tap((b) => this.date() === date && this.board.set(b)));
  }

  readonly viewDate = computed(() => this.date() ?? this.today());

  setDate(d: string | null): void {
    const value = !d || d >= this.today() ? null : d;
    if (value === this.date()) return;
    this.date.set(value);
    this.board.set(null);
    this.poller.refresh();
  }

  stepDay(by: number): void {
    this.setDate(addDays(this.viewDate(), by));
  }

  toggle(taskId: number): void {
    const s = new Set(this.open());
    if (s.has(taskId)) s.delete(taskId);
    else s.add(taskId);
    this.open.set(s);
  }

  /** Staff tick off on today's board; managers can also fill an earlier day (with a note, via the dialog). */
  canTick(t: CleaningBoardTask): boolean {
    const b = this.board();
    return !!b && this.canLog && t.state !== 'Done' && b.isToday;
  }

  done(t: CleaningBoardTask): void {
    if (!this.canTick(t) || this.busyTask()) return;
    this.busyTask.set(t.cleaningTaskId);
    this.api
      .log({ cleaningTaskId: t.cleaningTaskId })
      .pipe(finalize(() => this.busyTask.set(null)))
      .subscribe({
        next: () => {
          this.toast.add({ severity: 'success', summary: `${t.name} · done`, life: 2500 });
          this.poller.refresh();
        },
        error: (err) => this.fail('Not recorded', err),
      });
  }

  pips(t: CleaningBoardTask): boolean[] {
    return Array.from({ length: t.required }, (_, i) => i < t.done);
  }

  // ----- record for someone else / an earlier day (managers) -----
  readonly staff = signal<CleaningStaffOption[]>([]);
  readonly recording = signal<RecordForm | null>(null);
  readonly busy = signal(false);

  openRecord(t: CleaningBoardTask): void {
    if (!this.staff().length) this.api.staff().subscribe((s) => this.staff.set(s));
    this.recording.set({ task: t, doneBy: this.me(), note: '' });
  }

  recordError(f: RecordForm): string | null {
    if (!f.doneBy) return 'Choose who cleaned';
    if (!this.board()?.isToday && f.note.trim().length < 2) return 'Say why this is recorded late';
    return null;
  }

  saveRecord(): void {
    const f = this.recording();
    const b = this.board();
    if (!f || !b || this.recordError(f) || this.busy()) return;
    this.busy.set(true);
    this.api
      .log({
        cleaningTaskId: f.task.cleaningTaskId,
        businessDate: b.isToday ? null : b.businessDate,
        doneByEmployeeId: f.doneBy,
        note: f.note.trim() || null,
      })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.recording.set(null);
          this.toast.add({ severity: 'success', summary: `${f.task.name} · recorded`, life: 2500 });
          this.poller.refresh();
        },
        error: (err) => this.fail('Not recorded', err),
      });
  }

  // ----- inspection -----
  readonly failing = signal<CleaningLog | null>(null);
  failNote = '';

  canInspect(l: CleaningLog): boolean {
    return this.isManager && !l.isVoided && (l.doneById !== this.me() || this.auth.user()?.roleName === 'SuperAdmin');
  }

  pass(l: CleaningLog): void {
    this.inspect(l, true, null);
  }

  askFail(l: CleaningLog): void {
    this.failNote = '';
    this.failing.set(l);
  }

  confirmFail(): void {
    const l = this.failing();
    if (l && this.failNote.trim().length >= 2) this.inspect(l, false, this.failNote.trim(), () => this.failing.set(null));
  }

  private inspect(l: CleaningLog, passed: boolean, note: string | null, done?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.api
      .inspect(l.cleaningLogId, passed, note)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          done?.();
          this.toast.add({ severity: passed ? 'success' : 'warn', summary: passed ? 'Passed' : 'Failed · the task is due again', life: 3000 });
          this.poller.refresh();
        },
        error: (err) => this.fail('Not saved', err),
      });
  }

  // ----- void -----
  readonly voiding = signal<CleaningLog | null>(null);
  voidReason = '';

  canVoid(l: CleaningLog): boolean {
    return canVoid(l, this.me(), recordedByMe(l, this.me()), this.today(), this.isManager);
  }

  askVoid(l: CleaningLog): void {
    this.voidReason = '';
    this.voiding.set(l);
  }

  confirmVoid(): void {
    const l = this.voiding();
    if (!l || this.voidReason.trim().length < 3 || this.busy()) return;
    this.busy.set(true);
    this.api
      .void(l.cleaningLogId, this.voidReason.trim())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.voiding.set(null);
          this.toast.add({ severity: 'success', summary: 'Entry taken back', life: 2500 });
          this.poller.refresh();
        },
        error: (err) => this.fail('Not voided', err),
      });
  }

  // ================= report =================
  readonly range = signal(presetRange('7d', this.clock.businessDate()));
  readonly report = signal<CleaningReport | null>(null);

  private loadReport(): Observable<unknown> {
    const r = this.range();
    return this.api.report(r.from, r.to).pipe(tap((rep) => this.range() === r && this.report.set(rep)));
  }

  preset(p: '7d' | '30d' | 'month'): void {
    this.setRange(presetRange(p, this.today()));
  }

  setRange(r: { from: string; to: string }): void {
    if (!r.from || !r.to || r.from > r.to) return;
    this.range.set({ from: r.from, to: r.to > this.today() ? this.today() : r.to });
    this.report.set(null);
    this.poller.refresh();
  }

  readonly maxDayBar = 100;

  // ================= set-up =================
  readonly areas = signal<CleaningArea[] | null>(null);
  readonly areaForm = signal<AreaForm | null>(null);
  readonly taskForm = signal<TaskForm | null>(null);

  private loadAreas(): Observable<unknown> {
    return this.api.areas().pipe(tap((a) => this.areas.set(a)));
  }

  setTab(t: Tab): void {
    if (this.tab() === t) return;
    this.tab.set(t);
    this.poller.refresh();
  }

  newArea(): void {
    this.areaForm.set({ id: null, name: '', description: '', sortOrder: (this.areas()?.length ?? 0) * 10, isActive: true });
  }

  editArea(a: CleaningArea): void {
    this.areaForm.set({ id: a.cleaningAreaId, name: a.name, description: a.description ?? '', sortOrder: a.sortOrder, isActive: a.isActive });
  }

  saveArea(): void {
    const f = this.areaForm();
    if (!f || f.name.trim().length < 2 || this.busy()) return;
    const body = { name: f.name.trim(), description: f.description.trim() || null, sortOrder: f.sortOrder ?? 0, isActive: f.isActive };
    this.busy.set(true);
    (f.id ? this.api.updateArea(f.id, body) : this.api.createArea(body))
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (a) => {
          this.areaForm.set(null);
          this.toast.add({ severity: 'success', summary: `${a.name} saved`, life: 2500 });
          this.loadAreas().subscribe();
        },
        error: (err) => this.fail('Not saved', err),
      });
  }

  newTask(a: CleaningArea): void {
    this.taskForm.set({
      id: null, areaId: a.cleaningAreaId, areaName: a.name, name: '', instructions: '', frequency: 'Daily', timesPerDay: 1,
      sortOrder: a.tasks.length * 10, isActive: true,
    });
  }

  editTask(a: CleaningArea, t: CleaningTask): void {
    this.taskForm.set({
      id: t.cleaningTaskId, areaId: a.cleaningAreaId, areaName: a.name, name: t.name, instructions: t.instructions ?? '',
      frequency: t.frequency, timesPerDay: t.timesPerDay, sortOrder: t.sortOrder, isActive: t.isActive,
    });
  }

  taskError(f: TaskForm): string | null {
    if (f.name.trim().length < 2) return 'Give the task a name';
    if (f.frequency === 'Daily' && (!f.timesPerDay || f.timesPerDay < 1 || f.timesPerDay > 12)) return 'Times a day: 1 to 12';
    return null;
  }

  saveTask(): void {
    const f = this.taskForm();
    if (!f || this.taskError(f) || this.busy()) return;
    const body = {
      name: f.name.trim(),
      instructions: f.instructions.trim() || null,
      frequency: f.frequency,
      timesPerDay: f.frequency === 'Daily' ? f.timesPerDay ?? 1 : 1,
      sortOrder: f.sortOrder ?? 0,
      isActive: f.isActive,
    };
    this.busy.set(true);
    (f.id ? this.api.updateTask(f.id, body) : this.api.createTask(f.areaId, body))
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (t) => {
          this.taskForm.set(null);
          this.toast.add({ severity: 'success', summary: `${t.name} saved`, life: 2500 });
          this.loadAreas().subscribe();
        },
        error: (err) => this.fail('Not saved', err),
      });
  }

  // ================= shared =================
  private fail(summary: string, err: unknown): void {
    this.toast.add({ severity: 'error', summary, detail: toApiError(err).message, life: 6000 });
    this.poller.refresh();
  }
}
