import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { EMPTY, filter, forkJoin, map, of, tap } from 'rxjs';
import { Alert } from '../../core/api/api.models';
import { OpsApiService } from '../../core/api/ops-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { BRAND } from '../../core/brand';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { SoundService } from '../../core/live/sound.service';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { toApiError } from '../../core/http/api-error';
import { ToastService } from '../../shared/ui';
import { NAV_GROUPS, routeMatches } from './nav-items';
import { AppButton } from '../../shared/ui';
import { MatBadge } from '@angular/material/badge';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';

const SIDEBAR_KEY = 'srm.sidebar';
const GROUPS_KEY = 'srm.sidebar.closed';

function readClosedGroups(): Set<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

import { OfflineIndicator } from '../../core/offline/offline-indicator';
@Component({
  selector: 'app-shell',
  imports: [OfflineIndicator, DhakaPipe, RouterOutlet, RouterLink, RouterLinkActive, AppButton, MatTooltip, MatBadge, MatMenu, MatMenuItem, MatMenuTrigger],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly brand = BRAND;
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly ops = inject(OpsApiService);
  readonly clock = inject(ClockService);
  readonly sound = inject(SoundService);

  private readonly toast = inject(ToastService);
  readonly user = this.auth.user;

  // ----- Multi-outlet -----
  readonly canAdminOutlets = this.auth.hasPermission(Permission.OutletAdmin);
  readonly outlets = computed(() => this.user()?.outlets ?? []);
  readonly outletName = computed(() => {
    const u = this.user();
    return u?.outletName || this.outlets().find((o) => o.outletId === u?.outletId)?.name || `Outlet ${u?.outletId ?? ''}`;
  });
  readonly canSwitchOutlet = computed(() => this.outlets().length > 1 || this.canAdminOutlets);
  readonly switching = signal(false);

  switchOutlet(outletId: number): void {
    if (outletId === this.user()?.outletId || this.switching()) return;
    this.switching.set(true);
    this.auth.switchOutlet(outletId).subscribe({
      // A full reload drops every screen, store and poller that still holds the old outlet's data.
      next: () => window.location.reload(),
      error: (e) => {
        this.switching.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not switch outlet', detail: toApiError(e).message, life: 6000 });
      },
    });
  }
  /** Wide sidebar with labels, or a slim icon rail. */
  // Starts collapsed when the first page is the POS, so a refresh there does not show it wide and then slide it shut.
  readonly expanded = signal(!routeMatches(this.router.url, '/orders') && localStorage.getItem(SIDEBAR_KEY) !== 'rail');
  /** Phone/tablet: sidebar slides over the page. */
  readonly mobileOpen = signal(false);

  readonly initials = computed(() =>
    (this.user()?.fullName ?? '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );

  /** Only the menu entries this user may use; groups with nothing left are dropped. */
  readonly groups = computed(() => {
    this.user();
    return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => this.auth.hasAnyPermission(i.permissions)) })).filter(
      (g) => g.items.length > 0,
    );
  });

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      tap(() => this.mobileOpen.set(false)),
    ),
    { initialValue: this.router.url },
  );

  /** The POS needs the width: the sidebar starts as an icon rail there, without changing the saved preference. */
  private readonly onPos = computed(() => routeMatches(this.url(), '/orders'));

  readonly pageTitle = computed(() => NAV_GROUPS.flatMap((g) => g.items).find((i) => routeMatches(this.url(), i.route))?.label ?? '');

  // ----- Collapsible groups -----
  /** Groups the user closed, remembered across visits. */
  private readonly closedGroups = signal<ReadonlySet<string>>(readClosedGroups());

  /** The group holding the current page: always open, and marked so the user sees where they are. */
  readonly activeGroupId = computed(() => NAV_GROUPS.find((g) => g.items.some((i) => routeMatches(this.url(), i.route)))?.id ?? null);

  constructor() {
    // Arriving on a page (link, history, typed URL) opens its group so the highlighted entry is visible.
    effect(() => {
      const id = this.activeGroupId();
      if (id && untracked(this.closedGroups).has(id)) this.setGroupOpen(id, true);
    });
    // Entering the POS collapses the sidebar; leaving it brings back the user's saved choice.
    effect(() => {
      const onPos = this.onPos();
      untracked(() => this.expanded.set(onPos ? false : localStorage.getItem(SIDEBAR_KEY) !== 'rail'));
    });
  }

  isGroupOpen(id: string): boolean {
    return !this.closedGroups().has(id);
  }

  toggleGroup(id: string): void {
    this.setGroupOpen(id, !this.isGroupOpen(id));
  }

  private setGroupOpen(id: string, open: boolean): void {
    const next = new Set(this.closedGroups());
    if (open) next.delete(id);
    else next.add(id);
    this.closedGroups.set(next);
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...next]));
  }

  // ----- Alerts bell -----
  readonly canSeeAlerts = this.auth.hasPermission(Permission.AlertsView);
  readonly canManageAlerts = this.auth.hasPermission(Permission.AlertsManage);
  readonly unread = signal(0);
  readonly alerts = signal<Alert[]>([]);

  private readonly alertPoller = createPoller(() => {
    if (!this.canSeeAlerts) return EMPTY;
    return forkJoin({ count: this.ops.unreadAlertCount(), list: this.ops.listAlerts(false, 8) }).pipe(
      tap(({ count, list }) => {
        if (count > this.unread() && this.alertPoller?.lastUpdated() !== null) this.sound.chime('warn');
        this.unread.set(count);
        this.alerts.set(list.items);
      }),
    );
  }, 30_000);

  toggleSidebar(): void {
    if (window.matchMedia('(max-width: 900px)').matches) {
      this.mobileOpen.update((v) => !v);
      return;
    }
    this.expanded.update((v) => !v);
    // Opening it on the POS is for this visit only; the saved choice is for every other page.
    if (!this.onPos()) localStorage.setItem(SIDEBAR_KEY, this.expanded() ? 'wide' : 'rail');
  }

  markAllRead(): void {
    const ids = this.alerts().filter((a) => !a.isRead).map((a) => a.alertId);
    (ids.length ? this.ops.markAlertsRead(ids) : of(undefined)).subscribe(() => this.alertPoller.refresh());
  }

  alertIcon(a: Alert): string {
    switch (a.alertType) {
      case 'LowStock': return 'mi mi-inventory_2';
      case 'ExpiryNear': return 'mi mi-event_upcoming';
      case 'ComplianceExpiry': return 'mi mi-task';
      case 'KitchenDelay': return 'mi mi-timer';
      case 'OrderCancelled': return 'mi mi-cancel';
      case 'PaymentFailed': return 'mi mi-credit_card';
      default: return 'mi mi-notifications';
    }
  }

  logout(): void {
    this.auth.logout();
  }
}
