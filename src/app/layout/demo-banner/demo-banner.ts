import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { TranslationService } from '../../core/i18n/translation.service';
import { USER_ROLES, UserRole } from '../../core/models';
import { ErrorLogService } from '../../core/services/error-log.service';
import { PermissionService } from '../../core/services/permission.service';
import { DemoService } from '../../core/supabase/demo.service';
import { SupabaseAuthService } from '../../core/supabase/supabase-auth.service';
import { Icon } from '../../shared/ui/icon/icon';
import { ToastService } from '../../shared/ui/toast/toast.service';

/** Strip above the demonstration: what it is, the role being tried, and the way to a real account. */
@Component({
  selector: 'app-demo-banner',
  imports: [TranslatePipe, Icon],
  templateUrl: './demo-banner.html',
  styleUrl: './demo-banner.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DemoBanner {
  protected readonly demo = inject(DemoService);
  private readonly auth = inject(SupabaseAuthService);
  private readonly permissions = inject(PermissionService);
  private readonly errors = inject(ErrorLogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  protected readonly roles = USER_ROLES;
  protected readonly role = this.permissions.role;
  protected readonly busy = signal(false);

  protected async switchRole(select: HTMLSelectElement): Promise<void> {
    this.busy.set(true);
    try {
      await this.demo.switchRole(select.value as UserRole);
      // Like signing in as somebody else: nothing of the previous role stays in memory.
      location.assign('/dashboard');
    } catch (error) {
      this.errors.report(error, 'demo.switchRole');
      this.toast.error(this.i18n.t('auth.demo.banner.switchFailed'));
      select.value = this.role() ?? 'owner';
      this.busy.set(false);
    }
  }

  protected register(): void {
    void this.auth.signOut('/register');
  }
}
