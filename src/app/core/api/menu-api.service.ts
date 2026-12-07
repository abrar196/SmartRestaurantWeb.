import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, expand, of, reduce } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  KitchenStation,
  Menu,
  MenuCategory,
  MenuCategoryRequest,
  MenuItem,
  MenuItemRequest,
  MenuSchedule,
  ModifierGroup,
  SaveModifierGroupsRequest,
  MenuScheduleRequest,
  PagedResult,
  WEEK_DAYS,
  WeekDay,
} from './api.models';

/** Menu management: categories, items, schedules. */
@Injectable({ providedIn: 'root' })
export class MenuApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/menu`;

  /** Active categories with their active items. */
  getMenu(): Observable<Menu> {
    return this.http.get<Menu>(this.base);
  }

  /** Every item of the outlet, including hidden ones (reads all pages). */
  listAllItems(): Observable<MenuItem[]> {
    const page = (n: number) =>
      this.http.get<PagedResult<MenuItem>>(`${this.base}/items`, { params: new HttpParams().set('page', n).set('pageSize', 100) });
    return page(1).pipe(
      expand((r) => (r.page < r.totalPages ? page(r.page + 1) : of())),
      reduce((all, r) => all.concat(r.items), [] as MenuItem[]),
    );
  }

  listStations(): Observable<KitchenStation[]> {
    return this.http.get<KitchenStation[]>(`${environment.apiBaseUrl}/kitchen/stations`);
  }

  createItem(body: MenuItemRequest): Observable<MenuItem> {
    return this.http.post<MenuItem>(`${this.base}/items`, body);
  }

  updateItem(id: number, body: MenuItemRequest): Observable<MenuItem> {
    return this.http.put<MenuItem>(`${this.base}/items/${id}`, body);
  }

  createCategory(body: MenuCategoryRequest): Observable<MenuCategory> {
    return this.http.post<MenuCategory>(`${this.base}/categories`, body);
  }

  updateCategory(id: number, body: MenuCategoryRequest): Observable<MenuCategory> {
    return this.http.put<MenuCategory>(`${this.base}/categories/${id}`, body);
  }

  // ----- Options (size, add-ons) -----
  /** The dish's active groups and options, in display order. */
  listModifierGroups(itemId: number): Observable<ModifierGroup[]> {
    return this.http.get<ModifierGroup[]>(`${this.base}/items/${itemId}/modifier-groups`);
  }

  /** Replaces the dish's groups: rows without an id are added, rows left out are switched off (kept for old orders). */
  saveModifierGroups(itemId: number, body: SaveModifierGroupsRequest): Observable<ModifierGroup[]> {
    return this.http.put<ModifierGroup[]>(`${this.base}/items/${itemId}/modifier-groups`, body);
  }

  // ----- Schedules -----
  listSchedules(itemId: number): Observable<MenuSchedule[]> {
    return this.http.get<MenuSchedule[]>(`${this.base}/items/${itemId}/schedules`);
  }

  createSchedule(itemId: number, body: MenuScheduleRequest): Observable<MenuSchedule> {
    return this.http.post<MenuSchedule>(`${this.base}/items/${itemId}/schedules`, body);
  }

  updateSchedule(scheduleId: number, body: MenuScheduleRequest): Observable<MenuSchedule> {
    return this.http.put<MenuSchedule>(`${this.base}/schedules/${scheduleId}`, body);
  }

  deleteSchedule(scheduleId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/schedules/${scheduleId}`);
  }
}

/** "Saturday, Friday" / "All" / "None" → list of days. */
export function parseWeekDays(value: string | null | undefined): WeekDay[] {
  if (!value) return [];
  const parts = value.split(',').map((s) => s.trim());
  if (parts.includes('All')) return [...WEEK_DAYS];
  return WEEK_DAYS.filter((d) => parts.includes(d));
}

/** List of days → the API's flags string. */
export function formatWeekDays(days: WeekDay[]): string {
  if (days.length === WEEK_DAYS.length) return 'All';
  if (days.length === 0) return 'None';
  return WEEK_DAYS.filter((d) => days.includes(d)).join(', ');
}

