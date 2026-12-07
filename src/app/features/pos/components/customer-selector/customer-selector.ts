import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatCheckbox } from '@angular/material/checkbox';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { Customer, DeliveryInfoRequest } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { CustomersApiService } from '../../../../core/api/customers-api.service';
import { AppInput } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';

/**
 * Delivery details. Typing a phone number or name looks up saved customers (when the user may see them);
 * picking one fills the name and phone. The address is always typed, since a customer may order to anywhere.
 */
@Component({
  selector: 'app-customer-selector',
  imports: [FormsModule, MatCheckbox, AppInput],
  template: `
    <div class="delivery">
      <div class="lookup">
        <input appInput placeholder="Phone (01XXXXXXXXX) *" inputmode="tel" autocomplete="off" [ngModel]="store.delivery().contactPhone"
          (ngModelChange)="patch({ contactPhone: $event }); lookup($event)" aria-label="Customer phone" />
        @if (matches().length) {
          <ul class="matches" role="listbox" aria-label="Saved customers">
            @for (c of matches(); track c.customerId) {
              <li>
                <button type="button" role="option" (click)="choose(c)">
                  <strong>{{ c.fullName }}</strong> <span>{{ c.phone }}</span>
                  @if (c.allergyProfile) { <small class="allergy">⚠ {{ c.allergyProfile }}</small> }
                </button>
              </li>
            }
          </ul>
        }
      </div>
      <input appInput placeholder="Customer name *" [ngModel]="store.delivery().contactName"
        (ngModelChange)="patch({ contactName: $event }); lookup($event)" aria-label="Customer name" />
      @if (chosen(); as c) {
        <small class="muted">Saved customer · {{ c.visitCount }} visit(s){{ c.allergyProfile ? ' · allergy: ' + c.allergyProfile : '' }}</small>
      }
      <textarea appInput rows="2" placeholder="Address *" [ngModel]="store.delivery().deliveryAddress"
        (ngModelChange)="patch({ deliveryAddress: $event })" aria-label="Delivery address"></textarea>
      <div class="row">
        <input appInput placeholder="Area" [ngModel]="store.delivery().area" (ngModelChange)="patch({ area: $event })" aria-label="Area" />
        <input appInput placeholder="Landmark" [ngModel]="store.delivery().landmark" (ngModelChange)="patch({ landmark: $event })"
          aria-label="Landmark" />
      </div>
      <label class="check">
        <mat-checkbox [ngModel]="store.delivery().isCashOnDelivery" (ngModelChange)="patch({ isCashOnDelivery: $event })" />
        Cash on delivery
      </label>
    </div>
  `,
  styles: `
    .delivery { display: flex; flex-direction: column; gap: 0.375rem; }
    .row { display: flex; gap: 0.5rem; > input { flex: 1; min-width: 0; } }
    .check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; }
    .lookup { position: relative; input { width: 100%; } }
    .matches {
      position: absolute;
      z-index: 5;
      left: 0;
      right: 0;
      top: calc(100% + 2px);
      list-style: none;
      margin: 0;
      padding: 0.25rem;
      background: var(--app-surface-0);
      border: 1px solid var(--app-surface-200);
      border-radius: 10px;
      box-shadow: var(--app-card-shadow-hover);
      button {
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        align-items: baseline;
        padding: 0.5rem 0.6rem;
        border: 0;
        border-radius: 8px;
        background: none;
        font: inherit;
        text-align: left;
        cursor: pointer;
        &:hover, &:focus-visible { background: var(--app-primary-50); outline: none; }
        span { color: var(--app-text-muted-color); font-size: 0.85rem; }
      }
    }
    .allergy { color: var(--app-red-600); font-weight: 600; }
    .muted { color: var(--app-text-muted-color); font-size: 0.8rem; }
  `,
})
export class CustomerSelector {
  readonly store = inject(PosOrderStore);
  private readonly customers = inject(CustomersApiService);
  private readonly canSearch = inject(AuthService).hasPermission(Permission.CustomerManage);

  private readonly query$ = new Subject<string>();
  readonly matches = signal<Customer[]>([]);
  readonly chosen = signal<Customer | null>(null);

  constructor() {
    this.query$
      .pipe(
        map((q) => q.trim()),
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) =>
          q.length < 3 || !this.canSearch ? of([] as Customer[]) : this.customers.list(q, 1, 6).pipe(map((r) => r.items), catchError(() => of([] as Customer[]))),
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((list) => this.matches.set(list));
  }

  patch(patch: Partial<DeliveryInfoRequest>): void {
    this.store.delivery.update((d) => ({ ...d, ...patch }));
  }

  lookup(q: string): void {
    this.chosen.set(null);
    this.query$.next(q ?? '');
  }

  choose(c: Customer): void {
    this.patch({ contactName: c.fullName, contactPhone: c.phone });
    this.chosen.set(c);
    this.matches.set([]);
  }
}
