import { isWithinRange } from '../formatting/date-utils';
import { ACTIVE_TRIP_STATUSES, FINISHED_TRIP_STATUSES, IsoDate, Trip } from '../models';
import { TripProfitability } from './profitability';

/** Per-customer aggregates. Money values are in the reporting currency (indicative conversion). */
export interface CustomerMetrics {
  tripsTotal: number;
  tripsActive: number;
  tripsInPeriod: number;
  revenueTotal: number;
  revenueInPeriod: number;
  finishedTrips: number;
  /** Revenue-weighted average contribution margin ratio of finished trips; null without revenue. */
  averageMarginRatio: number | null;
}

export const EMPTY_CUSTOMER_METRICS: CustomerMetrics = {
  tripsTotal: 0,
  tripsActive: 0,
  tripsInPeriod: 0,
  revenueTotal: 0,
  revenueInPeriod: 0,
  finishedTrips: 0,
  averageMarginRatio: null,
};

/** Trip date used for period filters: actual arrival when delivered, else planned departure. */
export function tripReportingDate(trip: Pick<Trip, 'status' | 'actualArrival' | 'plannedArrival' | 'plannedDeparture'>): string {
  return FINISHED_TRIP_STATUSES.includes(trip.status) ? (trip.actualArrival ?? trip.plannedArrival) : trip.plannedDeparture;
}

/**
 * Metrics of one customer from its trips (null bounds = open period). The database computes the
 * same figures for every customer at once in customer_metrics(); a parity test keeps them equal.
 */
export function customerMetrics(
  trips: readonly Trip[],
  profitability: ReadonlyMap<string, TripProfitability>,
  from: IsoDate | null,
  to: IsoDate | null,
): CustomerMetrics {
  let revenueTotal = 0;
  let revenueInPeriod = 0;
  let tripsInPeriod = 0;
  let tripsActive = 0;
  let finishedTrips = 0;
  let marginSum = 0;
  let marginRevenue = 0;
  let tripsTotal = 0;
  for (const trip of trips) {
    if (trip.status === 'cancelled') continue;
    tripsTotal++;
    if (ACTIVE_TRIP_STATUSES.includes(trip.status)) tripsActive++;
    const inPeriod = isWithinRange(tripReportingDate(trip), from, to);
    if (inPeriod) tripsInPeriod++;
    if (!FINISHED_TRIP_STATUSES.includes(trip.status)) continue;
    finishedTrips++;
    const figures = profitability.get(trip.id);
    const revenue = figures?.revenue ?? 0;
    revenueTotal += revenue;
    if (inPeriod) revenueInPeriod += revenue;
    if (figures && revenue > 0) {
      marginSum += figures.contributionMargin;
      marginRevenue += revenue;
    }
  }
  return {
    tripsTotal,
    tripsActive,
    tripsInPeriod,
    revenueTotal,
    revenueInPeriod,
    finishedTrips,
    averageMarginRatio: marginRevenue > 0 ? marginSum / marginRevenue : null,
  };
}
