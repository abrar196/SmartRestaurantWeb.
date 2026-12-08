import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CleaningArea, CleaningBoard, CleaningLog, CleaningReport, CleaningStaffOption, CleaningTask, CreateCleaningLogRequest,
  SaveCleaningAreaRequest, SaveCleaningTaskRequest,
} from './api.models';

/** Cleanliness checklist (CleaningController). Dates are Dhaka business dates (yyyy-MM-dd). */
@Injectable({ providedIn: 'root' })
export class CleaningApiService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiBaseUrl}/cleaning`;

  // ----- board and logs (cleaning.log) -----
  board(date?: string): Observable<CleaningBoard> {
    const params = date ? new HttpParams().set('date', date) : undefined;
    return this.http.get<CleaningBoard>(`${this.api}/board`, { params });
  }

  log(body: CreateCleaningLogRequest): Observable<CleaningLog> {
    return this.http.post<CleaningLog>(`${this.api}/logs`, body);
  }

  void(id: number, reason: string): Observable<CleaningLog> {
    return this.http.post<CleaningLog>(`${this.api}/logs/${id}/void`, { reason });
  }

  // ----- managers (cleaning.manage) -----
  inspect(id: number, passed: boolean, note: string | null): Observable<CleaningLog> {
    return this.http.post<CleaningLog>(`${this.api}/logs/${id}/inspect`, { passed, note });
  }

  staff(): Observable<CleaningStaffOption[]> {
    return this.http.get<CleaningStaffOption[]>(`${this.api}/staff`);
  }

  areas(): Observable<CleaningArea[]> {
    return this.http.get<CleaningArea[]>(`${this.api}/areas`);
  }

  createArea(body: SaveCleaningAreaRequest): Observable<CleaningArea> {
    return this.http.post<CleaningArea>(`${this.api}/areas`, body);
  }

  updateArea(id: number, body: SaveCleaningAreaRequest): Observable<CleaningArea> {
    return this.http.put<CleaningArea>(`${this.api}/areas/${id}`, body);
  }

  createTask(areaId: number, body: SaveCleaningTaskRequest): Observable<CleaningTask> {
    return this.http.post<CleaningTask>(`${this.api}/areas/${areaId}/tasks`, body);
  }

  updateTask(id: number, body: SaveCleaningTaskRequest): Observable<CleaningTask> {
    return this.http.put<CleaningTask>(`${this.api}/tasks/${id}`, body);
  }

  report(from: string, to: string): Observable<CleaningReport> {
    return this.http.get<CleaningReport>(`${this.api}/report`, { params: new HttpParams().set('from', from).set('to', to) });
  }
}
