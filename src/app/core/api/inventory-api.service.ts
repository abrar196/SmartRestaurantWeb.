import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Ingredient, IngredientRequest, PagedResult, StockLevel, StockTransaction, SupplierLite, WasteReason, WasteRecord } from './api.models';
import { fetchAllPages } from './paging';

/** Ingredients (chain-wide), stock levels, adjustments, movements and waste (per outlet). */
@Injectable({ providedIn: 'root' })
export class InventoryApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl;

  // ----- Ingredients -----
  /** All ingredients, active and inactive. */
  listIngredients(): Observable<Ingredient[]> {
    return fetchAllPages((p) => this.http.get<PagedResult<Ingredient>>(`${this.api}/ingredients`, { params: p }));
  }

  createIngredient(body: IngredientRequest): Observable<Ingredient> {
    return this.http.post<Ingredient>(`${this.api}/ingredients`, body);
  }

  updateIngredient(id: number, body: IngredientRequest): Observable<Ingredient> {
    return this.http.put<Ingredient>(`${this.api}/ingredients/${id}`, body);
  }

  /** Needs purchasing.manage. */
  listSuppliers(): Observable<SupplierLite[]> {
    return fetchAllPages((p) => this.http.get<PagedResult<SupplierLite>>(`${this.api}/suppliers`, { params: p })).pipe(
      map((list) => list.map((s) => ({ supplierId: s.supplierId, name: s.name }))),
    );
  }

  // ----- Stock -----
  /** Every active ingredient with this outlet's levels. */
  listStock(): Observable<StockLevel[]> {
    return fetchAllPages((p) => this.http.get<PagedResult<StockLevel>>(`${this.api}/stock`, { params: p }));
  }

  /** After a physical count. Cannot go below the reserved quantity. */
  adjust(ingredientId: number, countedQuantity: number, reason: string, idempotencyKey?: string): Observable<StockLevel> {
    return this.http.post<StockLevel>(`${this.api}/stock/adjust`, { ingredientId, countedQuantity, reason, idempotencyKey });
  }

  /** Newest first. */
  transactions(ingredientId: number, pageSize = 50): Observable<StockTransaction[]> {
    const params = new HttpParams().set('ingredientId', ingredientId).set('page', 1).set('pageSize', pageSize);
    return this.http.get<PagedResult<StockTransaction>>(`${this.api}/stock/transactions`, { params }).pipe(map((r) => r.items));
  }

  // ----- Waste -----
  recordWaste(ingredientId: number, quantity: number, reason: WasteReason, notes: string | null, idempotencyKey?: string): Observable<WasteRecord> {
    return this.http.post<WasteRecord>(`${this.api}/waste`, { ingredientId, quantity, reason, notes, idempotencyKey });
  }

  /** Needs stock.view. Business dates yyyy-MM-dd. */
  listWaste(from: string, to: string): Observable<WasteRecord[]> {
    return fetchAllPages(
      (p) => this.http.get<PagedResult<WasteRecord>>(`${this.api}/waste`, { params: p }),
      new HttpParams().set('from', from).set('to', to),
    );
  }
}
