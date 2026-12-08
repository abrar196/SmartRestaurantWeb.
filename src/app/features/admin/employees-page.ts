import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, forkJoin, of, switchMap } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { Employee, EmployeeDepartment, OutletListItem, Role } from '../../core/api/api.models';
import { fetchAllPages } from '../../core/api/paging';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { BD_MOBILE } from '../../core/time/business-time';
import { DEPARTMENTS, departmentInfo, fromTimeInput, isSuperAdmin, isSuperAdminOnlyRole, jobLine, toTimeInput, usesTwoStep } from './admin-rules';
import { AppButton, AppDialog, AppInput, AppSelect, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';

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
  /** Multi-outlet: extra outlets this person may work in (home outlet not included). */
  otherOutletIds: number[];
  /** "HH:mm"; empty = the outlet's opening time. */
  shiftStart: string;
  department: EmployeeDepartment | null;
  jobTitle: string;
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

/**
 * Staff list: add people, their department and job, change role, mark as left, set a password, reset two-step verification.
 * The department and job say what someone does; the role only says what they may open in the system.
 */
@Component({
  selector: 'app-employees-page',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppSelect, MatSlideToggle],
  templateUrl: './employees-page.html',
  styleUrls: ['./admin-shared.scss', './employees-page.scss'],
})
export class EmployeesPage {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  readonly all = signal<Employee[]>([]);
  readonly roles = signal<Role[]>([]);
  /** Multi-outlet: every outlet of the hotel, loaded only for outlet.admin holders. */
  readonly outlets = signal<OutletListItem[]>([]);
  readonly canGrantOutlets = this.auth.hasPermission(Permission.OutletAdmin);
  readonly loading = signal(true);
  readonly search = signal('');
  readonly roleFilter = signal<number | null>(null);
  /** A department, 'none' for staff without one yet, or null for everyone. */
  readonly deptFilter = signal<EmployeeDepartment | 'none' | null>(null);
  readonly departments = DEPARTMENTS;
  readonly departmentOptions = DEPARTMENTS.map((d) => ({ id: d.value, name: d.label }));

  /** The "Set password" box in the edit dialog. */
  readonly passwordOpen = signal(false);
  readonly settingPassword = signal(false);
  newPassword = '';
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
    return list.filter((r) => this.iAmSuper() || !isSuperAdminOnlyRole(r.name)).sort((a, b) => a.name.localeCompare(b.name));
  });
  readonly filterRoles = computed(() => [...new Map(this.all().map((e) => [e.roleId, { id: e.roleId, name: e.roleName }])).values()].sort((a, b) => a.name.localeCompare(b.name)));

  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return this.all()
      .filter((e) => (this.status() === 'all' ? true : this.status() === 'active' ? e.isActive : !e.isActive))
      .filter((e) => this.roleFilter() === null || e.roleId === this.roleFilter())
      .filter((e) => this.deptFilter() === null || (this.deptFilter() === 'none' ? !e.department : e.department === this.deptFilter()))
      .filter((e) => !q || e.fullName.toLowerCase().includes(q) || e.employeeCode.toLowerCase().includes(q) || (digits.length >= 3 && (e.phone ?? '').includes(digits)))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.fullName.localeCompare(b.fullName));
  });

  readonly counts = computed(() => {
    const a = this.all();
    return { active: a.filter((e) => e.isActive).length, left: a.filter((e) => !e.isActive).length, logins: a.filter((e) => e.isActive && e.hasLogin).length };
  });

  /** Working staff per department, in the list's order; "No department" last, only if anyone lacks one. */
  readonly byDepartment = computed(() => {
    const working = this.all().filter((e) => e.isActive);
    const rows: { id: EmployeeDepartment | 'none'; label: string; icon: string; count: number }[] = DEPARTMENTS
      .map((d) => ({ id: d.value, label: d.label, icon: d.icon, count: working.filter((e) => e.department === d.value).length }))
      .filter((r) => r.count > 0);
    const none = working.filter((e) => !e.department).length;
    if (none) rows.push({ id: 'none', label: 'No department', icon: 'mi mi-help', count: none });
    return rows;
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({
      employees: fetchAllPages((p) => this.api.employees({ page: +p.get('page')!, pageSize: +p.get('pageSize')! })),
      roles: this.auth.hasPermission(Permission.RoleManage) ? this.api.roles().pipe(catchError(() => of([] as Role[]))) : of([] as Role[]),
      outlets: this.canGrantOutlets ? this.api.outlets().pipe(catchError(() => of([] as OutletListItem[]))) : of([] as OutletListItem[]),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ employees, roles, outlets }) => {
          this.all.set(employees);
          this.roles.set(roles);
          this.outlets.set(outlets);
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load staff', detail: toApiError(e).message }),
      });
  }

  // ----- Edit dialog -----
  private blank(): Form {
    return {
      roleId: null, employeeCode: '', fullName: '', phone: '', email: '', canLogin: true, password: '', isActive: true, otherOutletIds: [], shiftStart: '',
      department: null, jobTitle: '',
    };
  }

  // ----- Multi-outlet access -----
  /** Outlets that can be ticked: every outlet except the person's home outlet. Closed ones only if already ticked. */
  grantableOutlets(): OutletListItem[] {
    const home = this.current()?.homeOutletId ?? this.me()?.outletId;
    return this.outlets().filter((o) => o.outletId !== home && (o.isActive || this.form.otherOutletIds.includes(o.outletId)));
  }

  hasOutlet(outletId: number): boolean {
    return this.form.otherOutletIds.includes(outletId);
  }

  toggleOutlet(outletId: number, on: boolean): void {
    const ids = this.form.otherOutletIds.filter((x) => x !== outletId);
    this.form.otherOutletIds = on ? [...ids, outletId] : ids;
  }

  private outletsChanged(e: Employee): boolean {
    const before = [...(e.otherOutletIds ?? [])].sort((a, b) => a - b).join(',');
    const after = [...this.form.otherOutletIds].sort((a, b) => a - b).join(',');
    return before !== after;
  }

  outletNames(e: Employee): string {
    const names = new Map(this.outlets().map((o) => [o.outletId, o.name]));
    return (e.otherOutletIds ?? []).map((id) => names.get(id) ?? `Outlet ${id}`).join(', ');
  }

  openNew(): void {
    this.form = { ...this.blank(), employeeCode: this.nextCode() };
    this.showPassword.set(false);
    this.confirmReset.set(false);
    this.passwordOpen.set(false);
    this.editing.set('new');
  }

  open(e: Employee): void {
    this.form = {
      roleId: e.roleId, employeeCode: e.employeeCode, fullName: e.fullName, phone: e.phone ?? '', email: e.email ?? '', canLogin: e.hasLogin,
      password: '', isActive: e.isActive, otherOutletIds: [...(e.otherOutletIds ?? [])], shiftStart: toTimeInput(e.shiftStartTime),
      department: e.department ?? null, jobTitle: e.jobTitle ?? '',
    };
    this.confirmReset.set(false);
    this.passwordOpen.set(false);
    this.newPassword = '';
    this.showPassword.set(false);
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

  /** Only a SuperAdmin may edit a SuperAdmin or Admin account. */
  locked(): boolean {
    const e = this.current();
    return !!e && isSuperAdminOnlyRole(e.roleName) && !this.iAmSuper();
  }

  canResetTwoStep(): boolean {
    const e = this.current();
    // Only a SuperAdmin may reset it for SuperAdmin, Admin and Manager accounts (API rule).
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
    if (f.jobTitle.trim().length > 60) e.jobTitle = 'Keep it to 60 characters or fewer.';
    return e;
  }

  valid(): boolean {
    return Object.keys(this.errors()).length === 0;
  }

  generate(): void {
    this.form.password = generatePassword();
    this.showPassword.set(true);
  }

  copyPassword(text = this.form.password): void {
    navigator.clipboard?.writeText(text).then(() => this.toast.add({ severity: 'info', summary: 'Password copied', life: 2000 }));
  }

  /** Job titles suggested for the chosen department (any title can be typed). */
  titleSuggestions(): string[] {
    return departmentInfo(this.form.department)?.titles ?? DEPARTMENTS.flatMap((d) => d.titles);
  }

  // ----- Set password (existing employees) -----
  /** Not for yourself (use My password), not for accounts you cannot edit, not for someone who left. */
  canSetPassword(): boolean {
    const e = this.current();
    return !!e && e.isActive && !this.isSelf() && !this.locked();
  }

  generateNew(): void {
    this.newPassword = generatePassword();
    this.showPassword.set(true);
  }

  savePassword(): void {
    const e = this.current();
    if (!e || this.newPassword.length < 8 || this.settingPassword()) return;
    const hadLogin = e.hasLogin;
    this.settingPassword.set(true);
    this.api
      .setEmployeePassword(e.employeeId, this.newPassword)
      .pipe(finalize(() => this.settingPassword.set(false)))
      .subscribe({
        next: (saved) => {
          this.all.update((list) => list.map((x) => (x.employeeId === saved.employeeId ? { ...x, hasLogin: saved.hasLogin } : x)));
          this.editing.set({ ...e, hasLogin: saved.hasLogin });
          this.form.canLogin = saved.hasLogin;
          this.passwordOpen.set(false);
          this.newPassword = '';
          this.toast.add({
            severity: 'success',
            summary: hadLogin ? 'Password changed' : `${saved.fullName} can now sign in`,
            detail: `They sign in with staff code ${saved.employeeCode}. Give them the password in person.${hadLogin ? ' Anyone signed in with the old one was signed out.' : ''}`,
            life: 8000,
          });
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Password not set', detail: toApiError(err).message, life: 7000 }),
      });
  }

  save(): void {
    if (!this.valid() || this.saving()) return;
    const f = this.form;
    const phone = f.phone.replace(/[\s-]/g, '') || null;
    const email = f.email.trim() || null;
    const shiftStartTime = f.shiftStart ? fromTimeInput(f.shiftStart) : null;
    const department = f.department;
    const jobTitle = f.jobTitle.trim().replace(/\s+/g, ' ') || null;
    const existing = this.current();
    this.saving.set(true);
    const grant = this.canGrantOutlets && f.otherOutletIds.length > 0;
    const call = (existing
      ? this.api.updateEmployee(existing.employeeId, { roleId: f.roleId!, fullName: f.fullName.trim(), phone, email, isActive: f.isActive, shiftStartTime, department, jobTitle })
      : this.api.createEmployee({
          roleId: f.roleId!, employeeCode: f.employeeCode.trim(), fullName: f.fullName.trim(), phone, email,
          initialPassword: f.canLogin ? f.password : null, shiftStartTime, department, jobTitle,
        })
    ).pipe(
      // Multi-outlet: outlet access is its own call, made only when it changed.
      switchMap((saved) =>
        this.canGrantOutlets && (existing ? this.outletsChanged(existing) : grant) ? this.api.setEmployeeOutlets(saved.employeeId, f.otherOutletIds) : of(saved),
      ),
    );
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
  job(e: Employee): string | null {
    return jobLine(e.department, e.jobTitle);
  }

  deptIcon(e: Employee): string {
    return departmentInfo(e.department)?.icon ?? 'mi mi-badge';
  }

  toggleDept(id: EmployeeDepartment | 'none'): void {
    this.deptFilter.set(this.deptFilter() === id ? null : id);
  }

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
