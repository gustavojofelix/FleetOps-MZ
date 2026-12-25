import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { SupabaseAuthService } from '../../../core/supabase/supabase-auth.service';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { Icon } from '../../../shared/ui/icon/icon';
import { buildWhatsappUrl } from '../../landing/landing.config';
import { authErrorKey } from '../auth-errors';
import { AuthLayout } from '../auth-layout/auth-layout';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, FieldError, Icon, AuthLayout],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(SupabaseAuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly i18n = inject(TranslationService);

  /** Query params: where to go after signing in, and an error raised by a guard. */
  readonly returnUrl = input<string | undefined>();
  readonly error = input<string | undefined>();

  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  /** Password recovery is by hand until the project can send e-mail. */
  protected readonly recovering = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly visibleError = computed(() => this.errorKey() ?? (this.error() === 'membership' ? 'auth.errors.membership' : null));
  protected readonly recoveryUrl = computed(() => buildWhatsappUrl(this.i18n.t('auth.login.forgotMessage')));

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      await this.auth.signIn(email.trim(), password);
      await this.router.navigateByUrl(this.safeReturnUrl());
    } catch (error) {
      this.errorKey.set(authErrorKey(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** Only same-app paths are accepted, so a crafted link cannot redirect elsewhere. */
  private safeReturnUrl(): string {
    const url = this.returnUrl();
    return url && url.startsWith('/') && !url.startsWith('//') ? url : '/dashboard';
  }
}
