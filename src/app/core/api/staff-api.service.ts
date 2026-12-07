import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AttendanceRecord, AttendanceRegister, EmployeeSalaryHistory, MarkAttendanceRequest, MonthlyAttendance, MyAttendance, Salary, SalaryListRow, SetSalaryRequest,
} from './api.models';

/** Staff attendance (AttendanceController) and salaries (SalariesController). Dates are Dhaka business dates (yyyy-MM-dd), months are yyyy-MM. */
@Injectable({ providedIn: 'root' })
export class StaffApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl;

  // ----- Self (attendance.self) -----
  checkIn(): Observable<AttendanceRecord> {
    return this.http.post<AttendanceRecord>(`${this.api}/attendance/check-in`, {});
  }

  checkOut(): Observable<AttendanceRecord> {
    return this.http.post<AttendanceRecord>(`${this.api}/attendance/check-out`, {});
  }

  mine(month?: string): Observable<MyAttendance> {
    const params = month ? new HttpParams().set('month', month) : undefined;
    return this.http.get<MyAttendance>(`${this.api}/attendance/me`, { params });
  }

  // ----- Register (attendance.manage) -----
  register(date: string): Observable<AttendanceRegister> {
    return this.http.get<AttendanceRegister>(`${this.api}/attendance`, { params: new HttpParams().set('date', date) });
  }

  mark(employeeId: number, date: string, body: MarkAttendanceRequest): Observable<AttendanceRecord> {
    return this.http.put<AttendanceRecord>(`${this.api}/attendance/${employeeId}/${date}`, body);
  }

  month(month: string): Observable<MonthlyAttendance> {
    return this.http.get<MonthlyAttendance>(`${this.api}/attendance/month`, { params: new HttpParams().set('month', month) });
  }

  // ----- Salaries (payroll.view to read, salary.manage + SuperAdmin to change) -----
  salaries(): Observable<SalaryListRow[]> {
    return this.http.get<SalaryListRow[]>(`${this.api}/salaries`);
  }

  salaryHistory(employeeId: number): Observable<EmployeeSalaryHistory> {
    return this.http.get<EmployeeSalaryHistory>(`${this.api}/salaries/${employeeId}`);
  }

  setSalary(employeeId: number, body: SetSalaryRequest): Observable<Salary> {
    return this.http.post<Salary>(`${this.api}/salaries/${employeeId}`, body);
  }
}
