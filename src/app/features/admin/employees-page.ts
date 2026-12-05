import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { Employee, Role } from '../../core/api/api.models';
import { fetchAllPages } from '../../core/api/paging';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { BD_MOBILE } from '../../core/time/business-time';
import { isSuperAdmin, usesTwoStep } from './admin-rules';

type Status = 'active' | 'left' | 'all';

interface Form {
  roleId: number | null;
  employeeCode: string;
  fullName: string;
  phone: string;
  email: string;
  canLogin: boolean;
  password: string;
  isActive: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A readable random password (no 0/O/1/l) for a new login. Shown once, never stored by the UI. */
export function generatePassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const extra = '!@#$%';
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  let s = '';
  for (let i = 0; i < length - 2; i++) s += chars[bytes[i] % chars.length];
  return s + extra[bytes[length - 2] % extra.length] + String(bytes[length - 1] % 10);
}

/** Staff list: add people, change role, mark as left, reset two-step verification. */
@Component({
  selector: 'app-employees-page',
  imports: [FormsModule, ButtonModule, DialogModule, IconFieldModule, InputIconModule, InputTextModule, SelectModule, ToggleSwitchModule, TooltipModule],
  templateUrl: './employees-page.html',
  styleUrls: ['./admin-shared.scss', './employees-page.scss'],
})
export class EmployeesPage {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(MessageService);
  private readonly auth = inject(AuthService);

  readonly all = signal<Employee[]>([]);
  readonly roles = signal<Role[]>([]);
  readonly loading = signal(true);
  readonly search = signal('');
  readonly roleFilter = signal<number | null>(null);
  readonly status = signal<Status>('active');

  readonly editing = signal<Employee | 'new' | null>(null);
  readonly saving = signal(false);
  readonly showPassword = signal(false);
  readonly confirmReset = signal(false);
  form: Form = this.blank();

  readonly me = computed(() => this.auth.user());
  readonly iAmSuper = computed(() => isSuperAdmin(this.me()?.roleName));

  /** Role choices: the full list when allowed to read roles, otherwise roles seen on staff. */
  readonly roleOptions = computed(() => {
    const fromApi = this.roles().map((r) => ({ id: r.roleId, name: r.name }));
    const seen = new Map(this.all().map((e) => [e.roleId, e.roleName]));
    const list = fromApi.length ? fromApi : [...seen].map(([id, name]) => ({ id, name }));
    return list.filter((r) => this.iAmSuper() || !isSuperAdmin(r.name)).sort((a, b) => a.name.localeCompare(b.name));
  });
  readonly filterRoles = computed(() => [...new Map(this.all().map((e) => [e.roleId, { id: e.roleId, name: e.roleName }])).values()].sort((a, b) => a.name.localeCompare(b.name)));

  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return this.all()
      .filter((e) => (this.status() === 'all' ? true : this.status() === 'active' ? e.isActive : !e.isActive))
      .filter((e) => this.roleFilter() === null || e.roleId === this.roleFilter())
      .filter((e) => !q || e.fullName.toLowerCase().includes(q) || e.employeeCode.toLowerCase().includes(q) || (digits.length >= 3 && (e.phone ?? '').includes(digits)))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.fullName.localeCompare(b.fullName));
  });

  readonly counts = computed(() => {
    const a = this.all();
    return { active: a.filter((e) => e.isActive).length, left: a.filter((e) => !e.isActive).length, logins: a.filter((e) => e.isActive && e.hasLogin).length };
  });

  readonly byRole = computed(() => {
    const m = new Map<string, number>();
    for (const e of this.all()) if (e.isActive) m.set(e.roleName, (m.get(e.roleName) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({
      employees: fetchAllPages((p) => this.api.employees({ page: +p.get('page')!, pageSize: +p.get('pageSize')! })),
      roles: this.auth.hasPermission(Permission.RoleManage) ? this.api.roles().pipe(catchError(() => of([] as Role[]))) : of([] as Role[]),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ employees, roles }) => {
          this.all.set(employees);
          this.roles.set(roles);
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load staff', detail: toApiError(e).message }),
      });
  }

  // ----- Edit dialog -----
  private blank(): Form {
    return { roleId: null, employeeCode: '', fullName: '', phone: '', email: '', canLogin: true, password: '', isActive: true };
  }

  openNew(): void {
    this.form = { ...this.blank(), employeeCode: this.nextCode() };
    this.showPassword.set(false);
    this.confirmReset.set(false);
    this.editing.set('new');
  }

  open(e: Employee): void {
    this.form = { roleId: e.roleId, employeeCode: e.employeeCode, fullName: e.fullName, phone: e.phone ?? '', email: e.email ?? '', canLogin: e.hasLogin, password: '', isActive: e.isActive };
    this.confirmReset.set(false);
    this.editing.set(e);
  }

  close(): void {
    this.editing.set(null);
    this.form = this.blank();
  }

  /** Suggests the next code after the highest "PREFIX-123" in use. */
  nextCode(): string {
    let prefix = 'EMP-';
    let max = 0;
    for (const e of this.all()) {
      const m = /^(.*?)(\d+)$/.exec(e.employeeCode);
      if (m && +m[2] >= max) {
        max = +m[2];
        prefix = m[1];
      }
    }
    return `${prefix}${String(max + 1).padStart(3, '0')}`;
  }

  current(): Employee | null {
    const e = this.editing();
    return e && e !== 'new' ? e : null;
  }

  isSelf(): boolean {
    return this.current()?.employeeId === this.me()?.employeeId;
  }

  /** Only a SuperAdmin may edit a SuperAdmin account. */
  locked(): boolean {
    const e = this.current();
    return !!e && isSuperAdmin(e.roleName) && !this.iAmSuper();
  }

  canResetTwoStep(): boolean {
    const e = this.current();
    // Only a SuperAdmin may reset it for SuperAdmin and Manager accounts (API rule).
    if (!e || !e.hasLogin || this.isSelf()) return false;
    return this.iAmSuper() || !usesTwoStep(e.roleName);
  }

  errors(): Partial<Record<keyof Form, string>> {
    const f = this.form;
    const e: Partial<Record<keyof Form, string>> = {};
    if (!f.roleId) e.roleId = 'Choose a role.';
    if (!f.fullName.trim()) e.fullName = 'Enter the full name.';
    if (this.editing() === 'new' && !f.employeeCode.trim()) e.employeeCode = 'Enter a staff code.';
    if (f.phone.trim() && !BD_MOBILE.test(f.phone.replace(/[\s-]/g, ''))) e.phone = 'Use a Bangladesh mobile number, e.g. 01712345678.';
    if (f.email.trim() && !EMAIL.test(f.email.trim())) e.email = 'Enter a valid email.';
    if (this.editing() === 'new' && f.canLogin && f.password.length < 8) e.password = 'At least 8 characters.';
    return e;
  }

  valid(): boolean {
    return Object.keys(this.errors()).length === 0;
  }

  generate(): void {
    this.form.password = generatePassword();
    this.showPassword.set(true);
  }

  copyPassword(): void {
    navigator.clipboard?.writeText(this.form.password).then(() => this.toast.add({ severity: 'info', summary: 'Password copied', life: 2000 }));
  }

  save(): void {
    if (!this.valid() || this.saving()) return;
    const f = this.form;
    const phone = f.phone.replace(/[\s-]/g, '') || null;
    const email = f.email.trim() || null;
    const existing = this.current();
    this.saving.set(true);
    const call = existing
      ? this.api.updateEmployee(existing.employeeId, { roleId: f.roleId!, fullName: f.fullName.trim(), phone, email, isActive: f.isActive })
      : this.api.createEmployee({ roleId: f.roleId!, employeeCode: f.employeeCode.trim(), fullName: f.fullName.trim(), phone, email, initialPassword: f.canLogin ? f.password : null });
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (saved) => {
        this.all.update((list) => (existing ? list.map((x) => (x.employeeId === saved.employeeId ? saved : x)) : [...list, saved]));
        const left = existing && existing.isActive && !saved.isActive;
        this.toast.add({
          severity: 'success',
          summary: existing ? (left ? `${saved.fullName} marked as left` : 'Saved') : `${saved.fullName} added`,
          detail: left ? 'Their sign-in is blocked and open sessions ended. Their past orders stay linked to them.' : !existing && saved.hasLogin ? 'Give them the password in person. They can change it after signing in.' : undefined,
          life: 5000,
        });
        this.close();
      },
      error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 6000 }),
    });
  }

  resetTwoStep(): void {
    const e = this.current();
    if (!e) return;
    this.saving.set(true);
    this.api
      .resetMfa(e.employeeId)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.confirmReset.set(false);
          this.toast.add({ severity: 'success', summary: 'Two-step verification reset', detail: `${e.fullName} sets up the authenticator app again at next sign-in.`, life: 6000 });
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not reset', detail: toApiError(err).message, life: 6000 }),
      });
  }

  // ----- View helpers -----
  initials(e: Employee): string {
    return e.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  hue(e: Employee): number {
    let h = 0;
    for (const c of e.roleName) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  prettyPhone(p: string | null): string {
    if (!p) return '';
    const d = p.replace(/^\+?88/, '');
    return d.length === 11 ? `${d.slice(0, 5)}-${d.slice(5)}` : p;
  }
}
