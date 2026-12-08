import { Component, effect, inject, input, output, signal } from '@angular/core';
import { QRCodeComponent } from 'angularx-qrcode';
import { TableQr } from '../../core/api/api.models';
import { FloorApiService } from '../../core/api/floor-api.service';
import { BRAND } from '../../core/brand';
import { toApiError } from '../../core/http/api-error';
import { AppButton, AppDialog, ToastService } from '../../shared/ui';

/**
 * Printable QR card for one table (guest QR ordering). Guests scan it to open /t/{token} on their phone.
 * "New QR code" replaces the token, so codes already printed for this table stop working.
 */
@Component({
  selector: 'app-table-qr-dialog',
  imports: [QRCodeComponent, AppButton, AppDialog],
  template: `
    <app-dialog [header]="'QR code · Table ' + (tableNumber() ?? '')" [visible]="tableId() !== null"
      (visibleChange)="!$event && closed.emit()" width="380px">
      @if (qr(); as q) {
        <div class="card print-area">
          <img [src]="brand.logo" alt="" width="56" height="56" />
          <strong class="font-display">{{ brand.name }}</strong>
          <qrcode [qrdata]="link(q)" [width]="220" [margin]="1" errorCorrectionLevel="M" colorDark="#0c2418ff" />
          <p class="table">Table {{ q.tableNumber }}</p>
          <p class="hint">Scan to see the menu and order<br /><span class="bn">মেনু দেখতে ও অর্ডার করতে স্ক্যান করুন</span></p>
        </div>
        <p class="link">{{ link(q) }}</p>
        @if (onLocalhost) {
          <p class="warn">
            <i class="mi mi-warning"></i> This link uses <b>localhost</b>, which a phone cannot open. Open this website with your
            computer's network address (for example http://192.168.0.10:4200) and show the QR code again before printing.
          </p>
        }
      } @else if (error()) {
        <p class="warn">{{ error() }}</p>
      } @else {
        <p class="muted"><i class="mi mi-progress_activity mi-spin"></i> Loading…</p>
      }
      <ng-template #footer>
        <app-button label="New QR code" severity="danger" [text]="true" [disabled]="!qr() || busy()" (clicked)="regenerate()" />
        <app-button label="Print" icon="mi mi-print" [disabled]="!qr()" (clicked)="print()" />
      </ng-template>
    </app-dialog>
  `,
  styles: `
    .card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.35rem;
      padding: 1.25rem 1rem 1rem;
      border: 2px solid var(--app-gold);
      border-radius: 18px;
      background: #fffdf8;
      text-align: center;
      color: #0c2418;

      img { width: 56px; height: 56px; }
      strong { font-size: 1.25rem; }
      .table { margin: 0.25rem 0 0; font-size: 1.6rem; font-weight: 800; letter-spacing: 0.02em; }
      .hint { margin: 0; font-size: 0.85rem; color: #4a3510; line-height: 1.5; }
    }
    .link { margin: 0.6rem 0 0; font-size: 0.72rem; word-break: break-all; color: var(--app-text-muted-color); text-align: center; }
    .warn { margin: 0.6rem 0 0; padding: 0.6rem 0.75rem; border-radius: 10px; font-size: 0.8rem; color: #7c2d12; background: #ffedd5; }
    .muted { text-align: center; color: var(--app-text-muted-color); }
  `,
})
export class TableQrDialog {
  private readonly api = inject(FloorApiService);
  private readonly toast = inject(ToastService);
  protected readonly brand = BRAND;
  protected readonly onLocalhost = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);

  /** Table to show; null closes the dialog. */
  readonly tableId = input<number | null>(null);
  readonly tableNumber = input<string | null>(null);
  readonly closed = output<void>();

  readonly qr = signal<TableQr | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  constructor() {
    effect(() => {
      const id = this.tableId();
      this.qr.set(null);
      this.error.set(null);
      if (id === null) return;
      this.api.getTableQr(id).subscribe({
        next: (q) => this.qr.set(q),
        error: (err) => this.error.set(toApiError(err).message),
      });
    });
  }

  link(q: TableQr): string {
    return `${location.origin}/t/${q.token}`;
  }

  regenerate(): void {
    const q = this.qr();
    if (!q || this.busy()) return;
    if (!confirm(`Make a new QR code for table ${q.tableNumber}? Any QR code already printed for this table will stop working.`)) return;
    this.busy.set(true);
    this.api.regenerateTableQr(q.restaurantTableId).subscribe({
      next: (fresh) => {
        this.qr.set(fresh);
        this.busy.set(false);
        this.toast.add({ severity: 'success', summary: 'New QR code', detail: `Print it and replace the old card on table ${fresh.tableNumber}.`, life: 5000 });
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not complete', detail: toApiError(err).message, life: 6000 });
      },
    });
  }

  print(): void {
    window.print();
  }
}
