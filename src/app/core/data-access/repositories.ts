import { Signal } from '@angular/core';
import {
  AppNotification,
  AuditAction,
  AuditEntry,
  AuditTable,
  ClientError,
  ClientErrorReport,
  PaymentInput,
  Plan,
  PlatformOrganization,
  SubscriptionInput,
  SubscriptionOverview,
  SubscriptionPayment,
  AppUser,
  ApplicationStatus,
  ApprovalStatus,
  CurrencyCode,
  Customer,
  Delivery,
  CustomerSegment,
  CustomerStatus,
  DocumentStatus,
  DocumentType,
  Driver,
  DriverStatus,
  EntityType,
  ExchangeRateEntry,
  ExchangeRateInput,
  Expense,
  ExpenseCategory,
  FleetDocument,
  Incident,
  IncidentReportSeverity,
  IncidentStatus,
  IncidentReportType,
  Inspection,
  IsoDate,
  FuelRecord,
  MaintenanceDisplayStatus,
  MaintenanceRecord,
  Money,
  MaintenanceType,
  NotificationCategory,
  Organization,
  RouteDefinition,
  Trailer,
  TrailerStatus,
  TrailerType,
  Trip,
  TripEvent,
  TripPosition,
  TripStatus,
  UserRole,
  UserStatus,
  Vehicle,
  VehicleStatus,
  VehicleType,
} from '../models';
import { CustomerMetrics } from '../domain/customer-metrics';
import { FuelAnalysis } from '../domain/fuel-analysis';
import { DashboardFigures } from '../domain/operating-metrics';
import { TripProfitability } from '../domain/profitability';
import { DateRangeFilter, EntityInput, ListQuery, PagedResult } from './query.model';

/*
 * Data-access contracts. Pages and facades depend only on these abstract classes, which are
 * also the DI tokens; core/backend/backend.ts binds them to the Supabase implementations.
 */

export abstract class CrudRepository<T extends { id: string }, Q extends ListQuery = ListQuery> {
  /** Increments after every mutation; read it inside reactive queries to refetch. */
  abstract readonly changes: Signal<number>;
  /** Without page/pageSize, every match (read in blocks). */
  abstract list(query?: Q): Promise<PagedResult<T>>;
  /** Number of rows matching the query, without reading them. */
  abstract count(query?: Q): Promise<number>;
  /** The whole collection. Only for small reference data (vehicles, drivers, customers…). */
  abstract all(): Promise<T[]>;
  abstract getById(id: string): Promise<T | undefined>;
  /** The rows with these ids (unknown ids are skipped), in no particular order. */
  abstract getByIds(ids: readonly string[]): Promise<T[]>;
  abstract create(input: EntityInput<T>): Promise<T>;
  abstract update(id: string, changes: Partial<EntityInput<T>>): Promise<T>;
  abstract delete(id: string): Promise<void>;
  /** Demo only: discards local changes and restores the original fixtures. */
  abstract reset(): void;
}

export interface VehicleQuery extends ListQuery {
  status?: VehicleStatus | null;
  type?: VehicleType | null;
}
export abstract class VehicleRepository extends CrudRepository<Vehicle, VehicleQuery> {
  /** Changes status and records the transition in the vehicle's history. */
  abstract changeStatus(id: string, status: VehicleStatus, reason: string): Promise<Vehicle>;
}

export interface DriverQuery extends ListQuery {
  status?: DriverStatus | null;
}
export abstract class DriverRepository extends CrudRepository<Driver, DriverQuery> {}

export interface TrailerQuery extends ListQuery {
  status?: TrailerStatus | null;
  type?: TrailerType | null;
}
export abstract class TrailerRepository extends CrudRepository<Trailer, TrailerQuery> {}

export interface CustomerQuery extends ListQuery {
  status?: CustomerStatus | null;
  segment?: CustomerSegment | null;
  country?: string | null;
}
export abstract class CustomerRepository extends CrudRepository<Customer, CustomerQuery> {}

export interface TripQuery extends ListQuery, DateRangeFilter {
  statuses?: TripStatus[] | null;
  customerId?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  trailerId?: string | null;
  routeId?: string | null;
  /** False to read trips without their timeline (lists, lookups, analysis): `timeline` is []. */
  withTimeline?: boolean;
}
export abstract class TripRepository extends CrudRepository<Trip, TripQuery> {
  /** Updates the status and appends a timeline event (with actual times where relevant). */
  abstract changeStatus(id: string, status: TripStatus, note: string, delayReason?: string | null): Promise<Trip>;
  abstract addEvent(id: string, event: Omit<TripEvent, 'id'>): Promise<Trip>;
  /** Sets only what the trip is charged; allowed to roles that cannot edit the trip. */
  abstract setRevenue(id: string, revenue: Money): Promise<Trip>;
}

export interface FuelQuery extends ListQuery, DateRangeFilter {
  vehicleId?: string | null;
  driverId?: string | null;
  tripId?: string | null;
}
export abstract class FuelRepository extends CrudRepository<FuelRecord, FuelQuery> {}

export interface ExpenseQuery extends ListQuery, DateRangeFilter {
  category?: ExpenseCategory | null;
  approvalStatus?: ApprovalStatus | null;
  currency?: CurrencyCode | null;
  vehicleId?: string | null;
  tripId?: string | null;
}
export abstract class ExpenseRepository extends CrudRepository<Expense, ExpenseQuery> {
  abstract setApproval(id: string, status: ApprovalStatus, rejectionReason?: string): Promise<Expense>;
}

export interface MaintenanceQuery extends ListQuery, DateRangeFilter {
  vehicleId?: string | null;
  displayStatus?: MaintenanceDisplayStatus | null;
  type?: MaintenanceType | null;
  /** Only work that is not finished: scheduled (overdue included) or in progress. */
  open?: boolean;
  /** Period on the completion date (the DateRangeFilter is on the planned date). */
  completedFrom?: IsoDate | null;
  completedTo?: IsoDate | null;
  /** Only completed jobs that announce the next service (date or odometer). */
  withNextService?: boolean;
}
export abstract class MaintenanceRepository extends CrudRepository<MaintenanceRecord, MaintenanceQuery> {}

export interface DocumentQuery extends ListQuery {
  type?: DocumentType | null;
  entityType?: EntityType | null;
  entityId?: string | null;
  status?: DocumentStatus | null;
  /** Days before expiry from which a document counts as "expiring" (company setting; default 30). */
  warningDays?: number;
}
export abstract class DocumentRepository extends CrudRepository<FleetDocument, DocumentQuery> {}

export interface NotificationQuery extends ListQuery {
  category?: NotificationCategory | null;
  unreadOnly?: boolean;
}
export abstract class NotificationRepository extends CrudRepository<AppNotification, NotificationQuery> {
  abstract markRead(id: string, read?: boolean): Promise<void>;
  abstract markAllRead(): Promise<void>;
}

export interface UserQuery extends ListQuery {
  role?: UserRole | null;
  status?: UserStatus | null;
}
export abstract class UserRepository extends CrudRepository<AppUser, UserQuery> {
  /** Demo: the signed-in user. Real identity will come from the auth provider. */
  abstract currentUserId(): string;
}

/** Company profile and settings for the active organization. */
export abstract class OrganizationRepository {
  abstract get(): Promise<Organization>;
  abstract update(changes: Partial<Omit<Organization, 'id' | 'createdAt'>>): Promise<Organization>;
  abstract reset(): void;
}

export interface ProfitabilityQuery extends DateRangeFilter {
  /** Only these trips. */
  tripIds?: readonly string[];
  statuses?: readonly TripStatus[] | null;
  customerId?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  trailerId?: string | null;
}

export interface FuelAnalysisQuery extends DateRangeFilter {
  /** Only these fuel records. */
  recordIds?: readonly string[];
  vehicleId?: string | null;
  driverId?: string | null;
  tripId?: string | null;
  /** Only readings flagged for review. */
  warningsOnly?: boolean;
}

export interface DashboardQuery {
  period: DateRangeFilter;
  /** Comparison period; null for none. */
  previous: DateRangeFilter | null;
  trendMonths: number;
}

/**
 * Figures computed by the database from the whole history of the company (margins, fuel
 * consistency checks, period totals), so pages never load that history to derive them.
 * They follow the rules in core/domain; read the data repositories' `changes` to refetch.
 */
export abstract class AnalyticsRepository {
  /** Contribution margin of trips, in the reporting currency. */
  abstract tripProfitability(query: ProfitabilityQuery): Promise<TripProfitability[]>;
  /** Fuel records checked against the previous record of the same vehicle. */
  abstract fuelAnalysis(query: FuelAnalysisQuery): Promise<FuelAnalysis[]>;
  abstract dashboard(query: DashboardQuery): Promise<DashboardFigures>;
  /** Figures of every customer with trips, by customer id; the period only affects the "in period" fields. */
  abstract customerMetrics(period: DateRangeFilter): Promise<Map<string, CustomerMetrics>>;
}

export interface AuditQuery extends DateRangeFilter {
  table?: AuditTable | null;
  action?: AuditAction | null;
  /** Member who made the change. */
  memberId?: string | null;
  page: number;
  pageSize: number;
}

/** Who changed what and when, newest first. Read-only: the database writes it. */
export abstract class AuditRepository {
  abstract list(query: AuditQuery): Promise<PagedResult<AuditEntry>>;
}

/** Exchange rates: the platform defaults (read-only) and the rates entered by the company. */
export abstract class ExchangeRateRepository {
  abstract readonly changes: Signal<number>;
  /** Platform and company rates, newest first. */
  abstract all(): Promise<ExchangeRateEntry[]>;
  /** Stores the company's rate for a day, replacing one already entered for that day. */
  abstract save(input: ExchangeRateInput): Promise<ExchangeRateEntry>;
  /** Deletes one of the company's rates. */
  abstract delete(id: string): Promise<void>;
}

/** Proof of delivery. Read-only: the Driver app records it. */
export abstract class DeliveryRepository {
  /** Deliveries and failed attempts of a trip, newest first. */
  abstract listForTrip(tripId: string): Promise<Delivery[]>;
}

export interface IncidentQuery extends ListQuery {
  status?: IncidentStatus | null;
  severity?: IncidentReportSeverity | null;
  type?: IncidentReportType | null;
  tripId?: string | null;
}

/** Incidents reported in the Driver app: the company reads and answers them. */
export abstract class IncidentRepository {
  abstract readonly changes: Signal<number>;
  abstract list(query?: IncidentQuery): Promise<PagedResult<Incident>>;
  abstract count(query?: IncidentQuery): Promise<number>;
  abstract getById(id: string): Promise<Incident | undefined>;
  /** Sets the status and the answer the driver reads. Who and when is recorded by the database. */
  abstract respond(id: string, status: IncidentStatus, response: string): Promise<Incident>;
}

/** Vehicle inspections. Read-only: the Driver app records them. */
export abstract class InspectionRepository {
  /** Inspections of a trip, newest first. */
  abstract listForTrip(tripId: string): Promise<Inspection[]>;
  abstract getById(id: string): Promise<Inspection | undefined>;
}

/** Positions shared by drivers. Read-only: the Driver app records them. */
export abstract class TripPositionRepository {
  /** The most recent positions of a trip, oldest first. */
  abstract listForTrip(tripId: string): Promise<TripPosition[]>;
  /** The last position of each of these trips; nothing for the ones that share none. */
  abstract latest(tripIds: readonly string[]): Promise<TripPosition[]>;
}

/** Reference data: frequently operated routes. */
export abstract class RouteRepository {
  abstract all(): Promise<RouteDefinition[]>;
}

/**
 * What belongs to the company that runs FleetOps and not to one customer: the application's
 * error log and (for platform administrators only) the administration of the platform.
 */
export abstract class PlatformRepository {
  /** True when the signed-in user is a platform administrator. */
  abstract isAdmin(): Promise<boolean>;
  /** Stores an error raised in the browser. Does nothing for visitors. */
  abstract logClientError(report: ClientErrorReport): Promise<void>;
  /** Stored errors, newest first (platform administrators). */
  abstract clientErrors(page: number, pageSize: number): Promise<PagedResult<ClientError>>;
  /** Deletes the errors older than the given number of days (0 = all); returns how many. */
  abstract clearClientErrors(olderThanDays: number): Promise<number>;
  /** Every customer company with its subscription and usage, newest first. */
  abstract organizations(): Promise<PlatformOrganization[]>;
  /** Sets plan, status and dates of a company's subscription. */
  abstract setSubscription(input: SubscriptionInput): Promise<void>;
  /** Answers a company's application to the Founding Fleets. */
  abstract setApplication(organizationId: string, status: ApplicationStatus): Promise<void>;
  /** Records a payment; with a paid period, the subscription becomes active until its end. */
  abstract recordPayment(input: PaymentInput): Promise<void>;
  abstract payments(organizationId: string): Promise<SubscriptionPayment[]>;
  /** Creates the plan or replaces the one with the same code. */
  abstract savePlan(plan: Plan): Promise<void>;
}

/** The subscription of the signed-in company (read-only: platform administrators change it). */
export abstract class SubscriptionRepository {
  abstract overview(): Promise<SubscriptionOverview>;
  /** Every plan, in display order (inactive ones included). */
  abstract plans(): Promise<Plan[]>;
  /** Payments recorded for the company, newest first (owner, admin and finance). */
  abstract payments(): Promise<SubscriptionPayment[]>;
}
