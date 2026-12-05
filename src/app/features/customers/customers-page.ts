import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DrawerModule } from 'primeng/drawer';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { Subscription, debounceTime, distinctUntilChanged, finalize, skip } from 'rxjs';
import { Customer, CustomerRequest, Reservation } from '../../core/api/api.models';
import { CustomersApiService } from '../../core/api/customers-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { BD_MOBILE, wallClockLabel } from '../../core/time/business-time';

const PAGE_SIZE = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface CustomerForm {
  fullName: string;
  phone: string;
  email: string;
  allergyProfile: string;
}

/** Customer directory: phone-first search, profile, allergy notes, visit count, booking history, book a table. */
@Component({
  selector: 'app-customers-page',
  imports: [NgTemplateOutlet, FormsModule, ButtonModule, DialogModule, DrawerModule, IconFieldModule, InputIconModule, InputTextModule, TextareaModule, TooltipModule],
  templateUrl: './customers-page.html',
  styleUrl: './customers-page.scss',
})
export class CustomersPage {
  private readonly api = inject(CustomersApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly canSeeBookings = this.auth.hasPermission(Permission.ReservationManage);

  readonly search = signal('');
  readonly customers = signal<Customer[]>([]);
  readonly total = signal(0);
  private page = 1;
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  private listSub?: Subscription;

  readonly hasMore = computed(() => this.customers().length < this.total());
  readonly withAllergy = computed(() => this.customers().filter((c) => !!c.allergyProfile).length);

  constructor() {
    toObservable(this.search)
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.reload());
    this.reload();
  }

  // ----- List -----
  reload(): void {
    this.page = 1;
    this.fetch(false);
  }

  loadMore(): void {
    if (this.loading() || !this.hasMore()) return;
    this.page++;
    this.fetch(true);
  }

  private fetch(append: boolean): void {
    this.listSub?.unsubscribe();
    this.loading.set(true);
    this.listSub = this.api
      .list(this.search(), this.page, PAGE_SIZE)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (r) => {
          this.customers.update((cur) => (append ? [...cur, ...r.items] : r.items));
          this.total.set(r.totalCount);
          this.loaded.set(true);
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Could not load customers', detail: toApiError(err).message, life: 6000 }),
      });
  }

  // ----- Display helpers -----
  initials(c: Customer): string {
    return c.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  }

  avatarHue(c: Customer): number {
    return (c.customerId * 67) % 360;
  }

  /** 01712345678 → 01712-345678 */
  prettyPhone(p: string): string {
    const d = p.replace(/\D/g, '').replace(/^88/, '');
    return d.length === 11 ? `${d.slice(0, 5)}-${d.slice(5)}` : p;
  }

  visitLabel(n: number): string {
    return n === 0 ? 'No visits yet' : n === 1 ? '1 visit' : `${n} visits`;
  }

  // ----- Profile drawer -----
  readonly selected = signal<Customer | null>(null);
  readonly editing = signal(false);
  readonly history = signal<Reservation[] | null>(null);
  readonly historyError = signal(false);
  form: CustomerForm = this.blank();

  open(c: Customer): void {
    this.selected.set(c);
    this.editing.set(false);
    this.history.set(null);
    this.historyError.set(false);
    if (this.canSeeBookings) {
      this.api.recentReservations(c.phone).subscribe({
        next: (h) => {
          if (this.selected()?.customerId === c.customerId) this.history.set(h);
        },
        error: () => this.historyError.set(true),
      });
    }
  }

  close(): void {
    this.selected.set(null);
  }

  startEdit(): void {
    const c = this.selected();
    if (!c) return;
    this.form = { fullName: c.fullName, phone: c.phone, email: c.email ?? '', allergyProfile: c.allergyProfile ?? '' };
    this.editing.set(true);
  }

  saveEdit(): void {
    const c = this.selected();
    if (!c || !this.formValid()) return;
    this.busy.set(true);
    this.api
      .update(c.customerId, this.body())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (saved) => {
          this.selected.set(saved);
          this.customers.update((list) => list.map((x) => (x.customerId === saved.customerId ? saved : x)));
          this.editing.set(false);
          this.toast.add({ severity: 'success', summary: 'Saved', detail: `${saved.fullName} updated.`, life: 3000 });
        },
        error: (err) => this.fail(err),
      });
  }

  bookTable(c: Customer): void {
    void this.router.navigate(['/reservations'], { queryParams: { customerId: c.customerId, name: c.fullName, phone: c.phone } });
  }

  bookingWhen(r: Reservation): string {
    const d = new Date(`${r.reserveTime.slice(0, 10)}T12:00:00Z`);
    return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ${wallClockLabel(r.reserveTime)}`;
  }

  // ----- New customer -----
  readonly createOpen = signal(false);
  /** Set when the API says the phone is already used. */
  readonly duplicatePhone = signal<string | null>(null);

  openCreate(): void {
    const q = this.search().trim();
    const looksLikePhone = /^[+\d\s-]{6,}$/.test(q);
    this.form = { ...this.blank(), phone: looksLikePhone ? q : '', fullName: looksLikePhone ? '' : q };
    this.duplicatePhone.set(null);
    this.createOpen.set(true);
  }

  saveCreate(): void {
    if (!this.formValid()) return;
    this.busy.set(true);
    this.api
      .create(this.body())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (c) => {
          this.createOpen.set(false);
          this.toast.add({ severity: 'success', summary: 'Customer added', detail: c.fullName, life: 3000 });
          this.customers.update((list) => [c, ...list.filter((x) => x.customerId !== c.customerId)]);
          this.total.update((t) => t + 1);
          this.open(c);
        },
        error: (err) => this.fail(err),
      });
  }

  /** Jump to the customer who already has this phone. */
  findDuplicate(): void {
    const phone = this.duplicatePhone();
    this.createOpen.set(false);
    if (phone) this.search.set(phone);
  }

  // ----- Form helpers -----
  private blank(): CustomerForm {
    return { fullName: '', phone: '', email: '', allergyProfile: '' };
  }

  cleanPhone(): string {
    return this.form.phone.replace(/[\s-]/g, '');
  }

  phoneValid(): boolean {
    return BD_MOBILE.test(this.cleanPhone());
  }

  emailValid(): boolean {
    return !this.form.email.trim() || EMAIL.test(this.form.email.trim());
  }

  formValid(): boolean {
    return !!this.form.fullName.trim() && this.phoneValid() && this.emailValid();
  }

  private body(): CustomerRequest {
    return {
      fullName: this.form.fullName.trim(),
      phone: this.cleanPhone(),
      email: this.form.email.trim() || null,
      allergyProfile: this.form.allergyProfile.trim() || null,
    };
  }

  private fail(err: unknown): void {
    const e = toApiError(err);
    if (e.code === 'customer_exists') this.duplicatePhone.set(this.cleanPhone());
    this.toast.add({ severity: 'error', summary: 'Could not save', detail: e.message, life: 6000 });
  }
}
