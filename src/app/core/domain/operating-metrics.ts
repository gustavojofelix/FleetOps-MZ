/*
 * Operating figures of a period, as shown on the dashboard. Computed by the database
 * (dashboard_metrics()); features/dashboard/dashboard-metrics.ts holds the same rules as pure
 * functions, which the database tests use as the reference.
 */

export type OperatingCostBucket = 'fuel' | 'tolls_fees' | 'driver_allowance' | 'maintenance' | 'other';
export const OPERATING_COST_BUCKETS: readonly OperatingCostBucket[] = ['fuel', 'tolls_fees', 'driver_allowance', 'maintenance', 'other'];

export interface PeriodMetrics {
  finishedTrips: number;
  revenue: number;
  directCosts: number;
  contributionMargin: number;
  /** Ratio (0.25 = 25 %); null when revenue is zero. */
  marginRatio: number | null;
  operatingExpenses: number;
  costBreakdown: Record<OperatingCostBucket, number>;
  fuelLitres: number;
  fuelCost: number;
  maintenanceCost: number;
  /** Fuel readings in the period flagged for review. */
  fuelWarnings: number;
  /** True when any amount behind these figures was converted from another currency. */
  mixedCurrencies: boolean;
}

export function emptyOperatingBreakdown(): Record<OperatingCostBucket, number> {
  return { fuel: 0, tolls_fees: 0, driver_allowance: 0, maintenance: 0, other: 0 };
}

export function emptyPeriodMetrics(): PeriodMetrics {
  return {
    finishedTrips: 0,
    revenue: 0,
    directCosts: 0,
    contributionMargin: 0,
    marginRatio: null,
    operatingExpenses: 0,
    costBreakdown: emptyOperatingBreakdown(),
    fuelLitres: 0,
    fuelCost: 0,
    maintenanceCost: 0,
    fuelWarnings: 0,
    mixedCurrencies: false,
  };
}

export interface MonthlyPoint {
  month: string;
  revenue: number;
  directCosts: number;
  fuelLitres: number;
  fuelCost: number;
  maintenanceCost: number;
}

/** Counts behind the dashboard alerts that are not tied to the selected period. */
export interface AlertCounts {
  maintenanceOverdue: number;
  documentsExpired: number;
  documentsExpiring: number;
  expensesPending: number;
}

export interface DashboardFigures {
  current: PeriodMetrics;
  /** Null when there is no comparison period. */
  previous: PeriodMetrics | null;
  trend: MonthlyPoint[];
  alerts: AlertCounts;
}
