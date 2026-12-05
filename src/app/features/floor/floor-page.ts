import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DrawerModule } from 'primeng/drawer';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, finalize, forkJoin, map, of, tap } from 'rxjs';
import { Floor, FloorSection, GuestSession, RestaurantTable, TableStatus } from '../../core/api/api.models';
import { EmployeeLite, FloorApiService } from '../../core/api/floor-api.service';
import { PosApiService } from '../../core/api/pos-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';

type Dialog = 'section' | 'table' | 'seat' | 'move' | 'join' | 'waiter' | null;

const STATUS_META: Record<TableStatus, { label: string; icon: string }> = {
  Available: { label: 'Free', icon: 'pi pi-check-circle' },
  Occupied: { label: 'Occupied', icon: 'pi pi-users' },
  Reserved: { label: 'Reserved', icon: 'pi pi-bookmark' },
  Cleaning: { label: 'Cleaning', icon: 'pi pi-sparkles' },
  OutOfService: { label: 'Out of service', icon: 'pi pi-ban' },
};

/** Floor & tables: live table map, table status, moving/joining guests, waiters and layout editing. */
@Component({
  selector: 'app-floor-page',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    DialogModule,
    DrawerModule,
    InputNumberModule,
    InputTextModule,
    SelectModule,
    ToggleSwitchModule,
    TooltipModule,
    LiveIndicator,
    DhakaPipe,
  ],
  templateUrl: './floor-page.html',
  styleUrl: './floor-page.scss',
})
export class FloorPage {
  private readonly pos = inject(PosApiService);
  private readonly floorApi = inject(FloorApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  readonly clock = inject(ClockService);

  readonly can = {
    layout: this.auth.hasPermission(Permission.FloorManage),
    status: this.auth.hasPermission(Permission.TableChangeStatus),
    sessions: this.auth.hasPermission(Permission.SessionManage),
    staff: this.auth.hasPermission(Permission.EmployeeManage),
    pos: this.auth.hasPermission(Permission.OrderCreate),
    listSessions: this.auth.hasAnyPermission([
      Permission.SessionManage, Permission.OrderCreate, Permission.BillCreate, Permission.ReservationManage, Permission.TableChangeStatus,
    ]),
  };
  readonly statusMeta = STATUS_META;
  readonly statuses = Object.keys(STATUS_META) as TableStatus[];
  /** Statuses staff may set by hand; Occupied and Reserved come from sessions and reservations. */
  readonly manualStatuses: TableStatus[] = ['Available', 'Cleaning', 'OutOfService'];

  readonly floor = signal<Floor | null>(null);
  readonly sessions = signal<GuestSession[]>([]);
  readonly busy = signal(false);
  readonly editMode = signal(false);
  readonly filter = signal<TableStatus | null>(null);

  readonly poller = createPoller(() => this.load(), 10_000);

  // ----- Derived -----
  readonly sections = computed(() => (this.floor()?.sections ?? []).filter((s) => this.editMode() || s.isActive));
  readonly allTables = computed(() => (this.floor()?.sections ?? []).filter((s) => s.isActive).flatMap((s) => s.tables));
  readonly counts = computed(() => {
    const c: Record<TableStatus, number> = { Available: 0, Occupied: 0, Reserved: 0, Cleaning: 0, OutOfService: 0 };
    for (const t of this.allTables()) c[t.status]++;
    return c;
  });
  readonly seats = computed(() => {
    const tables = this.allTables();
    return {
      used: tables.reduce((s, t) => s + (t.currentGuestCount ?? 0), 0),
      total: tables.filter((t) => t.status !== 'OutOfService').reduce((s, t) => s + t.capacity, 0),
    };
  });
  readonly sessionById = computed(() => new Map(this.sessions().map((s) => [s.guestSessionId, s])));
  readonly freeTables = computed(() => this.allTables().filter((t) => t.status === 'Available'));

  // ----- Selected table (drawer) -----
  readonly selectedId = signal<number | null>(null);
  readonly selected = computed(() => this.allTablesIncludingInactive().find((t) => t.restaurantTableId === this.selectedId()) ?? null);
  readonly selectedSession = computed(() => {
    const t = this.selected();
    return t?.currentSessionId ? (this.sessionById().get(t.currentSessionId) ?? null) : null;
  });
  private readonly allTablesIncludingInactive = computed(() => (this.floor()?.sections ?? []).flatMap((s) => s.tables));

  // ----- Dialog state -----
  readonly dialog = signal<Dialog>(null);
  sectionForm = { id: 0, name: '', isActive: true };
  tableForm = { id: 0, sectionId: 0, tableNumber: '', capacity: 4 };
  guestCount = 2;
  targetTableId: number | null = null;
  readonly employees = signal<EmployeeLite[]>([]);
  waiterId: number | null = null;

  private load(): Observable<unknown> {
    return forkJoin({
      floor: this.pos.getFloor(),
      sessions: this.can.listSessions ? this.pos.listSessions().pipe(map((r) => r.items)) : of([] as GuestSession[]),
    }).pipe(
      tap(({ floor, sessions }) => {
        this.floor.set(floor);
        this.sessions.set(sessions);
      }),
    );
  }

  // ----- Interaction -----
  open(t: RestaurantTable): void {
    this.selectedId.set(t.restaurantTableId);
  }

  closeDrawer(): void {
    this.selectedId.set(null);
  }

  dimmed(t: RestaurantTable): boolean {
    const f = this.filter();
    return f !== null && t.status !== f;
  }

  setStatus(t: RestaurantTable, status: TableStatus): void {
    this.run(this.floorApi.setTableStatus(t.restaurantTableId, status), `Table ${t.tableNumber} is now ${STATUS_META[status].label.toLowerCase()}.`);
  }

  // Seat guests
  openSeat(): void {
    const t = this.selected();
    if (!t) return;
    this.guestCount = Math.min(2, t.capacity);
    this.dialog.set('seat');
  }

  seat(): void {
    const t = this.selected();
    if (!t) return;
    this.run(this.pos.openSession({ guestCount: this.guestCount, tableIds: [t.restaurantTableId] }), `Guests seated at table ${t.tableNumber}.`, () =>
      this.dialog.set(null),
    );
  }

  // Move / join
  openMove(kind: 'move' | 'join'): void {
    this.targetTableId = null;
    this.dialog.set(kind);
  }

  confirmMove(): void {
    const t = this.selected();
    const s = this.selectedSession();
    const target = this.freeTables().find((x) => x.restaurantTableId === this.targetTableId);
    if (!t || !s || !target) return;
    if (this.dialog() === 'move') {
      this.run(this.floorApi.moveTable(s.guestSessionId, t.restaurantTableId, target.restaurantTableId), `Guests moved to table ${target.tableNumber}.`, () => {
        this.dialog.set(null);
        this.selectedId.set(target.restaurantTableId);
      });
    } else {
      this.run(this.floorApi.addTable(s.guestSessionId, target.restaurantTableId), `Table ${target.tableNumber} joined.`, () => this.dialog.set(null));
    }
  }

  // Waiter
  assignToMe(): void {
    const s = this.selectedSession();
    const me = this.auth.user()?.employeeId;
    if (!s || !me) return;
    this.run(this.floorApi.assignWaiter(s.guestSessionId, me), 'You are now the waiter for this table.');
  }

  openWaiterPicker(): void {
    this.waiterId = null;
    this.dialog.set('waiter');
    this.floorApi.listEmployees().subscribe({ next: (r) => this.employees.set(r.items), error: () => this.employees.set([]) });
  }

  confirmWaiter(): void {
    const s = this.selectedSession();
    const e = this.employees().find((x) => x.employeeId === this.waiterId);
    if (!s || !e) return;
    this.run(this.floorApi.assignWaiter(s.guestSessionId, e.employeeId), `${e.fullName} is now the waiter.`, () => this.dialog.set(null));
  }

  cancelSession(): void {
    const s = this.selectedSession();
    if (!s || !confirm('Cancel this guest session? Only possible when no orders were placed.')) return;
    this.run(this.floorApi.cancelSession(s.guestSessionId), 'Guest session cancelled.');
  }

  // Layout editing
  openSection(s?: FloorSection): void {
    this.sectionForm = s ? { id: s.sectionId, name: s.name, isActive: s.isActive } : { id: 0, name: '', isActive: true };
    this.dialog.set('section');
  }

  saveSection(): void {
    const f = this.sectionForm;
    if (!f.name.trim()) return;
    const call = f.id ? this.floorApi.updateSection(f.id, f.name.trim(), f.isActive) : this.floorApi.createSection(f.name.trim());
    this.run(call, f.id ? 'Section saved.' : `Section "${f.name.trim()}" added.`, () => this.dialog.set(null));
  }

  openTable(sectionId: number, t?: RestaurantTable): void {
    this.tableForm = t
      ? { id: t.restaurantTableId, sectionId: t.sectionId, tableNumber: t.tableNumber, capacity: t.capacity }
      : { id: 0, sectionId, tableNumber: '', capacity: 4 };
    this.dialog.set('table');
  }

  saveTable(): void {
    const f = this.tableForm;
    if (!f.tableNumber.trim() || !f.sectionId) return;
    const call = f.id
      ? this.floorApi.updateTable(f.id, f.sectionId, f.tableNumber.trim(), f.capacity)
      : this.floorApi.createTable(f.sectionId, f.tableNumber.trim(), f.capacity);
    this.run(call, f.id ? 'Table saved.' : `Table ${f.tableNumber.trim()} added.`, () => this.dialog.set(null));
  }

  // ----- Helpers -----
  /** One dot per seat (max 8); filled = a guest sits there. */
  seatDots(t: RestaurantTable): boolean[] {
    const n = Math.min(t.capacity, 8);
    const used = t.currentGuestCount ?? 0;
    return Array.from({ length: n }, (_, i) => i < used);
  }

  sessionTables(s: GuestSession): string {
    return s.tables.filter((t) => t.releasedAt === null).map((t) => t.tableNumber).join(', ');
  }

  currentWaiter(s: GuestSession): string | null {
    return s.waiters.find((w) => w.endTime === null)?.fullName ?? null;
  }

  private run<T>(call: Observable<T>, ok: string, after?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: () => {
          this.toast.add({ severity: 'success', summary: 'Done', detail: ok, life: 3000 });
          after?.();
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Could not complete', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
