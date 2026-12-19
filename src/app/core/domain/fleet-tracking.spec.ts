import { Driver, Trip, TripPosition } from '../models';
import { buildPath, fractionNear, nearestPlace, tripPath, fractionOfPlace, pointAlong, splitPath, trackFleet, trackTrip } from './fleet-tracking';
import { PLACES, findPlace, placeName } from './places';

const trip = (overrides: Partial<Trip>) =>
  ({
    id: 'trp1',
    driverId: 'd1',
    vehicleId: 'v1',
    routeId: 'r-bei-chi',
    origin: { city: 'Beira', country: 'MZ', site: '' },
    destination: { city: 'Chimoio', country: 'MZ', site: '' },
    plannedDistanceKm: 200,
    plannedDeparture: '2026-10-24T08:00:00+02:00',
    plannedArrival: '2026-10-24T12:00:00+02:00',
    actualDeparture: '2026-10-24T08:00:00+02:00',
    status: 'in_transit',
    timeline: [],
    ...overrides,
  }) as Trip;

const at = (time: string) => Date.parse(`2026-10-24T${time}:00+02:00`);

describe('fleet tracking', () => {
  it('finds places whatever the accents, the case or the name used', () => {
    expect(findPlace('chokwe')).toEqual(PLACES['Chókwè']);
    expect(findPlace('  MAPUTO ')).toEqual(PLACES['Maputo']);
    expect(placeName('Johannesburg')).toBe('Joanesburgo');
    expect(placeName('Muxúnguè')).toBe('Muxúngue');
    expect(findPlace('Nowhere')).toBeUndefined();
    expect(findPlace(null)).toBeUndefined();
    for (const [name, [lat, lng]] of Object.entries(PLACES)) {
      // Southern and eastern Africa: a typo in a coordinate would put a place in the sea or in another continent.
      expect(lat, name).toBeGreaterThan(-31);
      expect(lat, name).toBeLessThan(-6);
      expect(lng, name).toBeGreaterThan(27);
      expect(lng, name).toBeLessThan(41);
    }
  });

  it('follows the waypoints of the route, or a straight line without them', () => {
    const viaInchope = tripPath(trip({}), ['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio'])!;
    expect(viaInchope.names).toEqual(['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio']);

    const straight = tripPath(trip({}))!;
    expect(straight.names).toEqual(['Beira', 'Chimoio']);
    expect(straight.lengthKm).toBeLessThan(viaInchope.lengthKm);

    // Unknown waypoints are skipped; with fewer than two known, origin and destination are used.
    expect(tripPath(trip({}), ['Beira', 'Somewhere', 'Chimoio'])!.names).toEqual(['Beira', 'Chimoio']);
    expect(tripPath(trip({}), ['Somewhere', 'Elsewhere'])!.names).toEqual(['Beira', 'Chimoio']);
    expect(tripPath(trip({ origin: { city: 'Somewhere', country: 'MZ', site: '' } }))).toBeNull();
  });

  it('tracks trips anywhere there are known places, and sets apart what cannot be placed', () => {
    const southern = trip({
      id: 's',
      driverId: 'd2',
      routeId: 'jnb',
      origin: { city: 'Maputo', country: 'MZ', site: '' },
      destination: { city: 'Johannesburg', country: 'ZA', site: '' },
    });
    const lost = trip({ id: 'l', driverId: 'd3', routeId: null, destination: { city: 'Somewhere', country: 'MZ', site: '' } });
    const waypointsOf = (routeId: string | null) => (routeId === 'jnb' ? ['Maputo', 'Ressano Garcia', 'Nelspruit', 'Joanesburgo'] : undefined);

    const fleet = trackFleet([southern, lost], [], at('10:00'), waypointsOf);
    expect(fleet.units.map((unit) => unit.driverId)).toEqual(['d2']);
    expect(fleet.units[0].path?.names).toEqual(['Maputo', 'Ressano Garcia', 'Nelspruit', 'Joanesburgo']);
    expect(fleet.unlocatedTrips.map((item) => item.id)).toEqual(['l']);
  });

  describe('with a position the driver shared', () => {
    const ROUTE = ['Beira', 'Inchope', 'Chimoio'];
    /** A little north of the straight line: the road is not the line. */
    const shared = (time: string, [latitude, longitude] = [-19.15, 33.95]) =>
      ({ tripId: 'trp1', latitude, longitude, accuracyM: 12, recordedAt: new Date(at(time)).toISOString() }) as TripPosition;

    it('finds how far along the path it is', () => {
      const path = buildPath(ROUTE)!;
      expect(fractionNear(path, PLACES['Beira'])).toBeCloseTo(0);
      expect(fractionNear(path, PLACES['Inchope'])).toBeCloseTo(path.cumulativeKm[1] / path.lengthKm);
      expect(fractionNear(path, PLACES['Chimoio'])).toBeCloseTo(1);
      expect(fractionNear(path, pointAlong(path, 0.3))).toBeCloseTo(0.3, 2);
      expect(fractionNear(path, PLACES['Maputo'])).toBeGreaterThanOrEqual(0);
    });

    it('is exactly there while it is recent, whatever the schedule says', () => {
      const unit = trackTrip(trip({}), at('09:10'), ROUTE, shared('09:00'));
      expect(unit).toMatchObject({ live: true, phase: 'moving', position: [-19.15, 33.95] });
      const planned = trackTrip(trip({}), at('09:10'), ROUTE);
      expect(planned).toMatchObject({ live: false, lastPosition: null });
      expect(unit.progress).toBeGreaterThan(planned.progress);
      expect(unit.etaMs!).toBeLessThan(planned.etaMs!);
    });

    it('stands where the phone stands', () => {
      const standing = { ...shared('09:00'), speedKmh: 0 };
      expect(trackTrip(trip({}), at('09:10'), ROUTE, standing)).toMatchObject({ live: true, phase: 'still', speedKmh: 0, etaMs: null });
      expect(trackTrip(trip({}), at('09:10'), ROUTE, { ...standing, speedKmh: 62 }).phase).toBe('moving');
      // A phone that does not say how fast it goes is not said to stand.
      expect(trackTrip(trip({}), at('09:10'), ROUTE, { ...standing, speedKmh: null }).phase).toBe('moving');
    });

    it('stays there when nothing more comes: movement is not made up', () => {
      const seen = trackTrip(trip({}), at('09:00'), ROUTE, shared('09:00'));
      const later = trackTrip(trip({}), at('09:30'), ROUTE, shared('09:00'));
      expect(later).toMatchObject({ live: false, phase: 'silent', position: [-19.15, 33.95], etaMs: null });
      expect(later.lastPosition).not.toBeNull();
      expect(later.progress).toBeCloseTo(seen.progress);
      const end = trackTrip(trip({}), at('15:00'), ROUTE, shared('09:00'));
      expect(end).toMatchObject({ phase: 'silent', position: [-19.15, 33.95] });
    });

    it('stands where it was last seen during a delay, unless the delay was reported later elsewhere', () => {
      const delayed = (timestamp: string) =>
        trip({
          status: 'delayed',
          timeline: [{ id: 'e', type: 'delay', timestamp: new Date(at(timestamp)).toISOString(), location: 'Chimoio' }] as unknown as Trip['timeline'],
        });
      expect(trackTrip(delayed('08:50'), at('10:00'), ROUTE, shared('09:00'))).toMatchObject({ phase: 'stopped', live: false, position: [-19.15, 33.95] });
      expect(trackTrip(delayed('09:30'), at('10:00'), ROUTE, shared('09:00')).position).toEqual(PLACES['Chimoio']);
    });

    it('does not move a driver who has arrived, or who has not left', () => {
      expect(trackTrip(trip({ driverStep: 'arrived' }), at('09:30'), ROUTE, shared('08:30'))).toMatchObject({ phase: 'arrived', position: PLACES['Chimoio'] });
      expect(trackTrip(trip({ status: 'preparing', actualDeparture: null }), at('07:00'), ROUTE, shared('06:59'))).toMatchObject({
        phase: 'loading',
        live: false,
        lastPosition: null,
      });
    });

    it('draws a trip between places the map does not know', () => {
      const nowhere = { city: 'Somewhere', country: 'MZ', site: '' } as Trip['origin'];
      const lost = trip({ origin: nowhere, destination: nowhere });
      const fleet = trackFleet([lost], [], at('09:05'), undefined, () => shared('09:00'));
      expect(fleet.unlocatedTrips).toEqual([]);
      expect(fleet.units[0]).toMatchObject({ live: true, path: null, position: [-19.15, 33.95] });
    });
  });

  it('shows each driver once, on the trip they are on', () => {
    const next = trip({ id: 'next', status: 'preparing', actualDeparture: null, plannedDeparture: '2026-10-24T07:00:00+02:00' });
    const afterNext = trip({ id: 'afterNext', status: 'preparing', actualDeparture: null, plannedDeparture: '2026-10-25T07:00:00+02:00' });
    const shown = (...trips: Trip[]) => trackFleet(trips, [], at('09:00')).units.map((unit) => unit.trip?.id);
    expect(shown(next, trip({}))).toEqual(['trp1']);
    expect(shown(trip({}), next)).toEqual(['trp1']);
    expect(shown(afterNext, next)).toEqual(['next']);
    expect(shown(next, trip({ id: 'other', driverId: 'd2' }))).toEqual(['next', 'other']);
  });

  it('finds the nearest place to a position', () => {
    expect(nearestPlace(PLACES['Chimoio'])).toEqual({ name: 'Chimoio', km: 0 });
    const near = nearestPlace([-19.15, 33.5]);
    expect(near.name).toBe('Chimoio');
    expect(near.km).toBeGreaterThan(0);
  });

  it('interpolates along the path and splits it at the cut point', () => {
    const path = buildPath(['Beira', 'Dondo', 'Nhamatanda'])!;
    expect(pointAlong(path, 0)).toEqual(PLACES['Beira']);
    expect(pointAlong(path, 1)).toEqual(PLACES['Nhamatanda']);
    expect(fractionOfPlace(path, 'Dondo')).toBeCloseTo(path.cumulativeKm[1] / path.lengthKm);

    const { done, ahead } = splitPath(path, 0.5);
    expect(done[0]).toEqual(PLACES['Beira']);
    expect(done[done.length - 1]).toEqual(ahead[0]);
    expect(ahead[ahead.length - 1]).toEqual(PLACES['Nhamatanda']);
  });

  it('moves a trip in transit at a constant pace and stops it on arrival', () => {
    const half = trackTrip(trip({}), at('10:00'), ['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio']);
    expect(half.phase).toBe('moving');
    expect(half.progress).toBeCloseTo(0.5);
    expect(half.remainingKm).toBeCloseTo(100);
    expect(half.speedKmh).toBeCloseTo(50);
    expect(half.etaMs).toBe(at('12:00'));

    const done = trackTrip(trip({}), at('13:00'));
    expect(done.phase).toBe('arrived');
    expect(done.position).toEqual(PLACES['Chimoio']);
  });

  it('keeps trips in preparation loading at the origin until departure', () => {
    const prep = trip({ status: 'preparing', actualDeparture: null });
    expect(trackTrip(prep, at('07:00'))).toMatchObject({ phase: 'loading', progress: 0, position: PLACES['Beira'] });
    expect(trackTrip(prep, at('09:00')).phase).toBe('moving');
  });

  it('holds delayed trips where the delay was reported', () => {
    const delayed = trip({
      status: 'delayed',
      timeline: [{ id: 'e1', timestamp: '', type: 'delay', status: 'delayed', location: 'Inchope', note: '' }],
    });
    const unit = trackTrip(delayed, at('11:00'), ['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio']);
    expect(unit.phase).toBe('stopped');
    expect(unit.position).toEqual(PLACES['Inchope']);
    expect(unit.speedKmh).toBe(0);
  });

  it('parks on-duty drivers without an active trip in their town', () => {
    const drivers = [
      { id: 'd1', status: 'on_trip', city: 'Beira' },
      { id: 'd2', status: 'active', city: 'Tete', assignedVehicleId: 'v2' },
      { id: 'd3', status: 'on_leave', city: 'Tete' },
      { id: 'd4', status: 'active', city: 'Nowhere', assignedVehicleId: null },
    ] as Driver[];
    const { units, unlocatedDrivers } = trackFleet([trip({}), trip({ id: 'old', driverId: 'd9', status: 'completed' })], drivers, at('10:00'));
    expect(units.map((u) => [u.driverId, u.phase])).toEqual([
      ['d1', 'moving'],
      ['d2', 'idle'],
    ]);
    expect(units[1].position).toEqual(PLACES['Tete']);
    // A driver in a town the map does not know is not parked somewhere else.
    expect(unlocatedDrivers.map((driver) => driver.id)).toEqual(['d4']);
  });
});
