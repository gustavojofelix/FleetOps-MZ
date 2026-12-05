import { Injectable, inject } from '@angular/core';
import { IDS_PER_REQUEST } from '../../data-access/query.model';
import { DateRangeFilter } from '../../data-access/query.model';
import { AnalyticsRepository, DashboardQuery, FuelAnalysisQuery, ProfitabilityQuery } from '../../data-access/repositories';
import { CustomerMetrics } from '../../domain/customer-metrics';
import { FuelAnalysis } from '../../domain/fuel-analysis';
import { DashboardFigures, MonthlyPoint, PeriodMetrics } from '../../domain/operating-metrics';
import { TripProfitability } from '../../domain/profitability';
import { CurrencyCode, FuelWarning } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, isUuid, toError } from '../supabase-client';
import { FilterBuilder, READ_BLOCK, eqIf, timestampRange } from '../supabase-collection';

type Row = Record<string, unknown>;

/** Postgres `numeric` arrives as a number or a string, depending on its size. */
const num = (value: unknown): number => Number(value ?? 0);
const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function profitabilityOf(row: Row): TripProfitability {
  return {
    tripId: row['trip_id'] as string,
    currency: row['currency'] as CurrencyCode,
    revenue: num(row['revenue']),
    revenueOriginal: { amount: num(row['revenue_original_amount']), currency: row['revenue_original_currency'] as CurrencyCode },
    costs: {
      fuel: num(row['cost_fuel']),
      tolls_fees: num(row['cost_tolls_fees']),
      driver_allowance: num(row['cost_driver_allowance']),
      other: num(row['cost_other']),
    },
    totalDirectCosts: num(row['total_direct_costs']),
    contributionMargin: num(row['contribution_margin']),
    marginRatio: numOrNull(row['margin_ratio']),
    distanceKm: num(row['distance_km']),
    costPerKm: numOrNull(row['cost_per_km']),
    revenuePerKm: numOrNull(row['revenue_per_km']),
    maintenanceAllocation: num(row['maintenance_allocation']),
    provisional: row['provisional'] === true,
    usesSimulatedConversion: row['uses_conversion'] === true,
  };
}

/** Same warnings, order and parameters as analyseFuelRecord() in core/domain/fuel-analysis.ts. */
function fuelAnalysisOf(row: Row): FuelAnalysis {
  const warnings: FuelWarning[] = [];
  const consumption = numOrNull(row['consumption_l100km']);
  const expected = num(row['expected_consumption_l100km']);
  if (row['odometer_regression']) {
    warnings.push({ code: 'odometer_regression', params: { previous: num(row['previous_odometer_km']), current: num(row['odometer_km']) } });
  }
  if (row['exceeds_tank_capacity']) {
    warnings.push({ code: 'exceeds_tank_capacity', params: { litres: num(row['litres']), capacity: num(row['tank_capacity_l']) } });
  }
  if (row['high_consumption']) warnings.push({ code: 'high_consumption', params: { value: consumption ?? 0, expected } });
  if (row['low_consumption']) warnings.push({ code: 'low_consumption', params: { value: consumption ?? 0, expected } });
  if (row['total_mismatch']) warnings.push({ code: 'total_mismatch', params: { expected: num(row['expected_total']) } });
  return {
    recordId: row['record_id'] as string,
    distanceSincePrevious: numOrNull(row['distance_since_previous']),
    consumptionL100km: consumption,
    warnings,
  };
}

function periodMetricsOf(value: Row): PeriodMetrics {
  const breakdown = (value['costBreakdown'] ?? {}) as Row;
  return {
    finishedTrips: num(value['finishedTrips']),
    revenue: num(value['revenue']),
    directCosts: num(value['directCosts']),
    contributionMargin: num(value['contributionMargin']),
    marginRatio: numOrNull(value['marginRatio']),
    operatingExpenses: num(value['operatingExpenses']),
    costBreakdown: {
      fuel: num(breakdown['fuel']),
      tolls_fees: num(breakdown['tolls_fees']),
      driver_allowance: num(breakdown['driver_allowance']),
      maintenance: num(breakdown['maintenance']),
      other: num(breakdown['other']),
    },
    fuelLitres: num(value['fuelLitres']),
    fuelCost: num(value['fuelCost']),
    maintenanceCost: num(value['maintenanceCost']),
    fuelWarnings: num(value['fuelWarnings']),
    mixedCurrencies: value['mixedCurrencies'] === true,
  };
}

/** Reads the analytics views and RPCs (migration `analytics`). */
@Injectable()
export class SupabaseAnalyticsRepository implements AnalyticsRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);

  async tripProfitability(query: ProfitabilityQuery): Promise<TripProfitability[]> {
    const rows = await this.read('trip_profitability', 'trip_id', query.tripIds, (request) => {
      if (query.statuses?.length) request = request.in('status', query.statuses);
      for (const [column, value] of [
        ['customer_id', query.customerId],
        ['vehicle_id', query.vehicleId],
        ['driver_id', query.driverId],
        ['trailer_id', query.trailerId],
      ] as const) {
        request = eqIf(request, column, value);
      }
      return timestampRange(request, 'planned_departure', query.from, query.to);
    });
    return rows.map(profitabilityOf);
  }

  async fuelAnalysis(query: FuelAnalysisQuery): Promise<FuelAnalysis[]> {
    const rows = await this.read('fuel_analysis', 'record_id', query.recordIds, (request) => {
      request = eqIf(eqIf(eqIf(request, 'vehicle_id', query.vehicleId), 'driver_id', query.driverId), 'trip_id', query.tripId);
      if (query.warningsOnly) request = request.eq('has_warnings', true);
      return timestampRange(request, 'timestamp', query.from, query.to);
    });
    return rows.map(fuelAnalysisOf);
  }

  async dashboard(query: DashboardQuery): Promise<DashboardFigures> {
    const { data, error } = await this.client.rpc('dashboard_metrics', {
      p_org: this.organization.organizationId(),
      p_from: query.period.from ?? null,
      p_to: query.period.to ?? null,
      p_previous_from: query.previous?.from ?? null,
      p_previous_to: query.previous?.to ?? null,
      p_trend_months: query.trendMonths,
    });
    if (error) throw toError(error);
    const result = (data ?? {}) as Row;
    const alerts = (result['alerts'] ?? {}) as Row;
    return {
      current: periodMetricsOf((result['current'] ?? {}) as Row),
      previous: result['previous'] ? periodMetricsOf(result['previous'] as Row) : null,
      trend: ((result['trend'] ?? []) as Row[]).map(
        (point): MonthlyPoint => ({
          month: point['month'] as string,
          revenue: num(point['revenue']),
          directCosts: num(point['directCosts']),
          fuelLitres: num(point['fuelLitres']),
          fuelCost: num(point['fuelCost']),
          maintenanceCost: num(point['maintenanceCost']),
        }),
      ),
      alerts: {
        maintenanceOverdue: num(alerts['maintenanceOverdue']),
        documentsExpired: num(alerts['documentsExpired']),
        documentsExpiring: num(alerts['documentsExpiring']),
        expensesPending: num(alerts['expensesPending']),
      },
    };
  }

  async customerMetrics(period: DateRangeFilter): Promise<Map<string, CustomerMetrics>> {
    const { data, error } = await this.client.rpc('customer_metrics', {
      p_org: this.organization.organizationId(),
      p_from: period.from ?? null,
      p_to: period.to ?? null,
    });
    if (error) throw toError(error);
    return new Map(
      ((data ?? []) as Row[]).map((row) => [
        row['customer_id'] as string,
        {
          tripsTotal: num(row['trips_total']),
          tripsActive: num(row['trips_active']),
          tripsInPeriod: num(row['trips_in_period']),
          revenueTotal: num(row['revenue_total']),
          revenueInPeriod: num(row['revenue_in_period']),
          finishedTrips: num(row['finished_trips']),
          averageMarginRatio: numOrNull(row['margin_ratio']),
        },
      ]),
    );
  }

  /**
   * Every row of a view for the query: by ids (in chunks, so the URL stays short) or by filters
   * (in blocks, because one response never carries more than the API row limit).
   */
  private async read(view: string, idColumn: string, ids: readonly string[] | undefined, filter: (request: FilterBuilder) => FilterBuilder): Promise<Row[]> {
    const build = (): FilterBuilder => filter(this.client.from(view).select('*').eq('organization_id', this.organization.organizationId()));
    if (ids) {
      const unique = [...new Set(ids.filter(isUuid))];
      const chunks: string[][] = [];
      for (let start = 0; start < unique.length; start += IDS_PER_REQUEST) chunks.push(unique.slice(start, start + IDS_PER_REQUEST));
      const results = await Promise.all(
        chunks.map((chunk) =>
          Promise.resolve(build().in(idColumn, chunk)).then(({ data, error }) => {
            if (error) throw toError(error);
            return (data ?? []) as Row[];
          }),
        ),
      );
      return results.flat();
    }
    const rows: Row[] = [];
    for (let from = 0; ; from += READ_BLOCK) {
      const { data, error } = await build().order(idColumn).range(from, from + READ_BLOCK - 1);
      if (error) throw toError(error);
      const block = (data ?? []) as Row[];
      rows.push(...block);
      if (block.length < READ_BLOCK) return rows;
    }
  }
}
