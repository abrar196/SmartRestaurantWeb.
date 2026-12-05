import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { OfflinePack, OfflineSaleRequest, OfflineSaleResponse, OfflineSaleStatus, PagedResult } from './api.models';

/** Offline POS endpoints: the pack kept on the device, syncing sales made offline, and the manager's list. */
@Injectable({ providedIn: 'root' })
export class OfflineApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/offline`;

  pack(): Observable<OfflinePack> {
    return this.http.get<OfflinePack>(`${this.base}/pack`);
  }

  sync(request: OfflineSaleRequest): Observable<OfflineSaleResponse> {
    return this.http.post<OfflineSaleResponse>(`${this.base}/sales`, request);
  }

  list(query: { from?: string; to?: string; status?: OfflineSaleStatus; mismatchOnly?: boolean; page?: number; pageSize?: number }): Observable<PagedResult<OfflineSaleResponse>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    return this.http.get<PagedResult<OfflineSaleResponse>>(`${this.base}/sales`, { params });
  }
}
