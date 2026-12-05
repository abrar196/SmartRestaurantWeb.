import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, catchError, finalize, of, tap } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { AuditEntry, AuditQuery, Employee } from '../../core/api/api.models';
import { fetchAllPages } from '../../core/api/paging';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { addDays } from '../../core/time/business-time';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { downloadCsv, toCsv } from '../reports/report-utils';
import { AuditChange, actionTone, auditChanges } from './admin-rules';

type Range = 'today' | '7d' | '30d' | 'custom';
const PAGE = 50;

/** Who did what, newest first. Live: new entries appear at the top every 15 seconds. */
@Component({
  selector: 'app-audit-page',
  imports: [FormsModule, ButtonModule, SelectModule, TooltipModule, LiveIndicator, DhakaPipe],
  templateUrl: './audit-page.html',
  styleUrls: ['./admin-shared.scss', './audit-page.scss'],
})
export class AuditPage {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(MessageService);
  private readonly auth = inject(AuthService);
  readonly clock = inject(ClockService);

  readonly range = signal<Range>('7d');
  readonly from = signal(addDays(this.clock.businessDate(), -6));
  readonly to = signal(this.clock.businessDate());
  readonly action = signal('');
  readonly entity = signal<string | null>(null);
  readonly employeeId = signal<number | null>(null);

  readonly entries = signal<AuditEntry[]>([]);
  readonly total = signal(0);
  readonly pagesLoaded = signal(1);
  readonly loadingMore = signal(false);
  readonly expanded = signal<Set<number>>(new Set());
  /** Entries that arrived since the page opened (highlighted). */
  readonly fresh = signal<Set<number>>(new Set());
  readonly employees = signal<Employee[]>([]);
  private seenMax = 0;
  private debounce: ReturnType<typeof setTimeout> | null = null;
  private readonly appliedAction = signal('');

  readonly entityOptions = computed(() => [...new Set(this.entries().map((e) => e.entityName))].sort());
  readonly employeeOptions = computed(() => this.employees().map((e) => ({ id: e.employeeId, name: `${e.fullName} (${e.employeeCode})` })));
  readonly canPickEmployee = this.auth.hasPermission(Permission.EmployeeManage);

  readonly query = computed<AuditQuery>(() => ({
    from: this.from(),
    to: this.to(),
    action: this.appliedAction().trim() || undefined,
    entityName: this.entity() ?? undefined,
    employeeId: this.employeeId() ?? undefined,
  }));

  /** Entries grouped under a heading per business day. */
  readonly days = computed(() => {
    const out: { day: string; items: AuditEntry[] }[] = [];
    for (const e of this.entries()) {
      const day = new Date(`${e.createdAt}Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' });
      const last = out[out.length - 1];
      if (last?.day === day) last.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  });

  readonly poller = createPoller(() => this.fetchHead(), 15_000);

  constructor() {
    if (this.canPickEmployee) {
      fetchAllPages((p) => this.api.employees({ page: +p.get('page')!, pageSize: +p.get('pageSize')! }))
        .pipe(catchError(() => of([] as Employee[])))
        .subscribe((list) => this.employees.set(list.sort((a, b) => a.fullName.localeCompare(b.fullName))));
    }
    // A filter change starts the list again.
    effect(() => {
      this.query();
      untracked(() => {
        this.entries.set([]);
        this.pagesLoaded.set(1);
        this.seenMax = 0;
        this.poller.refresh();
      });
    });
  }

  /** Page 1 with the current filters; merged so older pages already loaded stay. */
  private fetchHead(): Observable<unknown> {
    const q = this.query();
    return this.api.audit({ ...q, page: 1, pageSize: PAGE }).pipe(
      tap((r) => {
        if (q !== this.query()) return;
        const known = new Set(this.entries().map((e) => e.auditLogId));
        const firstLoad = this.seenMax === 0 && this.entries().length === 0;
        const incoming = r.items.filter((e) => !known.has(e.auditLogId));
        if (!firstLoad && incoming.length) {
          this.fresh.update((s) => new Set([...s, ...incoming.filter((e) => e.auditLogId > this.seenMax).map((e) => e.auditLogId)]));
        }
        this.entries.update((list) => [...incoming, ...list].sort((a, b) => b.auditLogId - a.auditLogId));
        this.total.set(r.totalCount);
        this.seenMax = Math.max(this.seenMax, ...r.items.map((e) => e.auditLogId), 0);
      }),
      catchError((e) => {
        this.toast.add({ severity: 'error', summary: 'Audit log failed', detail: toApiError(e).message, life: 6000 });
        throw e;
      }),
    );
  }

  loadMore(): void {
    const next = this.pagesLoaded() + 1;
    const q = this.query();
    this.loadingMore.set(true);
    this.api
      .audit({ ...q, page: next, pageSize: PAGE })
      .pipe(finalize(() => this.loadingMore.set(false)))
      .subscribe({
        next: (r) => {
          if (q !== this.query()) return;
          const known = new Set(this.entries().map((e) => e.auditLogId));
          this.entries.update((list) => [...list, ...r.items.filter((e) => !known.has(e.auditLogId))]);
          this.pagesLoaded.set(next);
          this.total.set(r.totalCount);
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load more', detail: toApiError(e).message }),
      });
  }

  // ----- Filters -----
  setRange(r: Exclude<Range, 'custom'>): void {
    const today = this.clock.businessDate();
    this.range.set(r);
    this.to.set(today);
    this.from.set(r === 'today' ? today : addDays(today, r === '7d' ? -6 : -29));
  }

  setCustom(which: 'from' | 'to', v: string): void {
    if (!v) return;
    this.range.set('custom');
    (which === 'from' ? this.from : this.to).set(v);
    if (this.from() > this.to()) (which === 'from' ? this.to : this.from).set(v);
  }

  onAction(v: string): void {
    this.action.set(v);
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.appliedAction.set(v), 400);
  }

  quick(v: string): void {
    this.action.set(v);
    this.appliedAction.set(v);
  }

  clear(): void {
    this.action.set('');
    this.appliedAction.set('');
    this.entity.set(null);
    this.employeeId.set(null);
  }

  // ----- Rows -----
  toggle(id: number): void {
    this.expanded.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    this.fresh.update((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  }

  changes(e: AuditEntry): AuditChange[] {
    return auditChanges(e.oldValue, e.newValue);
  }

  tone(e: AuditEntry): string {
    return actionTone(e.action);
  }

  icon(e: AuditEntry): string {
    switch (actionTone(e.action)) {
      case 'danger': return 'pi pi-exclamation-triangle';
      case 'money': return 'pi pi-wallet';
      case 'security': return 'pi pi-shield';
      default: return 'pi pi-pencil';
    }
  }

  /** "bill.void" → "Bill · void". */
  actionLabel(a: string): string {
    const [area, ...rest] = a.split('.');
    const verb = rest.join(' ').replace(/_/g, ' ');
    return verb ? `${area.charAt(0).toUpperCase()}${area.slice(1)} · ${verb}` : a;
  }

  exportCsv(): void {
    downloadCsv(
      `audit_${this.from()}_${this.to()}.csv`,
      toCsv(['Id', 'When (UTC)', 'Employee', 'Action', 'Entity', 'Entity id', 'Before', 'After'],
        this.entries().map((e) => [e.auditLogId, e.createdAt, e.employeeName, e.action, e.entityName, e.entityId, e.oldValue, e.newValue])),
    );
  }

  readonly hasMore = computed(() => this.entries().length < this.total());
}
