import { Component, computed, inject, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { TooltipModule } from 'primeng/tooltip';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { PermissionInfo, Role } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { PermissionGroup, RESERVED_PERMISSIONS, SENSITIVE_PERMISSIONS, groupPermissions, isSuperAdmin, permissionLabel } from './admin-rules';

/** Role permissions: pick a role, tick what it may do, save. SuperAdmin is fixed. */
@Component({
  selector: 'app-roles-page',
  imports: [FormsModule, ButtonModule, CheckboxModule, TooltipModule],
  templateUrl: './roles-page.html',
  styleUrls: ['./admin-shared.scss', './roles-page.scss'],
})
export class RolesPage {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(MessageService);
  private readonly auth = inject(AuthService);

  readonly roles = signal<Role[]>([]);
  readonly allPermissions = signal<PermissionInfo[]>([]);
  readonly selectedId = signal<number | null>(null);
  /** Working copy of the selected role's permission ids. */
  readonly draft = signal<Set<number>>(new Set());
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly filter = signal('');

  readonly groups = computed<PermissionGroup[]>(() => {
    const q = this.filter().trim().toLowerCase();
    const list = q ? this.allPermissions().filter((p) => p.code.includes(q) || (p.description ?? '').toLowerCase().includes(q)) : this.allPermissions();
    return groupPermissions(list);
  });
  readonly selected = computed(() => this.roles().find((r) => r.roleId === this.selectedId()) ?? null);
  readonly readOnly = computed(() => isSuperAdmin(this.selected()?.name));
  readonly original = computed(() => new Set(this.selected()?.permissions.map((p) => p.permissionId) ?? []));
  readonly changes = computed(() => {
    const a = this.original();
    const b = this.draft();
    const byId = new Map(this.allPermissions().map((p) => [p.permissionId, p.code]));
    return {
      added: [...b].filter((id) => !a.has(id)).map((id) => byId.get(id) ?? String(id)),
      removed: [...a].filter((id) => !b.has(id)).map((id) => byId.get(id) ?? String(id)),
    };
  });
  readonly changeSummary = computed(() => {
    const all = [...this.changes().added.map((c) => '+' + c), ...this.changes().removed.map((c) => '−' + c)];
    return all.slice(0, 4).join(', ') + (all.length > 4 ? '…' : '');
  });
  readonly dirty = computed(() => this.changes().added.length + this.changes().removed.length > 0);
  readonly isMyRole = computed(() => this.selected()?.name === this.auth.user()?.roleName);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({ roles: this.api.roles(), permissions: this.api.permissions() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ roles, permissions }) => {
          this.roles.set([...roles].sort((a, b) => Number(isSuperAdmin(b.name)) - Number(isSuperAdmin(a.name)) || a.name.localeCompare(b.name)));
          this.allPermissions.set(permissions);
          const keep = this.roles().find((r) => r.roleId === this.selectedId()) ?? this.roles().find((r) => !isSuperAdmin(r.name)) ?? this.roles()[0];
          if (keep) this.select(keep, true);
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load roles', detail: toApiError(e).message }),
      });
  }

  select(r: Role, force = false): void {
    if (!force && this.dirty() && !confirm('Discard unsaved changes to this role?')) return;
    this.selectedId.set(r.roleId);
    this.draft.set(new Set(r.permissions.map((p) => p.permissionId)));
  }

  has(id: number): boolean {
    return this.draft().has(id);
  }

  reserved(p: PermissionInfo): boolean {
    return RESERVED_PERMISSIONS.includes(p.code);
  }

  sensitive(p: PermissionInfo): boolean {
    return SENSITIVE_PERMISSIONS.has(p.code);
  }

  toggle(p: PermissionInfo, on: boolean): void {
    if (this.readOnly() || this.reserved(p)) return;
    this.draft.update((s) => {
      const n = new Set(s);
      if (on) n.add(p.permissionId);
      else n.delete(p.permissionId);
      return n;
    });
  }

  groupState(g: PermissionGroup): 'all' | 'some' | 'none' {
    const editable = g.items.filter((p) => !this.reserved(p));
    const n = editable.filter((p) => this.has(p.permissionId)).length;
    return n === 0 ? 'none' : n === editable.length ? 'all' : 'some';
  }

  toggleGroup(g: PermissionGroup): void {
    const on = this.groupState(g) !== 'all';
    for (const p of g.items) this.toggle(p, on);
  }

  count(r: Role): number {
    return r.roleId === this.selectedId() ? this.draft().size : r.permissions.length;
  }

  discard(): void {
    const r = this.selected();
    if (r) this.select(r, true);
  }

  save(): void {
    const r = this.selected();
    if (!r || !this.dirty() || this.readOnly()) return;
    this.saving.set(true);
    this.api
      .setRolePermissions(r.roleId, [...this.draft()])
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => {
          this.roles.update((list) => list.map((x) => (x.roleId === saved.roleId ? saved : x)));
          this.select(saved, true);
          this.toast.add({ severity: 'success', summary: `${saved.name} updated`, detail: 'The API applies it on everyone\'s next request. Their menus update after they sign in again.', life: 6000 });
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 7000 }),
      });
  }

  label = permissionLabel;
}
