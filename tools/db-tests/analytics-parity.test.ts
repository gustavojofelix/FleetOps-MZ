import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerMetrics } from '../../src/app/core/domain/customer-metrics';
import { analyseFuelRecords } from '../../src/app/core/domain/fuel-analysis';
import { calculateTripProfitability, maintenanceCostPerKm } from '../../src/app/core/domain/profitability';
import { rateTimelines, setRateTimelines } from '../../src/app/core/formatting/currency';
import { addDays } from '../../src/app/core/formatting/date-utils';
import { ExchangeRateEntry, Expense, FuelRecord, MaintenanceRecord, Trip, Vehicle } from '../../src/app/core/models';
import { DashboardSource, monthlyTrend, periodMetrics, trailingMonths } from '../../src/app/features/dashboard/dashboard-metrics';
import { Row, TestDatabase } from './harness';

/*
 * The database computes margins, fuel checks and dashboard totals (migration `analytics`); the
 * app keeps the same rules as pure functions. Both are run on the demo scenario and must agree.
 */

const camel = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** A table row as the app's model: camelCase fields, `<field>_amount/_currency` folded into Money. */
function toModel<T>(row: Row, moneyFields: string[] = []): T {
  const item: Row = {};
  for (const [column, value] of Object.entries(row)) item[camel(column)] = value;
  for (const field of moneyFields) {
    item[field] = { amount: Number(item[`${field}Amount`]), currency: item[`${field}Currency`] };
  }
  return item as T;
}

describe('database figures match the app rules', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let today: string;
  let trips: Trip[];
  let fuel: FuelRecord[];
  let expenses: Expense[];
  let maintenance: MaintenanceRecord[];
  let vehicles: Vehicle[];

  const rows = async (table: string) =>
    (await db.admin<{ row: Row }>(`select to_jsonb(t) as row from public.${table} t where t.organization_id = $1`, [org])).map((r) => r.row);

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    await db.as(owner, (s) => s.query('select public.seed_demo_data()'));
    [{ today }] = await db.admin<{ today: string }>(`select to_char(now() at time zone 'Africa/Maputo', 'YYYY-MM-DD') as today`);

    // Company rates that change inside the demo period, so dated conversion is exercised.
    await db.as(owner, (s) =>
      s.query(
        `insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values
           ($1, 'USD', $2, 61.2), ($1, 'USD', $3, 66.75), ($1, 'ZAR', $4, 3.72)`,
        [org, addDays(today, -200), addDays(today, -40), addDays(today, -75)],
      ),
    );
    const rates = await db.admin<{ row: Row }>(
      `select to_jsonb(r) as row from public.exchange_rates r where r.organization_id = $1 or r.organization_id is null`,
      [org],
    );
    setRateTimelines(
      rateTimelines(
        rates.map(({ row }) => ({ ...toModel<ExchangeRateEntry>(row), rateToMzn: Number(row['rate_to_mzn']) })),
      ),
    );

    trips = (await rows('trips')).map((row) => ({ ...toModel<Trip>(row, ['revenue']), timeline: [] }));
    fuel = (await rows('fuel_records')).map((row) => ({
      ...toModel<FuelRecord>(row, ['pricePerLitre', 'totalAmount']),
      litres: Number(row['litres']),
    }));
    expenses = (await rows('expenses')).map((row) => toModel<Expense>(row, ['amount']));
    maintenance = (await rows('maintenance_records')).map((row) => ({
      ...toModel<MaintenanceRecord>(row),
      partsCost: Number(row['parts_cost']),
      labourCost: Number(row['labour_cost']),
    }));
    vehicles = (await rows('vehicles')).map((row) => ({
      ...toModel<Vehicle>(row),
      tankCapacityL: Number(row['tank_capacity_l']),
      expectedConsumptionL100km: Number(row['expected_consumption_l100km']),
    }));
  });

  afterAll(() => db.close());

  it('has a scenario worth comparing (foreign currencies, every kind of record)', () => {
    expect(trips.length).toBeGreaterThan(20);
    expect(fuel.length).toBeGreaterThan(20);
    expect(expenses.length).toBeGreaterThan(20);
    expect(maintenance.length).toBeGreaterThan(5);
    expect(new Set(trips.map((trip) => trip.revenue.currency)).size).toBeGreaterThan(1);
  });

  it('trip_profitability = calculateTripProfitability()', async () => {
    const perKm = maintenanceCostPerKm(maintenance, trips, 'MZN');
    const view = await db.as(owner, (s) => s.query('select * from public.trip_profitability'));
    expect(view).toHaveLength(trips.length);
    const byTrip = new Map(view.map((row) => [row['trip_id'] as string, row]));

    for (const trip of trips) {
      const expected = calculateTripProfitability(trip, { fuel, expenses, maintenanceCostPerKm: perKm }, 'MZN');
      const actual = byTrip.get(trip.id)!;
      const label = trip.reference;
      expect(Number(actual['revenue']), `${label} revenue`).toBeCloseTo(expected.revenue, 2);
      expect(Number(actual['cost_fuel']), `${label} fuel`).toBeCloseTo(expected.costs.fuel, 2);
      expect(Number(actual['cost_tolls_fees']), `${label} tolls`).toBeCloseTo(expected.costs.tolls_fees, 2);
      expect(Number(actual['cost_driver_allowance']), `${label} allowance`).toBeCloseTo(expected.costs.driver_allowance, 2);
      expect(Number(actual['cost_other']), `${label} other`).toBeCloseTo(expected.costs.other, 2);
      expect(Number(actual['total_direct_costs']), `${label} costs`).toBeCloseTo(expected.totalDirectCosts, 2);
      expect(Number(actual['contribution_margin']), `${label} margin`).toBeCloseTo(expected.contributionMargin, 2);
      expect(Number(actual['distance_km']), `${label} km`).toBe(expected.distanceKm);
      expect(Number(actual['maintenance_allocation']), `${label} maintenance`).toBeCloseTo(expected.maintenanceAllocation, 1);
      expect(actual['provisional'], `${label} provisional`).toBe(expected.provisional);
      expect(actual['uses_conversion'], `${label} conversion`).toBe(expected.usesSimulatedConversion);
      if (expected.marginRatio === null) expect(actual['margin_ratio'], `${label} ratio`).toBeNull();
      else expect(Number(actual['margin_ratio']), `${label} ratio`).toBeCloseTo(expected.marginRatio, 4);
      if (expected.costPerKm === null) expect(actual['cost_per_km'], `${label} cost/km`).toBeNull();
      // One cent of tolerance: on an exact half cent the database rounds decimals correctly,
      // while the browser rounds a binary float (39.605 → 39.60 instead of 39.61).
      else expect(Math.abs(Number(actual['cost_per_km']) - expected.costPerKm), `${label} cost/km`).toBeLessThan(0.011);
    }
  });

  it('fuel_analysis = analyseFuelRecords()', async () => {
    const expected = analyseFuelRecords(fuel, vehicles);
    const view = await db.as(owner, (s) => s.query('select * from public.fuel_analysis'));
    expect(view).toHaveLength(fuel.length);

    let warnings = 0;
    for (const row of view) {
      const analysis = expected.get(row['record_id'] as string)!;
      const codes = new Set(analysis.warnings.map((warning) => warning.code));
      const label = row['record_id'] as string;
      expect(row['distance_since_previous'], `${label} distance`).toBe(analysis.distanceSincePrevious);
      if (analysis.consumptionL100km === null) expect(row['consumption_l100km'], `${label} consumption`).toBeNull();
      else expect(Number(row['consumption_l100km']), `${label} consumption`).toBeCloseTo(analysis.consumptionL100km, 1);
      expect(row['odometer_regression'], `${label} regression`).toBe(codes.has('odometer_regression'));
      expect(row['exceeds_tank_capacity'], `${label} tank`).toBe(codes.has('exceeds_tank_capacity'));
      expect(row['high_consumption'], `${label} high`).toBe(codes.has('high_consumption'));
      expect(row['low_consumption'], `${label} low`).toBe(codes.has('low_consumption'));
      expect(row['total_mismatch'], `${label} total`).toBe(codes.has('total_mismatch'));
      expect(row['has_warnings'], `${label} any`).toBe(analysis.warnings.length > 0);
      if (analysis.warnings.length) warnings++;
    }
    expect(warnings).toBeGreaterThan(0);
  });

  describe('dashboard_metrics()', () => {
    let source: DashboardSource;

    beforeAll(() => {
      const perKm = maintenanceCostPerKm(maintenance, trips, 'MZN');
      source = {
        vehicles,
        drivers: [],
        trips,
        fuel,
        expenses,
        maintenance,
        documents: [],
        profitability: new Map(trips.map((trip) => [trip.id, calculateTripProfitability(trip, { fuel, expenses, maintenanceCostPerKm: perKm }, 'MZN')])),
        fuelAnalysis: analyseFuelRecords(fuel, vehicles),
        reporting: 'MZN',
        today,
        expiryWarningDays: 30,
      };
    });

    it.each([
      ['last 30 days', -29, 0],
      ['the 30 days before', -59, -30],
      ['last 12 months', -364, 0],
    ])('period totals: %s', async (_, fromOffset, toOffset) => {
      const range = { from: addDays(today, fromOffset), to: addDays(today, toOffset) };
      const expected = periodMetrics(source, range);
      const actual = await db.as(owner, (s) => s.value<Record<string, unknown>>(`select private.period_metrics($1, $2, $3)`, [org, range.from, range.to]));

      expect(actual['finishedTrips']).toBe(expected.finishedTrips);
      expect(actual['fuelWarnings']).toBe(expected.fuelWarnings);
      expect(actual['mixedCurrencies']).toBe(expected.mixedCurrencies);
      for (const key of ['revenue', 'directCosts', 'contributionMargin', 'operatingExpenses', 'fuelLitres', 'fuelCost', 'maintenanceCost'] as const) {
        expect(Number(actual[key]), key).toBeCloseTo(expected[key], 1);
      }
      const breakdown = actual['costBreakdown'] as Record<string, number>;
      for (const [bucket, value] of Object.entries(expected.costBreakdown)) expect(Number(breakdown[bucket]), bucket).toBeCloseTo(value, 1);
      if (expected.marginRatio === null) expect(actual['marginRatio']).toBeNull();
      else expect(Number(actual['marginRatio'])).toBeCloseTo(expected.marginRatio, 4);
    });

    it('all-time totals with an open period', async () => {
      const expected = periodMetrics(source, { from: null, to: null });
      const actual = await db.as(owner, (s) => s.value<Record<string, unknown>>(`select private.period_metrics($1, null, null)`, [org]));
      expect(actual['finishedTrips']).toBe(expected.finishedTrips);
      expect(Number(actual['revenue'])).toBeCloseTo(expected.revenue, 1);
      expect(Number(actual['operatingExpenses'])).toBeCloseTo(expected.operatingExpenses, 1);
    });

    it('monthly trend', async () => {
      const expected = monthlyTrend(source, trailingMonths(today, 6));
      const actual = await db.as(owner, (s) => s.value<Record<string, unknown>[]>(`select private.monthly_trend($1, $2, 6)`, [org, today]));
      expect(actual.map((point) => point['month'])).toEqual(expected.map((point) => point.month));
      expected.forEach((point, index) => {
        for (const key of ['revenue', 'directCosts', 'fuelLitres', 'fuelCost', 'maintenanceCost'] as const) {
          expect(Number(actual[index][key]), `${point.month} ${key}`).toBeCloseTo(point[key], 1);
        }
      });
      expect(expected.some((point) => point.revenue > 0)).toBe(true);
    });

    it('returns everything in one call, with the alert counts', async () => {
      const result = await db.as(owner, (s) =>
        s.value<Record<string, Record<string, number> | unknown[] | null>>(`select public.dashboard_metrics($1, $2, $3, $4, $5, 6)`, [
          org,
          addDays(today, -29),
          today,
          addDays(today, -59),
          addDays(today, -30),
        ]),
      );
      expect(result['current']).toBeTruthy();
      expect(result['previous']).toBeTruthy();
      expect(result['trend']).toHaveLength(6);
      const alerts = result['alerts'] as Record<string, number>;
      const [counts] = await db.admin<Record<string, number>>(
        `select (select count(*)::int from public.maintenance_records where organization_id = $1 and status = 'scheduled' and planned_date < $2::date) as overdue,
                (select count(*)::int from public.expenses where organization_id = $1 and approval_status = 'pending') as pending`,
        [org, today],
      );
      expect(alerts['maintenanceOverdue']).toBe(counts['overdue']);
      expect(alerts['expensesPending']).toBe(counts['pending']);
      expect(alerts['documentsExpired'] + alerts['documentsExpiring']).toBeGreaterThan(0);
    });

    it('shows nothing to a member of another company', async () => {
      const other = await db.createOrganization('Beta Cargas', 'owner@beta.test');
      const rows = await db.as(other.ownerId, (s) => s.query('select 1 from public.trip_profitability'));
      expect(rows).toHaveLength(0);
      expect(await db.as(other.ownerId, (s) => s.query('select 1 from public.fuel_analysis'))).toHaveLength(0);
      const metrics = await db.as(other.ownerId, (s) => s.value(`select public.dashboard_metrics($1, null, null)`, [org]));
      expect(metrics).toBeNull();
    });
  });

  it('customer_metrics() = customerMetrics()', async () => {
    const perKm = maintenanceCostPerKm(maintenance, trips, 'MZN');
    const profitability = new Map(
      trips.map((trip) => [trip.id, calculateTripProfitability(trip, { fuel, expenses, maintenanceCostPerKm: perKm }, 'MZN')]),
    );
    const from = addDays(today, -90);
    const result = await db.as(owner, (s) => s.query('select * from public.customer_metrics($1, $2, $3)', [org, from, today]));
    const customers = new Set(trips.filter((trip) => trip.status !== 'cancelled').map((trip) => trip.customerId));
    expect(result).toHaveLength(customers.size);

    for (const row of result) {
      const id = row['customer_id'] as string;
      const expected = customerMetrics(
        trips.filter((trip) => trip.customerId === id),
        profitability,
        from,
        today,
      );
      expect(row['trips_total'], `${id} trips`).toBe(expected.tripsTotal);
      expect(row['trips_active'], `${id} active`).toBe(expected.tripsActive);
      expect(row['trips_in_period'], `${id} in period`).toBe(expected.tripsInPeriod);
      expect(row['finished_trips'], `${id} finished`).toBe(expected.finishedTrips);
      expect(Number(row['revenue_total']), `${id} revenue`).toBeCloseTo(expected.revenueTotal, 1);
      expect(Number(row['revenue_in_period']), `${id} revenue in period`).toBeCloseTo(expected.revenueInPeriod, 1);
      if (expected.averageMarginRatio === null) expect(row['margin_ratio'], `${id} margin`).toBeNull();
      else expect(Number(row['margin_ratio']), `${id} margin`).toBeCloseTo(expected.averageMarginRatio, 4);
    }
  });
});
