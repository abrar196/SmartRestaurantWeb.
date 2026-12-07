import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AttendanceRecord, AttendanceRegister, CreateAdvanceRequest, EmployeeSalaryHistory, MarkAttendanceRequest, MonthlyAttendance, MyAttendance, Payslip,
  PayrollRun, PayrollRunSummary, Salary, SalaryAdvance, SalaryListRow, SetSalaryRequest, UpdatePayrollLineRequest,
} from './api.models';

/** Staff attendance, salaries, salary advances and payroll. Dates are Dhaka business dates (yyyy-MM-dd), months are yyyy-MM. */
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

  // ----- Salary advances (payroll.view to read, payroll.manage to give or void) -----
  advances(opts: { employeeId?: number; outstandingOnly?: boolean } = {}): Observable<SalaryAdvance[]> {
    let params = new HttpParams().set('outstandingOnly', !!opts.outstandingOnly);
    if (opts.employeeId) params = params.set('employeeId', opts.employeeId);
    return this.http.get<SalaryAdvance[]>(`${this.api}/salary-advances`, { params });
  }

  giveAdvance(body: CreateAdvanceRequest): Observable<SalaryAdvance> {
    return this.http.post<SalaryAdvance>(`${this.api}/salary-advances`, body);
  }

  voidAdvance(id: number, reason: string): Observable<SalaryAdvance> {
    return this.http.post<SalaryAdvance>(`${this.api}/salary-advances/${id}/void`, { reason });
  }

  // ----- Payroll (payroll.view / payroll.manage; approve and pay: SuperAdmin) -----
  payrolls(): Observable<PayrollRunSummary[]> {
    return this.http.get<PayrollRunSummary[]>(`${this.api}/payroll`);
  }

  payroll(id: number): Observable<PayrollRun> {
    return this.http.get<PayrollRun>(`${this.api}/payroll/${id}`);
  }

  createPayroll(month: string): Observable<PayrollRun> {
    return this.http.post<PayrollRun>(`${this.api}/payroll`, { month });
  }

  recalculatePayroll(id: number): Observable<PayrollRun> {
    return this.http.post<PayrollRun>(`${this.api}/payroll/${id}/recalculate`, {});
  }

  updatePayrollLine(id: number, lineId: number, body: UpdatePayrollLineRequest): Observable<PayrollRun> {
    return this.http.put<PayrollRun>(`${this.api}/payroll/${id}/lines/${lineId}`, body);
  }

  approvePayroll(id: number): Observable<PayrollRun> {
    return this.http.post<PayrollRun>(`${this.api}/payroll/${id}/approve`, {});
  }

  /** Send the same key again on a retry: the API never pays twice. */
  payPayroll(id: number, idempotencyKey: string, cashFromDrawer: boolean): Observable<PayrollRun> {
    return this.http.post<PayrollRun>(`${this.api}/payroll/${id}/pay`, { idempotencyKey, cashFromDrawer });
  }

  cancelPayroll(id: number, reason: string): Observable<PayrollRun> {
    return this.http.post<PayrollRun>(`${this.api}/payroll/${id}/cancel`, { reason });
  }

  payslip(id: number, employeeId: number): Observable<Payslip> {
    return this.http.get<Payslip>(`${this.api}/payroll/${id}/payslips/${employeeId}`);
  }

  myPayslips(): Observable<Payslip[]> {
    return this.http.get<Payslip[]>(`${this.api}/payroll/my-payslips`);
  }
}
