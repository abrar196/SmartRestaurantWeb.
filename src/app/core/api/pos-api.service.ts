import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateOrderLineRequest,
  CreateOrderRequest,
  Floor,
  GuestPendingOrder,
  GuestSession,
  GuestSessionStatus,
  Menu,
  OpenSessionRequest,
  Order,
  PagedResult,
  TicketPriority,
} from './api.models';

/** Floor, menu, guest-session and order endpoints used by the POS. */
@Injectable({ providedIn: 'root' })
export class PosApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  // ----- Floor & menu -----
  getFloor(): Observable<Floor> {
    return this.http.get<Floor>(`${this.base}/floor`);
  }

  getMenu(): Observable<Menu> {
    return this.http.get<Menu>(`${this.base}/menu`);
  }

  // ----- Guest sessions -----
  listSessions(status: GuestSessionStatus = 'Active', page = 1, pageSize = 100): Observable<PagedResult<GuestSession>> {
    const params = new HttpParams().set('status', status).set('page', page).set('pageSize', pageSize);
    return this.http.get<PagedResult<GuestSession>>(`${this.base}/sessions`, { params });
  }

  openSession(request: OpenSessionRequest): Observable<GuestSession> {
    return this.http.post<GuestSession>(`${this.base}/sessions`, request);
  }

  // ----- Orders -----
  listOrdersForSession(guestSessionId: number): Observable<Order[]> {
    return this.http.get<Order[]>(`${this.base}/orders/session/${guestSessionId}`);
  }

  /** Guest QR orders waiting for a waiter to send them to the kitchen. */
  listGuestPending(): Observable<GuestPendingOrder[]> {
    return this.http.get<GuestPendingOrder[]>(`${this.base}/orders/guest-pending`);
  }

  createOrder(request: CreateOrderRequest): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders`, request);
  }

  addLine(orderId: number, line: CreateOrderLineRequest): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders/${orderId}/lines`, line);
  }

  /** Sends Pending lines to the kitchen. Priority is a query parameter on the API. */
  submitOrder(orderId: number, priority: TicketPriority = 'Normal'): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders/${orderId}/submit`, null, { params: { priority } });
  }

  changeQuantity(orderId: number, orderLineId: number, quantity: number): Observable<Order> {
    return this.http.put<Order>(`${this.base}/orders/${orderId}/lines/${orderLineId}/quantity`, { quantity });
  }

  voidLine(orderId: number, orderLineId: number, reason: string): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders/${orderId}/lines/${orderLineId}/void`, { reason });
  }

  cancelOrder(orderId: number, reason: string): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders/${orderId}/cancel`, { reason });
  }

  serveOrder(orderId: number): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders/${orderId}/serve`, null);
  }
}
