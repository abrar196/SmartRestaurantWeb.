import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  DeliveryAppOrder,
  DeliveryAppsStatus,
  DeliveryAppSummary,
  DeliveryPayout,
  DeliveryPayoutPreview,
  DeliveryPlatform,
  GuestSession,
  OpenDeliveryAppOrderRequest,
  PagedResult,
  RecordDeliveryPayoutRequest,
  SaveDeliveryPlatformRequest,
} from './api.models';

/** Foodpanda / Pathao Food: the apps' terms, app orders on the POS, and payouts. */
@Injectable({ providedIn: 'root' })
export class DeliveryAppsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/delivery-apps`;

  status(): Observable<DeliveryAppsStatus> {
    return this.http.get<DeliveryAppsStatus>(`${this.base}/status`);
  }

  platforms(): Observable<DeliveryPlatform[]> {
    return this.http.get<DeliveryPlatform[]>(this.base);
  }

  createPlatform(request: SaveDeliveryPlatformRequest): Observable<DeliveryPlatform> {
    return this.http.post<DeliveryPlatform>(this.base, request);
  }

  updatePlatform(id: number, request: SaveDeliveryPlatformRequest): Observable<DeliveryPlatform> {
    return this.http.put<DeliveryPlatform>(`${this.base}/${id}`, request);
  }

  openOrder(request: OpenDeliveryAppOrderRequest): Observable<GuestSession> {
    return this.http.post<GuestSession>(`${this.base}/orders`, request);
  }

  pickedUp(id: number, riderName: string | null = null): Observable<DeliveryAppOrder> {
    return this.http.post<DeliveryAppOrder>(`${this.base}/orders/${id}/picked-up`, { riderName });
  }

  orders(query: { deliveryPlatformId?: number; from?: string; to?: string; notPaidOut?: boolean; page?: number; pageSize?: number }): Observable<PagedResult<DeliveryAppOrder>> {
    return this.http.get<PagedResult<DeliveryAppOrder>>(`${this.base}/orders`, { params: toParams(query) });
  }

  previewPayout(platformId: number, from: string, to: string): Observable<DeliveryPayoutPreview> {
    return this.http.get<DeliveryPayoutPreview>(`${this.base}/payouts/preview`, { params: toParams({ platformId, from, to }) });
  }

  recordPayout(request: RecordDeliveryPayoutRequest): Observable<DeliveryPayout> {
    return this.http.post<DeliveryPayout>(`${this.base}/payouts`, request);
  }

  payouts(platformId?: number): Observable<DeliveryPayout[]> {
    return this.http.get<DeliveryPayout[]>(`${this.base}/payouts`, { params: toParams({ platformId }) });
  }

  summary(from: string, to: string): Observable<DeliveryAppSummary[]> {
    return this.http.get<DeliveryAppSummary[]>(`${this.base}/summary`, { params: toParams({ from, to }) });
  }
}

function toParams(query: Record<string, unknown>): HttpParams {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  return params;
}
