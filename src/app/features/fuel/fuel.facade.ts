import { FileStorage } from '../../core/backend/file-storage';
import { Injectable, inject } from '@angular/core';
import { EntityInput } from '../../core/data-access/query.model';
import { FuelRepository, VehicleRepository } from '../../core/data-access/repositories';
import { FuelRecord } from '../../core/models';
import { ErrorLogService } from '../../core/services/error-log.service';

export type FuelInput = EntityInput<FuelRecord>;

/**
 * Fuel record workflows. Saving also advances the vehicle odometer when the reading is the
 * newest known one; on the backend this becomes a single transactional RPC.
 */
@Injectable({ providedIn: 'root' })
export class FuelFacade {
  private readonly errors = inject(ErrorLogService);
  private readonly files = inject(FileStorage);
  private readonly fuel = inject(FuelRepository);
  private readonly vehicles = inject(VehicleRepository);

  async save(id: string | null, input: FuelInput): Promise<FuelRecord> {
    // A new record without a reference gets the next ABS-number from the database.
    const saved = id ? await this.fuel.update(id, input) : await this.fuel.create(input);
    const vehicle = await this.vehicles.getById(saved.vehicleId);
    if (vehicle && saved.odometerKm > vehicle.odometerKm) {
      await this.vehicles.update(vehicle.id, { odometerKm: saved.odometerKm });
    }
    return saved;
  }

  async delete(id: string): Promise<void> {
    await this.fuel.delete(id);
    // Best effort: an orphaned receipt is harmless and must not hide a successful delete.
    await this.files.removeAll('fuel', id).catch((error) => this.errors.report(error, 'fuel.removeFiles'));
  }
}
