import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Customer, CustomerRequest, PagedResult, Reservation } from './api.models';

/** Customers are chain-wide (shared across outlets by design). */
@Injectable({ providedIn: 'root' })
export class CustomersApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/customers`;

  /** Search matches name or phone (the API normalises +88 / spaces). Sorted by name. */
  list(search: string, page: number, pageSize = 30): Observable<PagedResult<Customer>> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<PagedResult<Customer>>(this.base, { params });
  }

  get(id: number): Observable<Customer> {
    return this.http.get<Customer>(`${this.base}/${id}`);
  }

  create(body: CustomerRequest): Observable<Customer> {
    return this.http.post<Customer>(this.base, body);
  }

  update(id: number, body: CustomerRequest): Observable<Customer> {
    return this.http.put<Customer>(`${this.base}/${id}`, body);
  }

  /**
   * Most recent reservations made with this phone number (needs reservation.manage).
   * The API sorts oldest first, so read the count, then fetch the last page.
   */
  recentReservations(phone: string, take = 10): Observable<Reservation[]> {
    const url = `${environment.apiBaseUrl}/reservations`;
    const params = (page: number, size: number) => new HttpParams().set('search', phone).set('page', page).set('pageSize', size);
    return this.http.get<PagedResult<Reservation>>(url, { params: params(1, take) }).pipe(
      switchMap((first) => {
        if (first.totalCount <= take) return of(first.items);
        const lastPage = Math.ceil(first.totalCount / take);
        return this.http.get<PagedResult<Reservation>>(url, { params: params(lastPage, take) }).pipe(
          // The last page can be short; top it up from the page before.
          switchMap((last) =>
            last.items.length >= take
              ? of(last.items)
              : this.http
                  .get<PagedResult<Reservation>>(url, { params: params(lastPage - 1, take) })
                  .pipe(map((prev) => [...prev.items, ...last.items].slice(-take))),
          ),
        );
      }),
      map((items) => [...items].reverse()),
    );
  }
}
