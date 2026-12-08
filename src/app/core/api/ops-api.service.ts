import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Alert,
  KitchenItemStatus,
  KitchenStation,
  KitchenStationRequest,
  KitchenTicket,
  KitchenTicketStatus,
  PagedResult,
  SalesReport,
  TicketPriority,
} from './api.models';

/** Kitchen, alerts and report endpoints used by the live screens. */
@Injectable({ providedIn: 'root' })
export class OpsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  // ----- Kitchen -----
  /** Every station of the current outlet, inactive ones included. */
  listStations(): Observable<KitchenStation[]> {
    return this.http.get<KitchenStation[]>(`${this.base}/kitchen/stations`);
  }

  /** kitchen.manage */
  createStation(body: KitchenStationRequest): Observable<KitchenStation> {
    return this.http.post<KitchenStation>(`${this.base}/kitchen/stations`, body);
  }

  /** kitchen.manage. Also used to deactivate (isActive: false) and reorder (displayOrder). */
  updateStation(id: number, body: KitchenStationRequest): Observable<KitchenStation> {
    return this.http.put<KitchenStation>(`${this.base}/kitchen/stations/${id}`, body);
  }

  /** No statuses = all open tickets (Received, Accepted, Preparing). */
  listTickets(stationId?: number | null, statuses: KitchenTicketStatus[] = []): Observable<KitchenTicket[]> {
    let params = new HttpParams();
    if (stationId) params = params.set('kitchenStationId', stationId);
    for (const s of statuses) params = params.append('statuses', s);
    return this.http.get<KitchenTicket[]>(`${this.base}/kitchen/tickets`, { params });
  }

  setTicketStatus(id: number, status: KitchenTicketStatus): Observable<KitchenTicket> {
    return this.http.put<KitchenTicket>(`${this.base}/kitchen/tickets/${id}/status`, { status });
  }

  setItemStatus(ticketId: number, itemId: number, status: KitchenItemStatus, rejectReason?: string): Observable<KitchenTicket> {
    return this.http.put<KitchenTicket>(`${this.base}/kitchen/tickets/${ticketId}/items/${itemId}/status`, {
      status,
      rejectReason: rejectReason ?? null,
    });
  }

  setTicketPriority(id: number, priority: TicketPriority): Observable<KitchenTicket> {
    return this.http.put<KitchenTicket>(`${this.base}/kitchen/tickets/${id}/priority`, { priority });
  }

  // ----- Alerts -----
  listAlerts(onlyUnread = false, pageSize = 10): Observable<PagedResult<Alert>> {
    let params = new HttpParams().set('page', 1).set('pageSize', pageSize);
    if (onlyUnread) params = params.set('isRead', false);
    return this.http.get<PagedResult<Alert>>(`${this.base}/alerts`, { params });
  }

  unreadAlertCount(): Observable<number> {
    return this.http.get<number>(`${this.base}/alerts/unread-count`);
  }

  markAlertsRead(alertIds: number[]): Observable<void> {
    return this.http.post<void>(`${this.base}/alerts/mark-read`, { alertIds });
  }

  // ----- Reports -----
  /** Dates are business dates, yyyy-MM-dd. */
  salesReport(from: string, to: string): Observable<SalesReport> {
    return this.http.get<SalesReport>(`${this.base}/reports/sales`, { params: { from, to } });
  }
}
