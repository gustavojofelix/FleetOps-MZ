import { Driver, Trip, TripStatus } from '../models';
import { LatLng, PLACES, findPlace, placeName } from './places';

export type { LatLng } from './places';
export { PLACES } from './places';

/** The places a route passes through, by route id; undefined when the route has none. */
export type WaypointsOf = (routeId: string | null) => readonly string[] | undefined;

const NO_WAYPOINTS: WaypointsOf = () => undefined;

export interface GeoPath {
  points: LatLng[];
  /** Place name of each point, used to locate timeline events on the path. */
  names: string[];
  /** Cumulative length in km at each point (first is 0). */
  cumulativeKm: number[];
  lengthKm: number;
}

/** What the unit is doing at the estimated instant. */
export type TrackingPhase = 'moving' | 'stopped' | 'loading' | 'arrived' | 'idle';

export interface TrackedUnit {
  driverId: string;
  vehicleId: string | null;
  trip: Trip | null;
  phase: TrackingPhase;
  position: LatLng;
  /** 0–1 along the trip path; 0 when there is no trip. */
  progress: number;
  path: GeoPath | null;
  /** Planned trip kilometres still to drive. */
  remainingKm: number;
  /** Average speed while moving, km/h; 0 otherwise. */
  speedKmh: number;
  /** Estimated arrival instant (epoch ms) while the trip is under way. */
  etaMs: number | null;
}

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** A path through the places that are known; null when fewer than two of them are. */
export function buildPath(names: readonly string[]): GeoPath | null {
  const known = names.map((name) => placeName(name)).filter((name): name is string => name !== null);
  if (known.length < 2) return null;
  const points = known.map((name) => PLACES[name]);
  const cumulativeKm = [0];
  for (let i = 1; i < points.length; i++) cumulativeKm.push(cumulativeKm[i - 1] + distanceKm(points[i - 1], points[i]));
  return { points, names: known, cumulativeKm, lengthKm: cumulativeKm[cumulativeKm.length - 1] };
}

/**
 * Where a trip runs: through the waypoints of its route, or in a straight line from origin to
 * destination when the route has none (or they are not known places). Null when the trip
 * cannot be placed on the map.
 */
export function tripPath(trip: Trip, waypoints?: readonly string[]): GeoPath | null {
  return (waypoints?.length ? buildPath(waypoints) : null) ?? buildPath([trip.origin.city, trip.destination.city]);
}

/** Closest known place to a position, with the straight-line distance to it. */
export function nearestPlace(position: LatLng): { name: string; km: number } {
  let best = { name: '', km: Infinity };
  for (const [name, point] of Object.entries(PLACES)) {
    const km = distanceKm(position, point);
    if (km < best.km) best = { name, km };
  }
  return best;
}

/** Point at `fraction` (0–1) of the path length. */
export function pointAlong(path: GeoPath, fraction: number): LatLng {
  const target = clamp01(fraction) * path.lengthKm;
  for (let i = 1; i < path.points.length; i++) {
    if (target <= path.cumulativeKm[i]) {
      const segment = path.cumulativeKm[i] - path.cumulativeKm[i - 1];
      const t = segment === 0 ? 0 : (target - path.cumulativeKm[i - 1]) / segment;
      const [a, b] = [path.points[i - 1], path.points[i]];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return path.points[path.points.length - 1];
}

/** Splits the path at `fraction` into the driven part and the part still ahead. */
export function splitPath(path: GeoPath, fraction: number): { done: LatLng[]; ahead: LatLng[] } {
  const target = clamp01(fraction) * path.lengthKm;
  const cut = pointAlong(path, fraction);
  const done: LatLng[] = [];
  const ahead: LatLng[] = [cut];
  path.points.forEach((point, i) => (path.cumulativeKm[i] < target ? done : ahead).push(point));
  done.push(cut);
  return { done, ahead };
}

/** Fraction of the path at which the named place lies, or null when it is not on the path. */
export function fractionOfPlace(path: GeoPath, place: string): number | null {
  const index = path.names.lastIndexOf(placeName(place) ?? place);
  return index < 0 || path.lengthKm === 0 ? null : path.cumulativeKm[index] / path.lengthKm;
}

export const TRACKED_TRIP_STATUSES: readonly TripStatus[] = ['preparing', 'in_transit', 'delayed'];

/**
 * Estimated position of a trip at instant `nowMs`. Trips move at a constant pace between their
 * (actual or planned) departure and the planned duration; delayed trips stay where the delay
 * was reported; trips in preparation load at the origin until their planned departure.
 */
export function trackTrip(trip: Trip, nowMs: number, waypoints?: readonly string[]): TrackedUnit {
  const path = tripPath(trip, waypoints);
  const plannedStart = Date.parse(trip.plannedDeparture);
  const durationMs = Math.max(Date.parse(trip.plannedArrival) - plannedStart, 1);
  const start = trip.actualDeparture ? Date.parse(trip.actualDeparture) : plannedStart;
  const averageSpeed = trip.plannedDistanceKm / (durationMs / 3_600_000);

  let phase: TrackingPhase;
  let progress: number;
  if (trip.status === 'delayed') {
    const delayEvent = [...trip.timeline].reverse().find((event) => event.type === 'delay');
    const located = path && delayEvent ? fractionOfPlace(path, delayEvent.location) : null;
    phase = 'stopped';
    progress = located ?? clamp01((nowMs - start) / durationMs) * 0.5;
  } else if (nowMs < start) {
    phase = 'loading';
    progress = 0;
  } else {
    progress = clamp01((nowMs - start) / durationMs);
    phase = progress >= 1 ? 'arrived' : 'moving';
  }

  const position = path ? pointAlong(path, progress) : (findPlace(trip.origin.city) ?? [0, 0]);
  return {
    driverId: trip.driverId,
    vehicleId: trip.vehicleId,
    trip,
    phase,
    position,
    progress,
    path,
    remainingKm: Math.max(0, trip.plannedDistanceKm * (1 - progress)),
    speedKmh: phase === 'moving' ? averageSpeed : 0,
    etaMs: phase === 'moving' || phase === 'loading' ? Math.max(start, nowMs) + durationMs * (1 - progress) : null,
  };
}

/** Trips in preparation, in transit or delayed — the ones a driver is committed to. */
export function activeTrackableTrips(trips: readonly Trip[]): Trip[] {
  return trips.filter((trip) => TRACKED_TRIP_STATUSES.includes(trip.status));
}

export interface FleetPositions {
  units: TrackedUnit[];
  /** Active trips whose origin and destination are not known places: they cannot be drawn. */
  unlocatedTrips: Trip[];
  /** On-duty drivers without a trip whose town is not a known place. */
  unlocatedDrivers: Driver[];
}

/**
 * Every on-duty driver with an estimated position: drivers on an active trip follow it, the
 * others wait in their home town. Drivers on leave or inactive are not tracked; what cannot be
 * placed on the map is returned apart, so the screen can say how much is missing.
 */
export function trackFleet(trips: readonly Trip[], drivers: readonly Driver[], nowMs: number, waypointsOf: WaypointsOf = NO_WAYPOINTS): FleetPositions {
  const active = activeTrackableTrips(trips);
  const units: TrackedUnit[] = [];
  const unlocatedTrips: Trip[] = [];
  for (const trip of active) {
    const waypoints = waypointsOf(trip.routeId);
    if (tripPath(trip, waypoints)) units.push(trackTrip(trip, nowMs, waypoints));
    else unlocatedTrips.push(trip);
  }
  const busy = new Set(active.map((trip) => trip.driverId));
  const idle = drivers.filter((driver) => !busy.has(driver.id) && (driver.status === 'active' || driver.status === 'on_trip'));

  // Spread drivers waiting in the same town on a small ring so their markers do not overlap.
  const perTown = new Map<string, number>();
  const unlocatedDrivers: Driver[] = [];
  for (const driver of idle) {
    const town = placeName(driver.city);
    if (!town) {
      unlocatedDrivers.push(driver);
      continue;
    }
    const slot = perTown.get(town) ?? 0;
    perTown.set(town, slot + 1);
    const [lat, lng] = PLACES[town];
    const angle = slot * 2.4;
    const radius = slot === 0 ? 0 : 0.035 + 0.012 * Math.floor(slot / 6);
    units.push({
      driverId: driver.id,
      vehicleId: driver.assignedVehicleId,
      trip: null,
      phase: 'idle',
      position: [lat + Math.sin(angle) * radius, lng + Math.cos(angle) * radius],
      progress: 0,
      path: null,
      remainingKm: 0,
      speedKmh: 0,
      etaMs: null,
    });
  }
  return { units, unlocatedTrips, unlocatedDrivers };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
