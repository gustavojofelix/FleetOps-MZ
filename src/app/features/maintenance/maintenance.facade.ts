import { Injectable, computed, inject } from '@angular/core';
import { createQuery } from '../../core/data-access/query';
import { EntityInput } from '../../core/data-access/query.model';
import { MaintenanceRepository, TripRepository, VehicleRepository } from '../../core/data-access/repositories';
import { maintenanceDisplayStatus } from '../../core/domain/maintenance-rules';
import { daysBetween } from '../../core/formatting/date-utils';
import { TranslationService } from '../../core/i18n/translation.service';
import { ACTIVE_TRIP_STATUSES, IsoDate, MaintenanceDisplayStatus, MaintenanceRecord, Trip, Vehicle } from '../../core/models';
import { ClockService } from '../../core/services/clock.service';
import { EntityDirectory } from '../../core/services/entity-directory.service';

export type MaintenanceInput = EntityInput<MaintenanceRecord>;

/** Final figures captured when a work order is closed. */
export interface MaintenanceCompletion {
  completedDate: IsoDate;
  partsCost: number;
  labourCost: number;
  downtimeHours: number;
  nextServiceKm: number | null;
  nextServiceDate: IsoDate | null;
}

/** Raised when a vehicle cannot enter the workshop because it is on an active trip. */
export class VehicleOnTripError extends Error {
  constructor(
    readonly vehicle: Vehicle,
    readonly trip: Trip,
  ) {
    super(`Vehicle ${vehicle.plateNumber} is on trip ${trip.reference}`);
  }
}

/** Result of a mutation that may also change the vehicle status. */
export interface MaintenanceResult {
  record: MaintenanceRecord;
  /** Vehicle moved into maintenance by this action. */
  vehicleInWorkshop: Vehicle | null;
  /** Vehicle released back to available by this action. */
  vehicleReleased: Vehicle | null;
}

export interface UpcomingItem {
  record: MaintenanceRecord;
  status: MaintenanceDisplayStatus;
  /** Days from today to the planned date (negative when overdue). */
  days: number;
}

export interface ServiceForecast {
  vehicleId: string;
  source: MaintenanceRecord;
  dueDate: IsoDate | null;
  /** Kilometres left until the next service (negative when passed). */
  kmLeft: number | null;
}

const FORECAST_WINDOW_DAYS = 45;
const FORECAST_WINDOW_KM = 3000;
/** Most recent jobs read for workshop suggestions and for service forecasts. */
const RECENT_JOBS = 300;

/**
 * Work-order workflows. Starting, finishing and cancelling a work order keeps the vehicle
 * status in sync (in maintenance ↔ available); on the backend this becomes a transactional RPC.
 */
@Injectable({ providedIn: 'root' })
export class MaintenanceFacade {
  private readonly repository = inject(MaintenanceRepository);
  private readonly vehicles = inject(VehicleRepository);
  private readonly trips = inject(TripRepository);
  private readonly directory = inject(EntityDirectory);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(TranslationService);

  /** Workshops already used in the data, for the form's suggestions. */
  private readonly recentQuery = createQuery(
    () => this.repository.changes(),
    () => this.repository.list({ page: 1, pageSize: RECENT_JOBS }),
  );
  /** Work that is not finished: scheduled (overdue included) or in progress. */
  private readonly openQuery = createQuery(
    () => this.repository.changes(),
    () => this.repository.list({ open: true }),
  );
  /** The latest completed jobs that announce a next service. */
  private readonly nextServiceQuery = createQuery(
    () => this.repository.changes(),
    () => this.repository.list({ withNextService: true, sort: { field: 'completedDate', direction: 'desc' }, page: 1, pageSize: RECENT_JOBS }),
  );

  readonly openRecords = computed(() => this.openQuery.value()?.items ?? []);

  /** Workshops used in recent work, for the form's suggestions. */
  readonly workshops = computed(() =>
    [...new Set((this.recentQuery.value()?.items ?? []).map((m) => m.workshop.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
  );

  /** Overdue first, then scheduled by planned date. */
  readonly upcoming = computed<UpcomingItem[]>(() => {
    const today = this.clock.today();
    return this.openRecords()
      .filter((m) => m.status === 'scheduled')
      .map((record) => ({ record, status: maintenanceDisplayStatus(record, today), days: daysBetween(today, record.plannedDate) }))
      .sort((a, b) => a.record.plannedDate.localeCompare(b.record.plannedDate));
  });

  /**
   * Next services announced on the latest completed job of each vehicle that are close (by date
   * or km) and have no open work order yet.
   */
  readonly forecasts = computed<ServiceForecast[]>(() => {
    const today = this.clock.today();
    const open = new Set(this.openRecords().map((m) => m.vehicleId));
    const latest = new Map<string, MaintenanceRecord>();
    for (const record of this.nextServiceQuery.value()?.items ?? []) {
      if (record.status !== 'completed' || (!record.nextServiceDate && !record.nextServiceKm)) continue;
      const current = latest.get(record.vehicleId);
      if (!current || (record.completedDate ?? '') > (current.completedDate ?? '')) latest.set(record.vehicleId, record);
    }
    const result: ServiceForecast[] = [];
    for (const [vehicleId, source] of latest) {
      if (open.has(vehicleId)) continue;
      const vehicle = this.directory.vehicle(vehicleId);
      if (!vehicle || vehicle.status === 'inactive') continue;
      const kmLeft = source.nextServiceKm ? source.nextServiceKm - vehicle.odometerKm : null;
      const daysLeft = source.nextServiceDate ? daysBetween(today, source.nextServiceDate) : null;
      const due = (daysLeft !== null && daysLeft <= FORECAST_WINDOW_DAYS) || (kmLeft !== null && kmLeft <= FORECAST_WINDOW_KM);
      if (due) result.push({ vehicleId, source, dueDate: source.nextServiceDate, kmLeft });
    }
    return result.sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  });

  /** The running trip of a vehicle, if any. */
  async activeTripFor(vehicleId: string): Promise<Trip | null> {
    const result = await this.trips.list({ vehicleId, statuses: [...ACTIVE_TRIP_STATUSES], page: 1, pageSize: 1, withTimeline: false });
    return result.items[0] ?? null;
  }

  /** Create / update; status transitions made in the form get the same vehicle side effects. */
  async save(id: string | null, input: MaintenanceInput): Promise<MaintenanceResult> {
    const previous = id ? await this.repository.getById(id) : undefined;
    const entering = input.status === 'in_progress' && (previous?.status !== 'in_progress' || previous.vehicleId !== input.vehicleId);
    if (entering) await this.assertNoActiveTrip(input.vehicleId);
    const record = id ? await this.repository.update(id, input) : await this.repository.create(input);
    let vehicleInWorkshop: Vehicle | null = null;
    let vehicleReleased: Vehicle | null = null;
    if (entering) vehicleInWorkshop = await this.enterWorkshop(record);
    if (previous?.status === 'in_progress' && (record.status !== 'in_progress' || previous.vehicleId !== record.vehicleId)) {
      vehicleReleased = await this.releaseVehicle(previous.vehicleId, record);
    }
    return { record, vehicleInWorkshop, vehicleReleased };
  }

  async start(record: MaintenanceRecord): Promise<MaintenanceResult> {
    await this.assertNoActiveTrip(record.vehicleId);
    const updated = await this.repository.update(record.id, { status: 'in_progress', startedDate: this.clock.today(), completedDate: null });
    const vehicleInWorkshop = await this.enterWorkshop(updated);
    return { record: updated, vehicleInWorkshop, vehicleReleased: null };
  }

  async complete(record: MaintenanceRecord, completion: MaintenanceCompletion): Promise<MaintenanceResult> {
    const updated = await this.repository.update(record.id, {
      ...completion,
      status: 'completed',
      startedDate: record.startedDate ?? completion.completedDate,
    });
    const vehicleReleased = record.status === 'in_progress' ? await this.releaseVehicle(record.vehicleId, updated) : null;
    return { record: updated, vehicleInWorkshop: null, vehicleReleased };
  }

  async cancel(record: MaintenanceRecord): Promise<MaintenanceResult> {
    const updated = await this.repository.update(record.id, { status: 'cancelled' });
    const vehicleReleased = record.status === 'in_progress' ? await this.releaseVehicle(record.vehicleId, updated) : null;
    return { record: updated, vehicleInWorkshop: null, vehicleReleased };
  }

  async delete(record: MaintenanceRecord): Promise<Vehicle | null> {
    await this.repository.delete(record.id);
    return record.status === 'in_progress' ? this.releaseVehicle(record.vehicleId, record) : null;
  }

  private async assertNoActiveTrip(vehicleId: string): Promise<void> {
    const vehicle = this.directory.vehicle(vehicleId);
    const trip = await this.activeTripFor(vehicleId);
    if (vehicle && trip) throw new VehicleOnTripError(vehicle, trip);
  }

  private async enterWorkshop(record: MaintenanceRecord): Promise<Vehicle | null> {
    const vehicle = await this.vehicles.getById(record.vehicleId);
    if (!vehicle || vehicle.status === 'maintenance' || vehicle.status === 'inactive') return null;
    return this.vehicles.changeStatus(
      vehicle.id,
      'maintenance',
      this.i18n.t('maintenance.statusReason.started', { number: record.workOrderNumber }),
    );
  }

  /** Back to available when the vehicle is in maintenance and no other order is still in progress. */
  private async releaseVehicle(vehicleId: string, record: MaintenanceRecord): Promise<Vehicle | null> {
    const vehicle = await this.vehicles.getById(vehicleId);
    if (!vehicle || vehicle.status !== 'maintenance') return null;
    const stillOpen = (await this.repository.list({ vehicleId, displayStatus: 'in_progress' })).items.some(
      (m) => m.id !== record.id,
    );
    if (stillOpen) return null;
    return this.vehicles.changeStatus(
      vehicle.id,
      'available',
      this.i18n.t('maintenance.statusReason.released', { number: record.workOrderNumber }),
    );
  }
}
