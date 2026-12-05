import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { createQuery } from '../../../core/data-access/query';
import {
  CustomerRepository,
  DocumentRepository,
  DriverRepository,
  ExpenseRepository,
  FuelRepository,
  MaintenanceRepository,
  NotificationRepository,
  RouteRepository,
  TrailerRepository,
  TripRepository,
  UserRepository,
  VehicleRepository,
} from '../../../core/data-access/repositories';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { PermissionService } from '../../../core/services/permission.service';
import { SubscriptionService } from '../../../core/services/subscription.service';
import { CurrentOrganization } from '../../../core/supabase/current-organization.service';
import { SupabaseCollection } from '../../../core/supabase/supabase-collection';
import { ConfirmService } from '../../../shared/ui/confirm-dialog/confirm.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { SettingsScope } from '../settings-scope/settings-scope';
import { ErrorLogService } from '../../../core/services/error-log.service';

/**
 * Loads the demo scenario into the organization (seed_demo_data). Owner / admin only, and only
 * while the organization has no operational data — the same rules the database enforces.
 */
@Component({
  selector: 'app-demo-data-panel',
  imports: [TranslatePipe, Icon, SettingsScope],
  templateUrl: './demo-data-panel.html',
  styleUrl: './demo-data-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DemoDataPanel {
  private readonly errors = inject(ErrorLogService);
  private readonly organization = inject(CurrentOrganization);
  private readonly directory = inject(EntityDirectory);
  private readonly permissions = inject(PermissionService);
  private readonly subscription = inject(SubscriptionService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);
  /** Every repository refetches after the seed (the database wrote to all of them). */
  private readonly trips = inject(TripRepository);
  private readonly tripCount = createQuery(() => this.trips.changes(), () => this.trips.count());
  private readonly repositories = [
    inject(VehicleRepository),
    inject(DriverRepository),
    inject(TrailerRepository),
    inject(CustomerRepository),
    inject(RouteRepository),
    this.trips,
    inject(FuelRepository),
    inject(ExpenseRepository),
    inject(MaintenanceRepository),
    inject(DocumentRepository),
    inject(NotificationRepository),
    inject(UserRepository),
  ];

  protected readonly loading = signal(false);
  protected readonly canLoad = computed(() => this.permissions.can('settings.manage'));
  protected readonly readOnly = this.subscription.readOnly;
  protected readonly checking = computed(() => this.directory.loading() || this.tripCount.initialLoading());
  /** Same check as seed_demo_data(): vehicles, drivers, customers or trips already exist. */
  protected readonly hasData = computed(
    () =>
      this.directory.vehicles().length > 0 ||
      this.directory.drivers().length > 0 ||
      this.directory.customers().length > 0 ||
      (this.tripCount.value() ?? 0) > 0,
  );

  protected async load(): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: this.i18n.t('settings.demoData.confirmTitle'),
      message: this.i18n.t('settings.demoData.confirmMessage'),
      confirmLabel: this.i18n.t('settings.demoData.load'),
      tone: 'primary',
    });
    if (!confirmed) return;
    this.loading.set(true);
    try {
      const count = await this.organization.seedDemoData();
      for (const repository of this.repositories) {
        if (repository instanceof SupabaseCollection) repository.markChanged();
      }
      this.toast.success(this.i18n.t('settings.demoData.loaded', { count }));
    } catch (error) {
      this.errors.report(error, 'settings.demoData');
      this.toast.error(this.i18n.t('settings.demoData.failed'));
    } finally {
      this.loading.set(false);
    }
  }
}
