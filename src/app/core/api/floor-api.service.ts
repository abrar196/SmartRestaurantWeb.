import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { FloorSection, GuestSession, PagedResult, RestaurantTable, TableQr, TableStatus } from './api.models';

export interface EmployeeLite {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleName: string;
}

/** Floor layout (sections, tables), table status, and guest-session table/waiter changes. */
@Injectable({ providedIn: 'root' })
export class FloorApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  // ----- Layout (floor.manage) -----
  createSection(name: string): Observable<FloorSection> {
    return this.http.post<FloorSection>(`${this.base}/floor/sections`, { name });
  }

  updateSection(id: number, name: string, isActive: boolean): Observable<FloorSection> {
    return this.http.put<FloorSection>(`${this.base}/floor/sections/${id}`, { name, isActive });
  }

  createTable(sectionId: number, tableNumber: string, capacity: number): Observable<RestaurantTable> {
    return this.http.post<RestaurantTable>(`${this.base}/floor/tables`, { sectionId, tableNumber, capacity });
  }

  updateTable(id: number, sectionId: number, tableNumber: string, capacity: number): Observable<RestaurantTable> {
    return this.http.put<RestaurantTable>(`${this.base}/floor/tables/${id}`, { sectionId, tableNumber, capacity });
  }

  /** Only Available, Cleaning or OutOfService. Occupied/Reserved are set by the system. */
  setTableStatus(id: number, status: TableStatus): Observable<RestaurantTable> {
    return this.http.put<RestaurantTable>(`${this.base}/floor/tables/${id}/status`, { status });
  }

  // ----- Table QR codes for guest ordering (floor.manage) -----
  getTableQr(id: number): Observable<TableQr> {
    return this.http.get<TableQr>(`${this.base}/floor/tables/${id}/qr`);
  }

  /** New QR code for the table; codes already printed for it stop working. */
  regenerateTableQr(id: number): Observable<TableQr> {
    return this.http.post<TableQr>(`${this.base}/floor/tables/${id}/qr`, null);
  }

  // ----- Guest sessions (session.manage) -----
  moveTable(sessionId: number, fromTableId: number, toTableId: number): Observable<GuestSession> {
    return this.http.put<GuestSession>(`${this.base}/sessions/${sessionId}/move-table`, { fromTableId, toTableId });
  }

  addTable(sessionId: number, restaurantTableId: number): Observable<GuestSession> {
    return this.http.post<GuestSession>(`${this.base}/sessions/${sessionId}/tables`, { restaurantTableId });
  }

  assignWaiter(sessionId: number, employeeId: number): Observable<GuestSession> {
    return this.http.put<GuestSession>(`${this.base}/sessions/${sessionId}/waiter`, { employeeId });
  }

  cancelSession(sessionId: number): Observable<GuestSession> {
    return this.http.post<GuestSession>(`${this.base}/sessions/${sessionId}/cancel`, null);
  }

  // ----- Staff (employee.manage) -----
  listEmployees(search = ''): Observable<PagedResult<EmployeeLite>> {
    let params = new HttpParams().set('page', 1).set('pageSize', 100).set('isActive', true);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<PagedResult<EmployeeLite>>(`${this.base}/employees`, { params });
  }
}
