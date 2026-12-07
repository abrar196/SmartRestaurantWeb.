import { Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { OfflinePack } from '../../../../core/api/api.models';
import { LocalSale } from '../../../../core/offline/offline.service';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';

/**
 * What the printer gets for an offline sale: a kitchen slip (the kitchen screen cannot receive orders while the server is down)
 * and the customer's PROVISIONAL receipt. The official VAT invoice number is issued when the sale reaches the server.
 * Hidden on screen; window.print() shows only this.
 */
@Component({
  selector: 'app-offline-receipt',
  imports: [TakaPipe, DatePipe],
  template: `
    @if (sale(); as s) {
      <div class="print-area offline-print">
        @if (kitchen()) {
          <section class="slip">
            <h2>KITCHEN</h2>
            <p class="big">{{ s.orderType === 'DineIn' ? 'Dine-in' + (s.tableLabel ? ' · Table ' + s.tableLabel : '') : 'Takeaway' }}</p>
            <p>{{ s.provisionalNumber }} · {{ s.occurredAt | date: 'h:mm a' }}</p>
            <ul>
              @for (l of s.lines; track $index) {
                <li><strong>{{ l.quantity }} ×</strong> {{ l.name }} @if (l.note) { <em>— {{ l.note }}</em> }</li>
              }
            </ul>
            @if (s.note) { <p><em>{{ s.note }}</em></p> }
          </section>
          <div class="cut"></div>
        }
        <section class="receipt">
          <h2>{{ pack()?.outletName }}</h2>
          @if (pack()?.outletAddress) { <p>{{ pack()?.outletAddress }}</p> }
          @if (pack()?.outletPhone) { <p>{{ pack()?.outletPhone }}</p> }
          <p class="title">PROVISIONAL RECEIPT</p>
          <p class="small">Recorded offline. The official VAT invoice is issued when the system is back online.</p>
          <p><b>No:</b> {{ s.provisionalNumber }}<br /><b>Date:</b> {{ s.occurredAt | date: 'dd MMM yyyy, h:mm a' }}
            <br /><b>{{ s.orderType === 'DineIn' ? 'Dine-in' + (s.tableLabel ? ', table ' + s.tableLabel : '') : 'Takeaway' }}</b></p>
          <table>
            @for (l of s.lines; track $index) {
              <tr><td>{{ l.quantity }} × {{ l.name }}</td><td class="num">{{ l.quantity * l.unitPrice | taka }}</td></tr>
            }
          </table>
          <table class="totals">
            <tr><td>Subtotal</td><td class="num">{{ s.totals.subtotal | taka }}</td></tr>
            @if (s.totals.serviceCharge) { <tr><td>Service charge {{ s.totals.serviceChargeRate }}%</td><td class="num">{{ s.totals.serviceCharge | taka }}</td></tr> }
            <tr><td>VAT {{ s.totals.vatRate }}%</td><td class="num">{{ s.totals.vat | taka }}</td></tr>
            @if (s.totals.rounding) { <tr><td>Rounding</td><td class="num">{{ s.totals.rounding | taka }}</td></tr> }
            <tr class="grand"><td>Total</td><td class="num">{{ s.totals.total | taka }}</td></tr>
            <tr><td>Cash</td><td class="num">{{ s.tendered | taka }}</td></tr>
            <tr><td>Change</td><td class="num">{{ s.tendered - s.totals.total | taka }}</td></tr>
          </table>
          @if (s.cancelled) { <p class="title">CANCELLED</p> }
          <p class="small">Cashier: {{ s.cashierName }}<br />Keep this receipt. Ask for the VAT invoice with this number.</p>
        </section>
      </div>
    }
  `,
  styles: `
    @media screen { .offline-print { display: none; } }
    .offline-print { font-family: 'Courier New', monospace; font-size: 12px; color: #000; }
    h2 { margin: 0 0 4px; text-align: center; font-size: 15px; }
    p { margin: 2px 0; }
    .big { font-size: 16px; font-weight: 700; text-align: center; }
    .title { margin: 6px 0 2px; text-align: center; font-weight: 700; letter-spacing: 1px; }
    .small { font-size: 10px; text-align: center; }
    ul { list-style: none; padding: 0; margin: 6px 0; font-size: 14px; }
    li { padding: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    td { padding: 1px 0; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .totals { border-top: 1px dashed #000; }
    .grand td { font-weight: 700; font-size: 14px; border-top: 1px dashed #000; }
    .cut { break-after: page; page-break-after: always; border-top: 1px dashed #000; margin: 10px 0; }
  `,
})
export class OfflineReceipt {
  readonly sale = input<LocalSale | null>(null);
  readonly pack = input<OfflinePack | null>(null);
  /** Also print the kitchen slip (first print of a new sale). */
  readonly kitchen = input(true);
}
