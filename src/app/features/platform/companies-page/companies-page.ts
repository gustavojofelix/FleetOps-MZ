import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { createQuery } from '../../../core/data-access/query';
import { PlatformRepository, SubscriptionRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { PlatformOrganization, SUBSCRIPTION_STATUSES, SubscriptionStatus } from '../../../core/models';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { TableSkeleton } from '../../../shared/ui/table-skeleton/table-skeleton';
import { CompanySubscriptionDialog } from '../company-subscription-dialog/company-subscription-dialog';

const STATUS_BADGES: Readonly<Record<SubscriptionStatus, string>> = {
  trial: 'badge--accent',
  active: 'badge--success',
  expired: 'badge--danger',
  cancelled: 'badge--danger',
};

/** Every customer company with its plan, usage and validity (platform administrators only). */
@Component({
  selector: 'app-companies-page',
  imports: [TranslatePipe, ...FORMAT_PIPES, PageHeader, EmptyState, TableSkeleton, Icon, CompanySubscriptionDialog],
  templateUrl: './companies-page.html',
  styleUrl: './companies-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompaniesPage {
  private readonly repository = inject(PlatformRepository);
  private readonly subscriptions = inject(SubscriptionRepository);

  protected readonly statuses = SUBSCRIPTION_STATUSES;
  protected readonly badges = STATUS_BADGES;
  protected readonly search = signal('');
  protected readonly statusFilter = signal<SubscriptionStatus | null>(null);
  /** Company whose subscription is being managed. */
  protected readonly managedId = signal<string | null>(null);

  protected readonly query = createQuery(
    () => null,
    async () => {
      const [organizations, plans] = await Promise.all([this.repository.organizations(), this.subscriptions.plans()]);
      return { organizations, plans };
    },
  );

  protected readonly plans = computed(() => this.query.value()?.plans ?? []);
  protected readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    return (this.query.value()?.organizations ?? []).filter(
      (organization) =>
        (!status || organization.status === status) &&
        (!term || `${organization.displayName} ${organization.ownerName} ${organization.ownerEmail}`.toLowerCase().includes(term)),
    );
  });
  protected readonly managed = computed(() => this.query.value()?.organizations.find((organization) => organization.id === this.managedId()) ?? null);

  protected setSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  protected setStatus(event: Event): void {
    this.statusFilter.set(((event.target as HTMLSelectElement).value || null) as SubscriptionStatus | null);
  }

  protected validUntil(organization: PlatformOrganization): string | null {
    return organization.storedStatus === 'trial' ? organization.trialEndsOn : organization.currentPeriodEnd;
  }
}
