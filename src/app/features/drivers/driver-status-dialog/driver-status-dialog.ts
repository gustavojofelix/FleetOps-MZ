import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { createQuery } from '../../../core/data-access/query';
import { TripRepository } from '../../../core/data-access/repositories';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { ACTIVE_TRIP_STATUSES, DRIVER_STATUSES, Driver, DriverStatus } from '../../../core/models';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { Modal } from '../../../shared/ui/modal/modal';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { DriversFacade } from '../drivers.facade';
import { driverName } from '../driver-utils';

/** Manual availability change (active / on leave / inactive). */
@Component({
  selector: 'app-driver-status-dialog',
  imports: [Modal, TranslatePipe, Icon],
  templateUrl: './driver-status-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverStatusDialog {
  /** Dialog is open while a driver is set. */
  readonly driver = input<Driver | null>(null);
  readonly closed = output<void>();

  private readonly facade = inject(DriversFacade);
  private readonly directory = inject(EntityDirectory);
  private readonly trips = inject(TripRepository);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  /** "On a trip" is driven by trips, so it is not offered as a manual status. */
  protected readonly options = DRIVER_STATUSES.filter((status) => status !== 'on_trip');
  protected readonly selected = linkedSignal<DriverStatus>(() => {
    const current = this.driver()?.status ?? 'active';
    return current === 'active' ? 'on_leave' : 'active';
  });
  protected readonly saving = signal(false);
  protected readonly name = computed(() => {
    const driver = this.driver();
    return driver ? driverName(driver) : '';
  });

  private readonly activeTripQuery = createQuery(
    () => ({ id: this.driver()?.id ?? null, version: this.trips.changes() }),
    async ({ id }) =>
      id ? ((await this.trips.list({ driverId: id, statuses: [...ACTIVE_TRIP_STATUSES], page: 1, pageSize: 1, withTimeline: false })).items[0] ?? null) : null,
  );
  /** The trip that keeps this driver busy, if any (ignored while it still belongs to the previous one). */
  protected readonly activeTrip = computed(() => {
    const trip = this.activeTripQuery.value();
    return trip && trip.driverId === this.driver()?.id ? trip : null;
  });

  /** Plate of the vehicle that will be released when the driver becomes inactive. */
  protected readonly releasedPlate = computed(() => {
    const driver = this.driver();
    if (!driver?.assignedVehicleId || this.selected() !== 'inactive') return null;
    return this.directory.plate(driver.assignedVehicleId);
  });

  protected async confirm(): Promise<void> {
    const driver = this.driver();
    if (!driver || this.activeTrip()) return;
    this.saving.set(true);
    try {
      const status = this.selected();
      await this.facade.changeStatus(driver.id, status);
      this.toast.success(this.i18n.t('drivers.toasts.statusChanged', { name: driverName(driver), status: this.i18n.t('drivers.status.' + status) }));
      this.closed.emit();
    } catch {
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }
}
