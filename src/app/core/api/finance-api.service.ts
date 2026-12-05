import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, expand, of, reduce } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CashClosePreview, CloseDayRequest, CreateExpenseRequest, DailyCashClose, Expense, ExpenseCategory, PagedResult } from './api.models';

/** Expenses and the daily cash close. All dates are Dhaka business dates (yyyy-MM-dd). */
@Injectable({ providedIn: 'root' })
export class FinanceApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl;

  // ----- Expenses -----
  /** Every expense in the range (reads all pages). */
  listExpenses(from: string, to: string, opts: { category?: ExpenseCategory | null; includeVoided?: boolean } = {}): Observable<Expense[]> {
    const page = (n: number) => {
      let p = new HttpParams().set('from', from).set('to', to).set('page', n).set('pageSize', 100).set('includeVoided', !!opts.includeVoided);
      if (opts.category) p = p.set('category', opts.category);
      return this.http.get<PagedResult<Expense>>(`${this.api}/expenses`, { params: p });
    };
    return page(1).pipe(
      expand((r) => (r.page < r.totalPages ? page(r.page + 1) : of())),
      reduce((all, r) => all.concat(r.items), [] as Expense[]),
    );
  }

  createExpense(body: CreateExpenseRequest): Observable<Expense> {
    return this.http.post<Expense>(`${this.api}/expenses`, body);
  }

  voidExpense(id: number, reason: string): Observable<Expense> {
    return this.http.post<Expense>(`${this.api}/expenses/${id}/void`, { reason });
  }

  // ----- Cash close -----
  preview(businessDate: string): Observable<CashClosePreview> {
    return this.http.get<CashClosePreview>(`${this.api}/cash-close/preview`, { params: { businessDate } });
  }

  closeDay(body: CloseDayRequest): Observable<DailyCashClose> {
    return this.http.post<DailyCashClose>(`${this.api}/cash-close`, body);
  }

  getClose(businessDate: string): Observable<DailyCashClose> {
    return this.http.get<DailyCashClose>(`${this.api}/cash-close/${businessDate}`);
  }

  listCloses(from: string, to: string): Observable<PagedResult<DailyCashClose>> {
    return this.http.get<PagedResult<DailyCashClose>>(`${this.api}/cash-close`, {
      params: new HttpParams().set('from', from).set('to', to).set('page', 1).set('pageSize', 100),
    });
  }
}
