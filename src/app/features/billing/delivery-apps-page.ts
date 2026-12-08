import { RetryKey } from '../../core/http/retry-key';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCheckbox } from '@angular/material/checkbox';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import {
  DeliveryAppOrder,
  DeliveryAppOrderState,
  DeliveryAppSummary,
  DeliveryAppsStatus,
  DeliveryPayout,
  DeliveryPayoutPreview,
  DeliveryPlatform,
  SaveDeliveryPlatformRequest,
} from '../../core/api/api.models';
import { DeliveryAppsApiService } from '../../core/api/delivery-apps-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { addDays, dhakaBusinessDate } from '../../core/time/business-time';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppMessage, AppNumber, AppSelect, AppTag, ToastService } from '../../shared/ui';

type Severity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

interface PayoutForm {
  platformId: number;
  from: string;
  to: string;
  receivedOn: string;
  amount: number | null;
  reference: string;
  note: string;
}

const emptyApp = (): SaveDeliveryPlatformRequest => ({
  name: '',
  priceMarkupPercent: 0,
  roundPricesToWholeTaka: false,
  commissionPercent: 0,
  commissionBase: 'FoodValue',
  fixedFeePerOrder: 0,
  isActive: true,
});

/**
 * Foodpanda / Pathao Food: what each app sold and still owes for a period, the app orders, payouts received
 * (matched against sales less commission and fees), and each app's terms. Sections show by permission.
 */
@Component({
  selector: 'app-delivery-apps-page',
  imports: [FormsModule, MatCheckbox, RouterLink, DhakaPipe, TakaPipe, AppButton, AppDialog, AppInput, AppMessage, AppNumber, AppSelect, AppTag],
  templateUrl: './delivery-apps-page.html',
  styleUrl: './delivery-apps-page.scss',
})
export class DeliveryAppsPage {
  /** Retrying the same payout after a timeout returns the recorded one instead of an error. */
  private readonly payoutKey = new RetryKey();
  private readonly api = inject(DeliveryAppsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly can = {
    setup: this.auth.hasPermission(Permission.SettingsManage),
    payout: this.auth.hasPermission(Permission.CashClose),
    view: this.auth.hasAnyPermission([Permission.CashClose, Permission.CashCloseView, Permission.ReportView]),
  };

  readonly from = signal(addDays(dhakaBusinessDate(), -6));
  readonly to = signal(dhakaBusinessDate());
  readonly platformFilter = signal<number | null>(null);

  readonly apps = signal<DeliveryPlatform[]>([]);
  readonly summary = signal<DeliveryAppSummary[]>([]);
  readonly orders = signal<DeliveryAppOrder[]>([]);
  readonly ordersTotal = signal(0);
  readonly payouts = signal<DeliveryPayout[]>([]);
  readonly enabled = signal<boolean | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly appOptions = computed(() => [{ label: 'All apps', value: null as number | null }, ...this.apps().map((a) => ({ label: a.name, value: a.deliveryPlatformId as number | null }))]);
  readonly totals = computed(() => {
    const s = this.summary();
    return {
      orders: s.reduce((t, x) => t + x.orders, 0),
      gross: s.reduce((t, x) => t + x.gross, 0),
      kept: s.reduce((t, x) => t + x.commission + x.fees, 0),
      owed: s.reduce((t, x) => t + x.owed, 0),
    };
  });

  // App terms dialog
  readonly appDialog = signal<{ id: number | null } | null>(null);
  appForm: SaveDeliveryPlatformRequest = emptyApp();
  readonly baseOptions = [
    { label: 'Food value (before VAT)', value: 'FoodValue' },
    { label: 'Whole bill (with VAT)', value: 'BillTotal' },
  ];

  // Payout dialog
  readonly payoutDialog = signal(false);
  payoutForm: PayoutForm = this.emptyPayout();
  readonly preview = signal<DeliveryPayoutPreview | null>(null);
  readonly previewError = signal<string | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    if (!this.from() || !this.to()) return;
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      apps: this.api.platforms(),
      status: this.api.status().pipe(catchError(() => of<DeliveryAppsStatus | null>(null))),
      summary: this.can.view ? this.api.summary(this.from(), this.to()) : of([] as DeliveryAppSummary[]),
      orders: this.can.view
        ? this.api.orders({ from: this.from(), to: this.to(), deliveryPlatformId: this.platformFilter() ?? undefined, pageSize: 200 })
        : of(null),
      payouts: this.can.view ? this.api.payouts() : of([] as DeliveryPayout[]),
    }).subscribe({
      next: (r) => {
        this.apps.set(r.apps);
        this.enabled.set(r.status ? r.status.enabled : null);
        this.summary.set(r.summary);
        this.orders.set(r.orders?.items ?? []);
        this.ordersTotal.set(r.orders?.totalCount ?? 0);
        this.payouts.set(r.payouts);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(toApiError(err).message);
        this.loading.set(false);
      },
    });
  }

  stateLabel(s: DeliveryAppOrderState): string {
    return s === 'Open' ? 'Not paid' : s === 'Paid' ? 'App owes' : s === 'PaidOut' ? 'Paid out' : 'Cancelled';
  }

  stateSeverity(s: DeliveryAppOrderState): Severity {
    return s === 'Open' ? 'warn' : s === 'Paid' ? 'info' : s === 'PaidOut' ? 'success' : 'secondary';
  }

  // ----- App terms -----
  editApp(app: DeliveryPlatform | null): void {
    this.appForm = app ? { ...app } : emptyApp();
    this.appDialog.set({ id: app?.deliveryPlatformId ?? null });
  }

  saveApp(): void {
    const d = this.appDialog();
    if (!d || !this.appForm.name.trim() || this.busy()) return;
    const request: SaveDeliveryPlatformRequest = {
      ...this.appForm,
      name: this.appForm.name.trim(),
      priceMarkupPercent: this.appForm.priceMarkupPercent ?? 0,
      commissionPercent: this.appForm.commissionPercent ?? 0,
      fixedFeePerOrder: this.appForm.fixedFeePerOrder ?? 0,
    };
    this.busy.set(true);
    (d.id === null ? this.api.createPlatform(request) : this.api.updatePlatform(d.id, request)).subscribe({
      next: (a) => {
        this.busy.set(false);
        this.appDialog.set(null);
        this.toast.add({ severity: 'success', summary: 'Saved', detail: `${a.name} saved. New orders use these terms; earlier orders keep theirs.`, life: 4000 });
        this.load();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: toApiError(err).message, life: 6000 });
      },
    });
  }

  // ----- Payouts -----
  private emptyPayout(): PayoutForm {
    return { platformId: 0, from: addDays(dhakaBusinessDate(), -7), to: addDays(dhakaBusinessDate(), -1), receivedOn: dhakaBusinessDate(), amount: null, reference: '', note: '' };
  }

  openPayout(platformId?: number): void {
    this.payoutForm = { ...this.emptyPayout(), platformId: platformId ?? this.apps()[0]?.deliveryPlatformId ?? 0 };
    this.payoutDialog.set(true);
    this.loadPreview();
  }

  loadPreview(): void {
    const f = this.payoutForm;
    this.preview.set(null);
    this.previewError.set(null);
    if (!f.platformId || !f.from || !f.to) return;
    this.api.previewPayout(f.platformId, f.from, f.to).subscribe({
      next: (p) => this.preview.set(p),
      error: (err) => this.previewError.set(toApiError(err).message),
    });
  }

  difference(): number | null {
    const p = this.preview();
    const amount = this.payoutForm.amount;
    return p && amount !== null && amount !== undefined ? Math.round((amount - p.expected) * 100) / 100 : null;
  }

  recordPayout(): void {
    const f = this.payoutForm;
    if (!f.platformId || f.amount === null || f.amount < 0 || !this.preview()?.orderCount || this.busy()) return;
    this.busy.set(true);
    const request = {
      deliveryPlatformId: f.platformId,
      periodFrom: f.from,
      periodTo: f.to,
      receivedOn: f.receivedOn,
      amountReceived: f.amount,
      reference: f.reference.trim() || null,
      note: f.note.trim() || null,
    };
    this.api
      .recordPayout({ ...request, idempotencyKey: this.payoutKey.for(request) })
      .subscribe({
        next: (p) => {
          this.payoutKey.done();
          this.busy.set(false);
          this.payoutDialog.set(false);
          const msg = p.difference === 0 ? 'It matches the expected amount.' : `It differs from the expected amount by ${p.difference.toFixed(2)} taka; a manager alert was raised.`;
          this.toast.add({ severity: p.difference === 0 ? 'success' : 'warn', summary: 'Payout recorded', detail: `${p.platformName}: ${p.orderCount} order(s). ${msg}`, life: 6000 });
          this.load();
        },
        error: (err) => {
          this.busy.set(false);
          this.toast.add({ severity: 'error', summary: 'Could not record', detail: toApiError(err).message, life: 6000 });
        },
      });
  }
}
