import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { USER_ROLES, UserRole } from '../../../core/models';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { DemoService, demoErrorKey } from '../../../core/supabase/demo.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { buildWhatsappUrl } from '../../landing/landing.config';
import { AuthLayout } from '../auth-layout/auth-layout';

const ROLE_ICONS: Readonly<Record<UserRole, IconName>> = {
  owner: 'trending-up',
  admin: 'settings',
  fleet_manager: 'truck',
  dispatcher: 'route',
  finance: 'wallet',
  viewer: 'eye',
};

/** Entry to the public demonstration: choose a role and get a private company with demo data. */
@Component({
  selector: 'app-demo-page',
  imports: [RouterLink, TranslatePipe, Icon, AuthLayout],
  templateUrl: './demo-page.html',
  styleUrl: './demo-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DemoPage {
  private readonly demo = inject(DemoService);
  private readonly errors = inject(ErrorLogService);
  private readonly i18n = inject(TranslationService);

  /** Query param set when a demonstration was deleted after its 24 hours. */
  readonly expired = input<string | undefined>();

  protected readonly roles = USER_ROLES;
  protected readonly icons = ROLE_ICONS;
  protected readonly role = signal<UserRole>('owner');
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly whatsappUrl = computed(() => buildWhatsappUrl(this.i18n.t('auth.demo.whatsappMessage')));

  protected async start(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      await this.demo.start(this.role());
      // A full load: a visitor who comes back with another role must not see cached data.
      location.assign('/dashboard');
    } catch (error) {
      this.errors.report(error, 'demo.start');
      this.errorKey.set(demoErrorKey(error));
      this.busy.set(false);
    }
  }
}
