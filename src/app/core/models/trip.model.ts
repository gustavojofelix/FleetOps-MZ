import { AuditStamps, IsoDateTime, TenantScoped } from './common.model';
import { Money } from './money.model';

export type TripStatus = 'planned' | 'preparing' | 'in_transit' | 'delayed' | 'delivered' | 'completed' | 'cancelled';
export type CargoType = 'container' | 'bulk' | 'general' | 'fuel' | 'refrigerated' | 'abnormal';
export type TripEventType = 'created' | 'status_change' | 'checkpoint' | 'border_crossing' | 'note' | 'delay';

/** What a driver records in the Driver app between two trip statuses. */
export type DriverStep = 'accepted' | 'ready_to_depart' | 'arrived';
export type DriverAction =
  'accept' | 'decline' | 'ready' | 'depart' | 'delay' | 'resume' | 'arrive' | 'deliver' | 'deliver_failed' | 'complete' | 'inspection_failed' | 'incident';
/** What the driver reported that keeps the trip from moving. */
export type DriverBlock = 'inspection' | 'incident';

export const TRIP_STATUSES: readonly TripStatus[] = ['planned', 'preparing', 'in_transit', 'delayed', 'delivered', 'completed', 'cancelled'];
export const CARGO_TYPES: readonly CargoType[] = ['container', 'bulk', 'general', 'fuel', 'refrigerated', 'abnormal'];

/** Statuses during which a vehicle, driver and trailer are committed to the trip. */
export const ACTIVE_TRIP_STATUSES: readonly TripStatus[] = ['preparing', 'in_transit', 'delayed'];

/** Statuses after which the cargo has reached the consignee. */
export const FINISHED_TRIP_STATUSES: readonly TripStatus[] = ['delivered', 'completed'];

export interface TripLocation {
  city: string;
  country: string;
  site: string;
}

export interface TripCargo {
  type: CargoType;
  description: string;
  weightTonnes: number;
  /** ISO 6346 container number when the cargo is containerised. */
  containerRef: string | null;
  sealNumber: string | null;
}

export interface TripEvent {
  id: string;
  timestamp: IsoDateTime;
  type: TripEventType;
  status: TripStatus | null;
  location: string;
  note: string;
  /** Set when the driver recorded the event in the Driver app. */
  driverAction?: DriverAction | null;
}

export interface Trip extends TenantScoped, AuditStamps {
  reference: string;
  customerId: string;
  vehicleId: string;
  driverId: string;
  trailerId: string | null;
  routeId: string | null;
  origin: TripLocation;
  destination: TripLocation;
  plannedDistanceKm: number;
  actualDistanceKm: number | null;
  cargo: TripCargo;
  plannedDeparture: IsoDateTime;
  plannedArrival: IsoDateTime;
  actualDeparture: IsoDateTime | null;
  actualArrival: IsoDateTime | null;
  status: TripStatus;
  revenue: Money;
  customerReference: string;
  delayReason: string | null;
  notes: string;
  timeline: TripEvent[];
  /** Written by the driver through the Driver app, never by the web application. */
  readonly driverStep?: DriverStep | null;
  readonly driverStepAt?: IsoDateTime | null;
  readonly driverDeclineReason?: string | null;
  readonly driverDeclinedAt?: IsoDateTime | null;
  readonly driverBlock?: DriverBlock | null;
  readonly driverBlockAt?: IsoDateTime | null;
  readonly endOdometerKm?: number | null;
}
