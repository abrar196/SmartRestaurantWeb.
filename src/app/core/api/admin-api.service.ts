import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuditEntry, AuditQuery, CreateEmployeeRequest, CreateOutletRequest, Employee, EmployeeDepartment, Feature, Holiday, HolidayRequest, Outlet, OutletListItem,
  OutletSalesSummary, PagedResult, PermissionInfo, Role, SaveRoleRequest, Setting, UpdateEmployeeRequest, UpdateOutletRequest,
} from './api.models';

function params(o: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
  return p;
}

/** Employees, roles, audit log, outlet, settings and holidays. */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  // employee.manage
  employees(q: { search?: string; roleId?: number; department?: EmployeeDepartment; isActive?: boolean; page?: number; pageSize?: number }): Observable<PagedResult<Employee>> {
    return this.http.get<PagedResult<Employee>>(`${this.base}/employees`, { params: params(q) });
  }
  createEmployee(body: CreateEmployeeRequest): Observable<Employee> {
    return this.http.post<Employee>(`${this.base}/employees`, body);
  }
  updateEmployee(id: number, body: UpdateEmployeeRequest): Observable<Employee> {
    return this.http.put<Employee>(`${this.base}/employees/${id}`, body);
  }
  resetMfa(id: number): Observable<void> {
    return this.http.post<void>(`${this.base}/employees/${id}/mfa/reset`, {});
  }
  /** Gives sign-in to someone added without it, or replaces a forgotten password. They sign in with their staff code. */
  setEmployeePassword(id: number, newPassword: string): Observable<Employee> {
    return this.http.put<Employee>(`${this.base}/employees/${id}/password`, { newPassword });
  }
  /** employee.manage + outlet.admin. Replaces the extra outlets (home outlet is implied). */
  setEmployeeOutlets(id: number, outletIds: number[]): Observable<Employee> {
    return this.http.put<Employee>(`${this.base}/employees/${id}/outlets`, { outletIds });
  }

  // ----- Optional features (list: features.manage or settings.manage; switch: features.manage) -----
  features(): Observable<Feature[]> {
    return this.http.get<Feature[]>(`${this.base}/features`);
  }
  setFeature(key: string, enabled: boolean): Observable<Feature> {
    return this.http.put<Feature>(`${this.base}/features/${encodeURIComponent(key)}`, { enabled });
  }

  // ----- Multi-outlet -----
  /** Outlets you may work in; with outlet.admin every outlet of the hotel (closed ones too). */
  outlets(): Observable<OutletListItem[]> {
    return this.http.get<OutletListItem[]>(`${this.base}/outlets`);
  }
  outletById(id: number): Observable<Outlet> {
    return this.http.get<Outlet>(`${this.base}/outlets/${id}`);
  }
  createOutlet(body: CreateOutletRequest): Observable<Outlet> {
    return this.http.post<Outlet>(`${this.base}/outlets`, body);
  }
  updateOutletById(id: number, body: UpdateOutletRequest): Observable<Outlet> {
    return this.http.put<Outlet>(`${this.base}/outlets/${id}`, body);
  }
  setOutletActive(id: number, active: boolean): Observable<Outlet> {
    return this.http.post<Outlet>(`${this.base}/outlets/${id}/${active ? 'activate' : 'deactivate'}`, {});
  }
  /** report.view. Paid sales and expenses per outlet, Dhaka business days. */
  outletSalesSummary(from: string, to: string): Observable<OutletSalesSummary> {
    return this.http.get<OutletSalesSummary>(`${this.base}/outlets/sales-summary`, { params: params({ from, to }) });
  }

  // role.manage
  roles(): Observable<Role[]> {
    return this.http.get<Role[]>(`${this.base}/roles`);
  }
  permissions(): Observable<PermissionInfo[]> {
    return this.http.get<PermissionInfo[]>(`${this.base}/roles/permissions`);
  }
  createRole(body: SaveRoleRequest): Observable<Role> {
    return this.http.post<Role>(`${this.base}/roles`, body);
  }
  updateRole(roleId: number, body: SaveRoleRequest): Observable<Role> {
    return this.http.put<Role>(`${this.base}/roles/${roleId}`, { name: body.name, description: body.description });
  }
  deleteRole(roleId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/roles/${roleId}`);
  }
  setRolePermissions(roleId: number, permissionIds: number[]): Observable<Role> {
    return this.http.put<Role>(`${this.base}/roles/${roleId}/permissions`, { permissionIds });
  }

  // audit.view
  audit(q: AuditQuery & { page?: number; pageSize?: number }): Observable<PagedResult<AuditEntry>> {
    return this.http.get<PagedResult<AuditEntry>>(`${this.base}/audit`, { params: params(q) });
  }

  // Read: any signed-in employee. Write: outlet.manage / settings.manage.
  outlet(): Observable<Outlet> {
    return this.http.get<Outlet>(`${this.base}/outlet`);
  }
  updateOutlet(body: UpdateOutletRequest): Observable<Outlet> {
    return this.http.put<Outlet>(`${this.base}/outlet`, body);
  }
  settings(): Observable<Setting[]> {
    return this.http.get<Setting[]>(`${this.base}/settings`);
  }
  updateSetting(settingKey: string, value: string, effectiveFrom: string | null): Observable<Setting> {
    return this.http.put<Setting>(`${this.base}/settings`, { settingKey, value, effectiveFrom });
  }
  holidays(year?: number): Observable<Holiday[]> {
    return this.http.get<Holiday[]>(`${this.base}/holidays`, { params: params({ year }) });
  }
  /** Opening hours for a business day, after holidays. */
  outletHours(businessDate: string): Observable<{ isClosed: boolean; reason: string | null; open: string; close: string }> {
    return this.http.get<{ isClosed: boolean; reason: string | null; open: string; close: string }>(`${this.base}/holidays/hours/${businessDate}`);
  }
  createHoliday(body: HolidayRequest): Observable<Holiday> {
    return this.http.post<Holiday>(`${this.base}/holidays`, body);
  }
  updateHoliday(id: number, body: HolidayRequest): Observable<Holiday> {
    return this.http.put<Holiday>(`${this.base}/holidays/${id}`, body);
  }
  deleteHoliday(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/holidays/${id}`);
  }

  // Self service: any signed-in employee. Ends every session of this employee.
  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${this.base}/auth/change-password`, { currentPassword, newPassword });
  }
}
