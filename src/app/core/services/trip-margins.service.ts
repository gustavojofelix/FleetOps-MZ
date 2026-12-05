import { Injectable, computed, inject } from '@angular/core';
import { DateRangeFilter } from '../data-access/query.model';
import { AnalyticsRepository, ExpenseRepository, FuelRepository, MaintenanceRepository, TripRepository } from '../data-access/repositories';
import { TripProfitability } from '../domain/profitability';
import { Trip, TripStatus } from '../models';

export interface TripMarginData {
  /** Trips without their timeline. */
  trips: Trip[];
  results: Map<string, TripProfitability>;
}

/** Trips of a period together with their margins, for the profitability page and the reports. */
@Injectable({ providedIn: 'root' })
export class TripMargins {
  private readonly trips = inject(TripRepository);
  private readonly analytics = inject(AnalyticsRepository);
  private readonly sources = [this.trips, inject(FuelRepository), inject(ExpenseRepository), inject(MaintenanceRepository)];

  /** Changes whenever a trip or one of the costs behind a margin changes; read it to refetch. */
  readonly version = computed(() => this.sources.reduce((sum, repository) => sum + repository.changes(), 0));

  /** Trips with the given statuses whose planned departure falls in the period. */
  async load(period: DateRangeFilter, statuses: readonly TripStatus[]): Promise<TripMarginData> {
    const filters = { from: period.from, to: period.to, statuses: [...statuses] };
    const [trips, results] = await Promise.all([
      this.trips.list({ ...filters, withTimeline: false }),
      this.analytics.tripProfitability(filters),
    ]);
    return { trips: trips.items, results: new Map(results.map((result) => [result.tripId, result])) };
  }
}
