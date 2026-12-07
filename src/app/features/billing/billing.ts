import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { debounceTime } from 'rxjs';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { BankOffer, BillStatus, GuestSession, Payment, PaymentMethod } from '../../core/api/api.models';
import { BillingApiService } from '../../core/api/billing-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ClockService } from '../../core/live/clock.service';
import { LiveHubService } from '../../core/live/live-hub.service';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { BillingStore, WALLETS } from './billing.store';
import { AppButton, AppDialog, AppInput, AppNumber, AppTag } from '../../shared/ui';
import { MatTooltip } from '@angular/material/tooltip';
import { BRAND } from '../../core/brand';

type Severity = 'success' | 'info' | 'warn' | 'danger' | 'secondary';

interface MethodTile {
  method: PaymentMethod;
  label: string;
  color: string;
  icon: string;
}

/** Bills & payments: pick a table → create bill → discount/offer → take one or more payments → close the table. */
@Component({
  selector: 'app-billing',
  imports: [FormsModule, AppButton, AppDialog, AppNumber, AppInput, MatButtonToggleGroup, MatButtonToggle, AppTag, MatTooltip, LiveIndicator, DhakaPipe, TakaPipe],
  providers: [BillingStore],
  templateUrl: './billing.html',
  styleUrl: './billing.scss',
})
export class Billing {
  protected readonly brand = BRAND;
  readonly store = inject(BillingStore);
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  readonly clock = inject(ClockService);

  constructor() {
    // Opened from the POS "Bill & pay" button: /bills?session=123 selects that table or takeaway.
    const session = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('session'));
    if (Number.isInteger(session) && session > 0) this.store.selectSession(session);
    // Payments, orders and table changes elsewhere refresh this page at once (polling stays as the fallback).
    inject(LiveHubService)
      .on('payments', 'orders', 'floor')
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => this.store.refresh());
  }

  readonly can = {
    create: this.auth.hasPermission(Permission.BillCreate),
    discount: this.auth.hasPermission(Permission.BillDiscount),
    void: this.auth.hasPermission(Permission.BillVoid),
    pay: this.auth.hasPermission(Permission.PaymentTake),
    refund: this.auth.hasPermission(Permission.PaymentRefund),
    close: this.auth.hasPermission(Permission.SessionManage),
  };

  readonly tab = signal<'tables' | 'bills'>('tables');
  readonly tabOptions = [
    { label: 'Open tables', value: 'tables' },
    { label: "Today's bills", value: 'bills' },
  ];
  readonly search = signal('');

  readonly methods: MethodTile[] = [
    { method: 'Cash', label: 'Cash', color: '#059669', icon: 'mi mi-payments' },
    { method: 'Bkash', label: 'bKash', color: '#e2136e', icon: 'mi mi-smartphone' },
    { method: 'Nagad', label: 'Nagad', color: '#f7941d', icon: 'mi mi-smartphone' },
    { method: 'Card', label: 'Card', color: '#2563eb', icon: 'mi mi-credit_card' },
    { method: 'Rocket', label: 'Rocket', color: '#8c3494', icon: 'mi mi-smartphone' },
    { method: 'Upay', label: 'Upay', color: '#0ea5e9', icon: 'mi mi-smartphone' },
    { method: 'DeliveryApp', label: 'Delivery app', color: '#d70f64', icon: 'mi mi-delivery_dining' },
  ];
  /** "Delivery app" is offered only on a Foodpanda / Pathao order's bill (the server refuses it elsewhere). */
  readonly appOrder = computed(() => this.store.selectedSession()?.deliveryApp ?? null);
  readonly methodTiles = computed(() => this.methods.filter((m) => m.method !== 'DeliveryApp' || this.appOrder() !== null));

  readonly sessionList = computed(() => [...this.store.sessions()].sort((a, b) => a.seatedAt.localeCompare(b.seatedAt)));
  readonly billList = computed(() => {
    const q = this.search().trim().toLowerCase();
    return [...this.store.todayBills()]
      .filter((b) => !q || b.invoiceNumber.toLowerCase().includes(q) || (b.tableNumbers ?? '').toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });

  readonly isWallet = computed(() => WALLETS.includes(this.store.form().method));
  /** Quick cash buttons: exact amount, then the next round notes above it. */
  readonly quickCash = computed(() => {
    const due = this.store.bill()?.balanceDue ?? 0;
    if (due <= 0) return [];
    const notes = [100, 500, 1000];
    const out = new Set<number>([Math.ceil(due)]);
    for (const n of notes) out.add(Math.ceil(due / n) * n);
    return [...out].sort((a, b) => a - b).slice(0, 4);
  });

  // ----- Dialogs -----
  readonly dialog = signal<'discount' | 'offer' | 'void' | 'refund' | null>(null);
  readonly discountOptions = [
    { label: 'Percent %', value: 'percent' },
    { label: 'Amount ৳', value: 'amount' },
  ];
  discountMode: 'percent' | 'amount' = 'percent';
  discountValue: number | null = null;
  reason = '';
  readonly offers = signal<BankOffer[]>([]);
  refundPayment: Payment | null = null;
  refundAmount: number | null = null;

  openDialog(kind: 'discount' | 'offer' | 'void'): void {
    this.reason = '';
    this.discountValue = null;
    this.dialog.set(kind);
    if (kind === 'offer') this.api.applicableBankOffers().subscribe({ next: (o) => this.offers.set(o), error: () => this.offers.set([]) });
  }

  openRefund(p: Payment): void {
    this.refundPayment = p;
    this.refundAmount = p.amount;
    this.reason = '';
    this.dialog.set('refund');
  }

  confirmDiscount(): void {
    if (!this.discountValue || !this.reason.trim()) return;
    this.store.applyDiscount(
      this.discountMode === 'percent' ? this.discountValue : null,
      this.discountMode === 'amount' ? this.discountValue : null,
      this.reason.trim(),
    );
    this.dialog.set(null);
  }

  confirmOffer(offer: BankOffer): void {
    this.store.applyBankOffer(offer.bankOfferId);
    this.dialog.set(null);
  }

  confirmVoid(): void {
    if (!this.reason.trim()) return;
    this.store.voidBill(this.reason.trim());
    this.dialog.set(null);
  }

  confirmRefund(): void {
    if (!this.refundPayment || !this.refundAmount || !this.reason.trim()) return;
    this.store.refund(this.refundPayment, this.refundAmount, this.reason.trim());
    this.dialog.set(null);
  }

  // ----- View helpers -----
  label(s: GuestSession): string {
    if (s.deliveryApp) return `${s.deliveryApp.platformName} #${s.deliveryApp.platformOrderCode}`;
    const tables = s.tables.filter((t) => t.releasedAt === null);
    return tables.length ? `Table ${tables.map((t) => t.tableNumber).join(', ')}` : `Takeaway #${s.guestSessionId}`;
  }

  statusSeverity(s: BillStatus): Severity {
    switch (s) {
      case 'Open': return 'warn';
      case 'PartiallyPaid': return 'info';
      case 'Paid': return 'success';
      case 'Void': return 'danger';
    }
  }

  statusLabel(s: BillStatus): string {
    return s === 'PartiallyPaid' ? 'Part paid' : s;
  }

  methodLabel(m: PaymentMethod): string {
    return this.methods.find((x) => x.method === m)?.label ?? (m === 'OnlineGateway' ? 'Online' : m === 'RoomCharge' ? 'Room charge' : m);
  }

  methodColor(m: PaymentMethod): string {
    return this.methods.find((x) => x.method === m)?.color ?? '#64748b';
  }

  print(): void {
    window.print();
  }
}
