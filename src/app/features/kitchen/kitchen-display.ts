import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, debounceTime, tap } from 'rxjs';
import { KitchenStation, KitchenTicket, KitchenTicketItem, KitchenTicketStatus, TicketPriority } from '../../core/api/api.models';
import { OpsApiService } from '../../core/api/ops-api.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { LiveHubService } from '../../core/live/live-hub.service';
import { createPoller } from '../../core/live/poller';
import { SoundService } from '../../core/live/sound.service';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { AppButton, AppDialog, AppInput, ToastService } from '../../shared/ui';
import { MatTooltip } from '@angular/material/tooltip';

interface Column {
  key: KitchenTicketStatus;
  title: string;
  icon: string;
}

const SPICE: Record<string, string> = { NoSpice: 'No spice', Mild: '🌶 Mild', Medium: '🌶🌶 Medium', Hot: '🌶🌶🌶 Hot', ExtraHot: '🔥 Extra hot' };

/** Kitchen display: open tickets by stage, refreshed every 5 seconds. */
@Component({
  selector: 'app-kitchen-display',
  imports: [FormsModule, AppButton, AppDialog, AppInput, MatTooltip, LiveIndicator],
  templateUrl: './kitchen-display.html',
  styleUrl: './kitchen-display.scss',
})
export class KitchenDisplay {
  private readonly ops = inject(OpsApiService);
  private readonly toast = inject(ToastService);
  private readonly sound = inject(SoundService);
  readonly clock = inject(ClockService);

  readonly columns: Column[] = [
    { key: 'Received', title: 'New', icon: 'mi mi-inbox' },
    { key: 'Accepted', title: 'Accepted', icon: 'mi mi-check_box' },
    { key: 'Preparing', title: 'Cooking', icon: 'mi mi-auto_awesome' },
  ];

  readonly stations = signal<KitchenStation[]>([]);
  readonly stationId = signal<number | null>(null);
  readonly tickets = signal<KitchenTicket[]>([]);
  readonly busyId = signal<number | null>(null);
  readonly loaded = signal(false);
  /** Tickets that arrived since the last refresh: highlighted for a few seconds. */
  readonly fresh = signal<Set<number>>(new Set());

  private known: Set<number> | null = null;
  private lateSeen = new Set<number>();

  readonly poller = createPoller(() => this.load(), 5_000);

  /** New and changed tickets arrive as server push hints; the 5-second poll is the fallback when the connection is down. */
  private readonly liveHints = inject(LiveHubService)
    .on('kitchen', 'orders')
    .pipe(debounceTime(200), takeUntilDestroyed())
    .subscribe(() => this.poller.refresh());

  readonly byColumn = computed(() => {
    const groups: Record<string, KitchenTicket[]> = { Received: [], Accepted: [], Preparing: [] };
    const rank = (p: TicketPriority) => (p === 'Vip' ? 0 : p === 'Rush' ? 1 : 2);
    for (const t of this.tickets()) groups[t.status]?.push(t);
    for (const k of Object.keys(groups)) {
      groups[k].sort((a, b) => rank(a.priority) - rank(b.priority) || a.createdAt.localeCompare(b.createdAt));
    }
    return groups;
  });
  readonly lateCount = computed(() => this.tickets().filter((t) => t.isLate).length);

  // Reject dialog
  readonly rejecting = signal<{ ticket: KitchenTicket; item: KitchenTicketItem } | null>(null);
  rejectReason = '';

  constructor() {
    this.ops.listStations().subscribe({
      next: (s) => this.stations.set(s.filter((x) => x.isActive).sort((a, b) => a.displayOrder - b.displayOrder)),
      error: () => {},
    });
  }

  private load(): Observable<unknown> {
    return this.ops.listTickets(this.stationId()).pipe(
      tap((list) => {
        this.detectChanges(list);
        this.tickets.set(list);
        this.loaded.set(true);
      }),
    );
  }

  /** Chime for new tickets and for tickets that just went late. */
  private detectChanges(list: KitchenTicket[]): void {
    const ids = new Set(list.map((t) => t.kitchenTicketId));
    if (this.known) {
      const added = list.filter((t) => !this.known!.has(t.kitchenTicketId)).map((t) => t.kitchenTicketId);
      if (added.length) {
        this.sound.chime('new');
        this.fresh.set(new Set(added));
        setTimeout(() => this.fresh.set(new Set()), 6000);
      }
      const newlyLate = list.filter((t) => t.isLate && !this.lateSeen.has(t.kitchenTicketId));
      if (newlyLate.length) this.sound.chime('warn');
    }
    this.known = ids;
    this.lateSeen = new Set(list.filter((t) => t.isLate).map((t) => t.kitchenTicketId));
  }

  selectStation(id: number | null): void {
    this.stationId.set(id);
    this.known = null; // don't chime for tickets that were just filtered in
    this.poller.refresh();
  }

  // ----- Actions -----
  advance(t: KitchenTicket, to: KitchenTicketStatus): void {
    this.act(t, this.ops.setTicketStatus(t.kitchenTicketId, to), () => {
      if (to === 'Ready') {
        this.sound.chime('ok');
        this.toast.add({ severity: 'success', summary: 'Ready', detail: `${this.where(t)} · ${t.ticketNumber} is ready to serve`, life: 3000 });
      }
    });
  }

  itemReady(t: KitchenTicket, item: KitchenTicketItem): void {
    this.act(t, this.ops.setItemStatus(t.kitchenTicketId, item.kitchenTicketItemId, 'Ready'));
  }

  togglePriority(t: KitchenTicket): void {
    const next: TicketPriority = t.priority === 'Normal' ? 'Rush' : 'Normal';
    this.act(t, this.ops.setTicketPriority(t.kitchenTicketId, next));
  }

  askReject(ticket: KitchenTicket, item: KitchenTicketItem): void {
    this.rejectReason = '';
    this.rejecting.set({ ticket, item });
  }

  confirmReject(): void {
    const r = this.rejecting();
    const reason = this.rejectReason.trim();
    if (!r || !reason) return;
    this.rejecting.set(null);
    this.act(r.ticket, this.ops.setItemStatus(r.ticket.kitchenTicketId, r.item.kitchenTicketItemId, 'Rejected', reason));
  }

  private act(t: KitchenTicket, call: Observable<KitchenTicket>, done?: () => void): void {
    if (this.busyId() !== null) return;
    this.busyId.set(t.kitchenTicketId);
    call.subscribe({
      next: (updated) => {
        // Show the result at once; the next poll confirms it from the server.
        this.tickets.update((list) =>
          updated.status === 'Ready' || updated.status === 'Cancelled'
            ? list.filter((x) => x.kitchenTicketId !== updated.kitchenTicketId)
            : list.map((x) => (x.kitchenTicketId === updated.kitchenTicketId ? updated : x)),
        );
        this.busyId.set(null);
        done?.();
        this.poller.refresh();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.add({ severity: 'error', summary: 'Could not update', detail: toApiError(err).message, life: 5000 });
        this.poller.refresh();
      },
    });
  }

  // ----- View helpers -----
  where(t: KitchenTicket): string {
    if (t.tableNumbers) return `Table ${t.tableNumbers}`;
    return t.orderType === 'Delivery' ? 'Delivery' : t.orderType === 'RoomService' ? 'Room service' : 'Takeaway';
  }

  whereIcon(t: KitchenTicket): string {
    if (t.tableNumbers) return 'mi mi-grid_view';
    return t.orderType === 'Delivery' ? 'mi mi-local_shipping' : 'mi mi-shopping_bag';
  }

  progress(t: KitchenTicket): number {
    return Math.min(100, (this.clock.minutesSince(t.createdAt) / Math.max(1, t.targetPrepMinutes)) * 100);
  }

  spice(level: string | null): string {
    return level ? (SPICE[level] ?? level) : '';
  }

  liveItems(t: KitchenTicket): number {
    return t.items.filter((i) => i.status !== 'Rejected').length;
  }

  readyItems(t: KitchenTicket): number {
    return t.items.filter((i) => i.status === 'Ready').length;
  }

  fullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }
}
