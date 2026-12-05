import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { PasswordModule } from 'primeng/password';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';

/** Rough strength for the hint only; the API's Identity rules decide what is accepted. */
export function passwordStrength(p: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (p.length < 8) return { score: 0, label: 'Too short (8+ characters)' };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (p.length >= 12 && kinds >= 3) return { score: 3, label: 'Strong' };
  if (kinds >= 3 || p.length >= 12) return { score: 2, label: 'Good' };
  return { score: 1, label: 'Weak: mix letters, numbers and symbols' };
}

/** My account: who I am and change my own password (every signed-in employee). */
@Component({
  selector: 'app-account-page',
  imports: [FormsModule, ButtonModule, PasswordModule],
  template: `
    <div class="page-head">
      <div><h1>My account</h1><p>{{ user()?.fullName }} · {{ user()?.roleName }}</p></div>
    </div>
    <section class="card box">
      <h3><i class="pi pi-key"></i> Change my password</h3>
      <label>Current password
        <p-password [(ngModel)]="current" [feedback]="false" [toggleMask]="true" inputStyleClass="w-full" styleClass="w-full" autocomplete="current-password" />
      </label>
      <label>New password
        <p-password [ngModel]="next()" (ngModelChange)="next.set($event)" [feedback]="false" [toggleMask]="true" inputStyleClass="w-full" styleClass="w-full" autocomplete="new-password" />
        @if (next()) {
          <span class="meter" [attr.data-s]="strength().score"><span></span><span></span><span></span></span>
          <small>{{ strength().label }}</small>
        }
      </label>
      <label>Type it again
        <p-password [ngModel]="again()" (ngModelChange)="again.set($event)" [feedback]="false" [toggleMask]="true" inputStyleClass="w-full" styleClass="w-full" autocomplete="new-password" />
        @if (again() && again() !== next()) { <small class="err">Does not match.</small> }
      </label>
      <div class="note"><i class="pi pi-info-circle"></i><span>After the change you are signed out everywhere, including other devices, and sign in again with the new password.</span></div>
      <p-button label="Change password" icon="pi pi-check" [disabled]="!valid()" [loading]="saving()" (onClick)="save()" />
    </section>
  `,
  styles: `
    .box { max-width: 460px; padding: 1.2rem; display: flex; flex-direction: column; gap: 0.9rem; }
    h3 { margin: 0; i { color: var(--p-primary-600); margin-right: 0.3rem; } }
    label { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.85rem; font-weight: 600; }
    small { font-weight: 400; color: var(--p-text-muted-color); }
    .err { color: #b91c1c; font-weight: 600; }
    .note { display: flex; gap: 0.5rem; padding: 0.6rem 0.8rem; border-radius: 10px; background: #eff6ff; color: #1e3a8a; font-size: 0.83rem; }
    .meter { display: flex; gap: 4px; span { flex: 1; height: 5px; border-radius: 4px; background: var(--p-surface-200); } }
    .meter[data-s='1'] span:nth-child(1) { background: #d97706; }
    .meter[data-s='2'] span:nth-child(-n + 2) { background: #2563eb; }
    .meter[data-s='3'] span { background: #047857; }
  `,
})
export class AccountPage {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);

  readonly user = this.auth.user;
  current = '';
  readonly next = signal('');
  readonly again = signal('');
  readonly saving = signal(false);
  readonly strength = computed(() => passwordStrength(this.next()));

  valid(): boolean {
    return !!this.current && this.next().length >= 8 && this.next() === this.again() && this.next() !== this.current;
  }

  save(): void {
    if (!this.valid() || this.saving()) return;
    this.saving.set(true);
    this.api
      .changePassword(this.current, this.next())
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.add({ severity: 'success', summary: 'Password changed', detail: 'Please sign in with your new password.', life: 6000 });
          this.auth.logout();
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Not changed', detail: toApiError(e).message, life: 6000 }),
      });
  }
}
