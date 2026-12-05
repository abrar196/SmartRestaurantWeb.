import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CashierReport, FoodCostReport, PaymentMethodReport, ProfitLoss, SalesReport, StockValuation, VatReport } from './api.models';

/** Reports (report.view). from/to are Dhaka business dates, at most 366 days apart. */
@Injectable({ providedIn: 'root' })
export class ReportsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/reports`;

  private get<T>(path: string, from: string, to: string): Observable<T> {
    return this.http.get<T>(`${this.base}/${path}`, { params: { from, to } });
  }

  sales(from: string, to: string): Observable<SalesReport> {
    return this.get('sales', from, to);
  }

  profitLoss(from: string, to: string): Observable<ProfitLoss> {
    return this.get('profit-loss', from, to);
  }

  foodCost(from: string, to: string): Observable<FoodCostReport> {
    return this.get('food-cost', from, to);
  }

  vat(from: string, to: string): Observable<VatReport> {
    return this.get('vat', from, to);
  }

  paymentMethods(from: string, to: string): Observable<PaymentMethodReport> {
    return this.get('payment-methods', from, to);
  }

  cashiers(from: string, to: string): Observable<CashierReport> {
    return this.get('cashiers', from, to);
  }

  /** Snapshot of stock value right now (no date range). */
  stockValuation(): Observable<StockValuation> {
    return this.http.get<StockValuation>(`${this.base}/stock-valuation`);
  }
}
