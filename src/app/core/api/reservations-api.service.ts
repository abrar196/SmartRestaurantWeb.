import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { GuestSession, PagedResult, Reservation, ReservationRequest, ReservationStatus, RestaurantTable } from './api.models';

/** Reservations. All reserveTime values are Dhaka wall-clock time without an offset. */
@Injectable({ providedIn: 'root' })
export class ReservationsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/reservations`;

  /** from/to are business dates (yyyy-MM-dd). */
  list(from: string, to: string, opts: { status?: ReservationStatus | null; search?: string } = {}): Observable<PagedResult<Reservation>> {
    let params = new HttpParams().set('from', from).set('to', to).set('page', 1).set('pageSize', 100);
    if (opts.status) params = params.set('status', opts.status);
    if (opts.search?.trim()) params = params.set('search', opts.search.trim());
    return this.http.get<PagedResult<Reservation>>(this.base, { params });
  }

  availableTables(reserveTimeDhaka: string, partySize: number, ignoreReservationId?: number): Observable<RestaurantTable[]> {
    let params = new HttpParams().set('reserveTimeDhaka', reserveTimeDhaka).set('partySize', partySize);
    if (ignoreReservationId) params = params.set('ignoreReservationId', ignoreReservationId);
    return this.http.get<RestaurantTable[]>(`${this.base}/available-tables`, { params });
  }

  create(request: ReservationRequest): Observable<Reservation> {
    return this.http.post<Reservation>(this.base, request);
  }

  update(id: number, request: ReservationRequest): Observable<Reservation> {
    return this.http.put<Reservation>(`${this.base}/${id}`, request);
  }

  /** Cancelled and NoShow need a reason. Seated is set by opening a session (see seat). */
  changeStatus(id: number, status: ReservationStatus, reason?: string): Observable<Reservation> {
    return this.http.put<Reservation>(`${this.base}/${id}/status`, { status, reason: reason ?? null });
  }

  assignTables(id: number, tableIds: number[]): Observable<Reservation> {
    return this.http.put<Reservation>(`${this.base}/${id}/tables`, { tableIds });
  }

  /** Guests arrived: opens a guest session on the reservation's tables (or the given ones). */
  seat(reservationId: number, guestCount: number, tableIds: number[] = []): Observable<GuestSession> {
    return this.http.post<GuestSession>(`${environment.apiBaseUrl}/sessions`, { reservationId, guestCount, tableIds });
  }
}
