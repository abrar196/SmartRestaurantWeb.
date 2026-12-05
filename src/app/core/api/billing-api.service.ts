import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BankOffer, Bill, BillStatus, BillSummary, GuestSession, PagedResult, Payment, TakePaymentRequest } from './api.models';

/** Bills, payments, bank offers and closing a guest session. */
@Injectable({ providedIn: 'root' })
export class BillingApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  // ----- Bills -----
  /** No line ids = bill every unbilled item of the session that was sent to the kitchen. */
  createBill(guestSessionId: number, orderLineIds: number[] = []): Observable<Bill> {
    return this.http.post<Bill>(`${this.base}/bills`, { guestSessionId, orderLineIds });
  }

  getBill(billId: number): Observable<Bill> {
    return this.http.get<Bill>(`${this.base}/bills/${billId}`);
  }

  listBillsForSession(guestSessionId: number): Observable<BillSummary[]> {
    return this.http.get<BillSummary[]>(`${this.base}/bills/session/${guestSessionId}`);
  }

  /** Dates are business dates (yyyy-MM-dd). */
  listBills(opts: { status?: BillStatus | null; from?: string; to?: string; search?: string; page?: number; pageSize?: number }): Observable<PagedResult<BillSummary>> {
    let params = new HttpParams().set('page', opts.page ?? 1).set('pageSize', opts.pageSize ?? 50);
    if (opts.status) params = params.set('status', opts.status);
    if (opts.from) params = params.set('from', opts.from);
    if (opts.to) params = params.set('to', opts.to);
    if (opts.search?.trim()) params = params.set('search', opts.search.trim());
    return this.http.get<PagedResult<BillSummary>>(`${this.base}/bills`, { params });
  }

  /** Send percent OR amount. Above the outlet's limit needs a manager. */
  applyDiscount(billId: number, body: { percent?: number | null; amount?: number | null; reason: string }): Observable<Bill> {
    return this.http.put<Bill>(`${this.base}/bills/${billId}/discount`, body);
  }

  applyBankOffer(billId: number, bankOfferId: number): Observable<Bill> {
    return this.http.put<Bill>(`${this.base}/bills/${billId}/bank-offer`, { bankOfferId });
  }

  removeDiscount(billId: number): Observable<Bill> {
    return this.http.delete<Bill>(`${this.base}/bills/${billId}/discount`);
  }

  voidBill(billId: number, reason: string): Observable<Bill> {
    return this.http.post<Bill>(`${this.base}/bills/${billId}/void`, { reason });
  }

  // ----- Payments -----
  takePayment(request: TakePaymentRequest): Observable<Payment> {
    return this.http.post<Payment>(`${this.base}/payments`, request);
  }

  refund(paymentId: number, amount: number, reason: string, idempotencyKey: string): Observable<unknown> {
    return this.http.post(`${this.base}/payments/refund`, { paymentId, amount, reason, idempotencyKey });
  }

  // ----- Offers & session -----
  applicableBankOffers(): Observable<BankOffer[]> {
    return this.http.get<BankOffer[]>(`${this.base}/bank-offers/applicable`);
  }

  closeSession(guestSessionId: number): Observable<GuestSession> {
    return this.http.post<GuestSession>(`${this.base}/sessions/${guestSessionId}/close`, null);
  }
}
