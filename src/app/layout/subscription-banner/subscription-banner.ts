import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FORMAT_PIPES } from '../../core/formatting/format.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PermissionService } from '../../core/services/permission.service';
import { SubscriptionService } from '../../core/services/subscription.service';
import { Icon } from '../../shared/ui/icon/icon';

type BannerKind = 'expired' | 'cancelled' | 'trialEnding' | 'periodEnding' | 'trialEndsToday' | 'periodEndsToday';

/** Strip under the top bar: the company is read-only, or its trial / paid period is about to end. */
@Component({
  selector: 'app-subscription-banner',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, Icon],
  templateUrl: './subscription-banner.html',
  styleUrl: './subscription-banner.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubscriptionBanner {
  protected readonly subscription = inject(SubscriptionService);
  private readonly permissions = inject(PermissionService);

  protected readonly kind = computed<BannerKind | null>(() => {
    const overview = this.subscription.overview();
    if (!overview) return null;
    if (this.subscription.readOnly()) return overview.status === 'cancelled' ? 'cancelled' : 'expired';
    if (!this.subscription.endingSoon()) return null;
    const today = this.subscription.daysLeft() === 0;
    if (overview.status === 'trial') return today ? 'trialEndsToday' : 'trialEnding';
    return today ? 'periodEndsToday' : 'periodEnding';
  });
  protected readonly readOnly = this.subscription.readOnly;
  /** Only who manages the company is sent to the subscription screen. */
  protected readonly canManage = computed(() => this.permissions.can('settings.manage'));
}
