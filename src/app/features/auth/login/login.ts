import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { BRAND } from '../../../core/brand';
import { toApiError } from '../../../core/http/api-error';
import { AppButton, AppInput, AppMessage, AppPassword } from '../../../shared/ui';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, AppButton, AppInput, AppPassword, AppMessage],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly brand = BRAND;
  protected readonly year = new Date().getFullYear();

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  /** True after the API answered `mfa_required`: ask for the authenticator code. */
  readonly needCode = signal(false);
  readonly useRecoveryCode = signal(false);
  readonly sessionExpired = this.route.snapshot.queryParamMap.has('expired');

  readonly form = this.fb.nonNullable.group({
    userName: ['', [Validators.required, Validators.maxLength(100)]],
    password: ['', [Validators.required, Validators.maxLength(100)]],
    mfaCode: ['', [Validators.maxLength(30)]],
  });

  submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    const { userName, password, mfaCode } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set(null);

    this.auth.login({ userName: userName.trim(), password, mfaCode: this.needCode() ? mfaCode.trim() : null }).subscribe({
      next: () => {
        void this.router.navigateByUrl(safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')));
      },
      error: (err) => {
        this.loading.set(false);
        const e = toApiError(err);
        switch (e.code) {
          case 'mfa_required':
            this.needCode.set(true);
            break;
          case 'mfa_invalid':
            this.form.controls.mfaCode.reset('');
            this.error.set(e.message);
            break;
          case 'mfa_enrollment_required':
            this.auth.pendingMfaEnrollment = { userName: userName.trim(), password };
            void this.router.navigate(['/mfa-setup']);
            break;
          default:
            this.error.set(e.message);
        }
      },
    });
  }

  toggleRecovery(): void {
    this.useRecoveryCode.update((v) => !v);
    this.form.controls.mfaCode.reset('');
  }

  backToPassword(): void {
    this.needCode.set(false);
    this.useRecoveryCode.set(false);
    this.error.set(null);
    this.form.controls.mfaCode.reset('');
  }
}

/**
 * Only a path inside this app is accepted after sign-in. Anything else (a full URL, a protocol-relative "//host",
 * a backslash trick or the login page itself) goes to the home page, so a crafted link cannot send a user elsewhere.
 */
export function safeReturnUrl(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\u0000-\u001f]/.test(raw)) return '/';
  if (raw === '/login' || raw.startsWith('/login?') || raw.startsWith('/login/')) return '/';
  return raw;
}
