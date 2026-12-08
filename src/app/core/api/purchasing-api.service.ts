import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CreatePurchaseOrderRequest, PagedResult, PaymentMethod, PurchaseOrder, Supplier, SupplierLedger, SupplierRequest } from './api.models';
import { fetchAllPages } from './paging';

/** Suppliers, purchase orders, receiving, supplier payments and ledger. All need purchasing.manage. */
@Injectable({ providedIn: 'root' })
export class PurchasingApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl;

  // ----- Suppliers -----
  listSuppliers(): Observable<Supplier[]> {
    return fetchAllPages((p) => this.http.get<PagedResult<Supplier>>(`${this.api}/suppliers`, { params: p }));
  }

  createSupplier(body: SupplierRequest): Observable<Supplier> {
    return this.http.post<Supplier>(`${this.api}/suppliers`, body);
  }

  updateSupplier(id: number, body: SupplierRequest): Observable<Supplier> {
    return this.http.put<Supplier>(`${this.api}/suppliers/${id}`, body);
  }

  /** Finds or creates the "Kacha Bazar - Cash Purchase" supplier and returns its id. */
  ensureKachaBazar(): Observable<number> {
    return this.http.post<number>(`${this.api}/suppliers/kacha-bazar`, {});
  }

  /** Business dates yyyy-MM-dd. */
  ledger(supplierId: number, from: string, to: string): Observable<SupplierLedger> {
    return this.http.get<SupplierLedger>(`${this.api}/suppliers/${supplierId}/ledger`, { params: { from, to } });
  }

  // ----- Purchase orders -----
  /** Orders dated in the range (newest first). */
  listOrders(from: string, to: string): Observable<PurchaseOrder[]> {
    return fetchAllPages(
      (p) => this.http.get<PagedResult<PurchaseOrder>>(`${this.api}/purchase-orders`, { params: p }),
      new HttpParams().set('from', from).set('to', to),
    );
  }

  /** Every order we still owe money on, whatever its date. */
  listUnpaid(): Observable<PurchaseOrder[]> {
    return fetchAllPages(
      (p) => this.http.get<PagedResult<PurchaseOrder>>(`${this.api}/purchase-orders`, { params: p }),
      new HttpParams().set('onlyUnpaid', true),
    );
  }

  /** Creates a Draft. */
  create(body: CreatePurchaseOrderRequest): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders`, body);
  }

  /** Bought and paid in cash at the market: created, fully received and paid in one step. */
  createCashMarket(body: CreatePurchaseOrderRequest): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders/cash-market`, { ...body, isCashMarketPurchase: true });
  }

  markOrdered(id: number): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders/${id}/order`, {});
  }

  cancel(id: number): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders/${id}/cancel`, {});
  }

  /** Only what arrived in this delivery, in the ingredient's unit. */
  receive(
    id: number,
    supplierInvoiceNumber: string | null,
    lines: { purchaseOrderLineId: number; receivedQuantity: number; actualUnitCost: number | null }[],
    idempotencyKey?: string,
  ): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders/${id}/receive`, { supplierInvoiceNumber, lines, idempotencyKey });
  }

  /** Stop waiting for the rest of a partly received order. */
  closePartial(id: number): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders/${id}/close-partial`, {});
  }

  /** Wallet/online methods need a TrxID. The key makes a retry safe. */
  pay(id: number, body: { amount: number; method: PaymentMethod; referenceNumber: string | null; idempotencyKey: string; notes: string | null; paidFromCashDrawer: boolean }): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(`${this.api}/purchase-orders/${id}/pay`, body);
  }
}
