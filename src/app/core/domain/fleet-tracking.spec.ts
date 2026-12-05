import { Driver, Trip } from '../models';
import { buildPath, nearestPlace, tripPath, fractionOfPlace, pointAlong, splitPath, trackFleet, trackTrip } from './fleet-tracking';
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
