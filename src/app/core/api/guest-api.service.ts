import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

// Public table QR page (no login). The secret table token from the QR link is the only identifier sent.

export interface GuestMenu {
  restaurantName: string;
  tableNumber: string;
  isSeated: boolean;
  canOrder: boolean;
  message: string | null;
  categories: GuestMenuCategory[];
}

export interface GuestMenuCategory {
  menuCategoryId: number;
  name: string;
  nameBn: string | null;
  items: GuestMenuItem[];
}

export interface GuestMenuItem {
  menuItemId: number;
  name: string;
  nameBn: string | null;
  description: string | null;
  price: number;
  imageUrl: string | null;
  prepMinutes: number;
  isOrderableNow: boolean;
  unavailableReason: string | null;
}

export type GuestStage = 'WaitingForWaiter' | 'InKitchen' | 'Ready' | 'Served' | 'Cancelled';

export interface GuestOrderStatus {
  orderId: number;
  orderNumber: string;
  stage: GuestStage;
  fromGuestPhone: boolean;
  createdAt: string;
  total: number;
  lines: { name: string; nameBn: string | null; quantity: number; unitPrice: number; status: string }[];
}

export interface GuestOrderRequest {
  idempotencyKey: string;
  lines: { menuItemId: number; quantity: number; note: string | null }[];
  note: string | null;
}

export type GuestRequestType = 'CallWaiter' | 'Bill';

@Injectable({ providedIn: 'root' })
export class GuestApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  private url(token: string, path: string): string {
    return `${this.base}/guest/${encodeURIComponent(token)}/${path}`;
  }

  menu(token: string): Observable<GuestMenu> {
    return this.http.get<GuestMenu>(this.url(token, 'menu'));
  }

  orders(token: string): Observable<GuestOrderStatus[]> {
    return this.http.get<GuestOrderStatus[]>(this.url(token, 'orders'));
  }

  placeOrder(token: string, request: GuestOrderRequest): Observable<GuestOrderStatus[]> {
    return this.http.post<GuestOrderStatus[]>(this.url(token, 'orders'), request);
  }

  request(token: string, type: GuestRequestType): Observable<void> {
    return this.http.post<void>(this.url(token, 'requests'), { type });
  }
}
