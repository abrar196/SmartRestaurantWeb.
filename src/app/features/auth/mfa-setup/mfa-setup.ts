import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { QRCodeComponent } from 'angularx-qrcode';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputOtpModule } from 'primeng/inputotp';
import { MessageModule } from 'primeng/message';
import { MfaSetupResponse } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { toApiError } from '../../../core/http/api-error';

/**
 * First-time two-step setup for SuperAdmin / Manager accounts.
 * Flow: POST mfa/setup (get key) -> user scans QR -> POST mfa/enable (first code) -> show recovery codes -> sign in.
 */
@Component({
  selector: 'app-mfa-setup',
  imports: [ReactiveFormsModule, QRCodeComponent, ButtonModule, CardModule, InputOtpModule, MessageModule],
  templateUrl: './mfa-setup.html',
  styleUrl: './mfa-setup.scss',
})
export class MfaSetup implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  readonly setup = signal<MfaSetupResponse | null>(null);
  readonly recoveryCodes = signal<string[] | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(6)]],
  });

  ngOnInit(): void {
    const creds = this.auth.pendingMfaEnrollment;
    if (!creds) {
      // Credentials are kept in memory only, so a reload lands here: start again from login.
      void this.router.navigate(['/login']);
      return;
    }
    this.loading.set(true);
    this.auth.setupMfa(creds).subscribe({
      next: (r) => {
        this.setup.set(r);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(toApiError(err).message);
      },
    });
  }

  enable(): void {
    const creds = this.auth.pendingMfaEnrollment;
    if (!creds || this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    this.auth.enableMfa({ ...creds, code: this.form.getRawValue().code }).subscribe({
      next: (r) => {
        this.loading.set(false);
        this.recoveryCodes.set(r.recoveryCodes);
      },
      error: (err) => {
        this.loading.set(false);
        this.form.reset();
        this.error.set(toApiError(err).message);
      },
    });
  }

  async copyCodes(): Promise<void> {
    const codes = this.recoveryCodes();
    if (codes) await navigator.clipboard.writeText(codes.join('\n'));
  }

  finish(): void {
    this.auth.pendingMfaEnrollment = null;
    void this.router.navigate(['/login']);
  }
}
