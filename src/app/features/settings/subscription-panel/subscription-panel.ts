import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { createQuery } from '../../../core/data-access/query';
import { SubscriptionRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { SubscriptionStatus } from '../../../core/models';
import { PermissionService } from '../../../core/services/permission.service';
import { SubscriptionService } from '../../../core/services/subscription.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { SettingsScope } from '../settings-scope/settings-scope';

const STATUS_BADGES: Readonly<Record<SubscriptionStatus, string>> = {
  trial: 'badge--accent',
  active: 'badge--success',
  expired: 'badge--danger',
  cancelled: 'badge--danger',
};

/**
 * The company's plan, how much of it is used, until when it is valid and the payments recorded.
 * Read-only: plans are activated by the FleetOps team after a payment.
 */
@Component({
  selector: 'app-subscription-panel',
  imports: [TranslatePipe, ...FORMAT_PIPES, Icon, SettingsScope, EmptyState],
  templateUrl: './subscription-panel.html',
  styleUrl: './subscription-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubscriptionPanel {
  private readonly repository = inject(SubscriptionRepository);
  private readonly permissions = inject(PermissionService);
  protected readonly subscription = inject(SubscriptionService);

  protected readonly badges = STATUS_BADGES;
  /** Payments are shown to who the database shows them to (owner, admin, finance). */
  protected readonly canSeePayments = computed(() => this.permissions.roleAllows('settings.manage') || this.permissions.roleAllows('costs.approve'));

  protected readonly query = createQuery(
    () => this.canSeePayments(),
    async (withPayments) => {
      // The state shown here is always fresh, and the shell follows it.
      const [plans, payments] = await Promise.all([this.repository.plans(), withPayments ? this.repository.payments() : [], this.subscription.load()]);
      return { plans: plans.filter((plan) => plan.active), payments };
    },
  );

  /** Share of the vehicle limit in use (0–100); null without a limit. */
  protected readonly usage = computed(() => {
    const overview = this.subscription.overview();
    return overview?.vehicleLimit ? Math.min(100, Math.round((overview.vehiclesUsed / overview.vehicleLimit) * 100)) : null;
  });
}
