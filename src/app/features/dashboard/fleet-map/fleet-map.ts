import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type * as Leaflet from 'leaflet';
import { createQuery } from '../../../core/data-access/query';
import { refreshEvery } from '../../../core/data-access/refresh-timer';
import { TripPositionRepository, TripRepository } from '../../../core/data-access/repositories';
import { TRACKED_TRIP_STATUSES, TrackingPhase, splitPath, trackFleet } from '../../../core/domain/fleet-tracking';
import { DEFAULT_MAP_BOUNDS } from '../../../core/domain/places';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { FormatService } from '../../../core/formatting/format.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { ClockService } from '../../../core/services/clock.service';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { loadLeaflet, streetTiles } from '../../../shared/maps/leaflet';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { TooltipDirective } from '../../../shared/ui/tooltip/tooltip.directive';
import { DriverPopup } from './driver-popup/driver-popup';
import { UnitView } from './fleet-map.model';
import { ErrorLogService } from '../../../core/services/error-log.service';

/** Clock milliseconds per real millisecond. */
const SPEEDS = [1, 60, 600, 3600] as const;
const TICK_MS = 200;
/** Drivers share a position every 5 minutes. */
const REFRESH_MS = 60_000;

const PHASE_ORDER: readonly TrackingPhase[] = ['moving', 'still', 'silent', 'stopped', 'loading', 'arrived', 'idle'];
const PHASE_BADGE: Record<TrackingPhase, string> = {
  moving: 'badge--accent',
  still: 'badge--info',
  silent: '',
  stopped: 'badge--danger',
  loading: 'badge--warning',
  arrived: 'badge--success',
  idle: '',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

interface UnitLayers {
  marker: Leaflet.Marker;
  iconKey: string;
  done: Leaflet.Polyline | null;
  ahead: Leaflet.Polyline | null;
}

/**
 * Map of where every on-duty driver is: the position they shared from the Driver app while it is
 * recent, marked as GPS, and otherwise an estimate from the trip, its schedule and the waypoints
 * of its route (see core/domain/fleet-tracking.ts), on a clock that can be paused and accelerated
 * to look ahead.
 */
@Component({
  selector: 'app-fleet-map',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, EmptyState, Icon, TooltipDirective, DriverPopup],
  templateUrl: './fleet-map.html',
  styleUrl: './fleet-map.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FleetMap {
  private readonly errors = inject(ErrorLogService);
  private readonly directory = inject(EntityDirectory);
  private readonly tripRepo = inject(TripRepository);
  private readonly positionRepo = inject(TripPositionRepository);
  private readonly format = inject(FormatService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(TranslationService);
  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');

  protected readonly speeds = SPEEDS;
  protected readonly phases = PHASE_ORDER;
  /** Only the trips a driver is committed to right now. */
  private readonly tripsQuery = createQuery(
    () => this.tripRepo.changes(),
    () => this.tripRepo.list({ statuses: [...TRACKED_TRIP_STATUSES], withTimeline: false }),
  );
  private readonly trips = computed(() => this.tripsQuery.value()?.items ?? []);
  private readonly refresh = refreshEvery(REFRESH_MS);
  private readonly positionsQuery = createQuery(
    () => ({ tripIds: this.trips().map((trip) => trip.id), refresh: this.refresh() }),
    ({ tripIds }) => this.positionRepo.latest(tripIds),
  );
  private readonly lastPositions = computed(() => new Map((this.positionsQuery.value() ?? []).map((position) => [position.tripId, position])));
  protected readonly loading = computed(() => this.directory.loading() || this.tripsQuery.initialLoading());

  private readonly startMs = Date.parse(this.clock.now());
  protected readonly simMs = signal(this.startMs);
  private readonly chosenSpeed = signal<number | null>(null);
  /** Where drivers really are is worth seeing as it is; a schedule only says something looking ahead. */
  protected readonly speed = computed(() => this.chosenSpeed() ?? (this.lastPositions().size ? 1 : 600));
  protected readonly playing = signal(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  protected readonly selectedId = signal<string | null>(null);
  /** Driver whose popup is open. */
  protected readonly popupId = signal<string | null>(null);
  /** Driver the map keeps centred on as the simulation runs. */
  protected readonly followId = signal<string | null>(null);
  protected readonly mapState = signal<'loading' | 'ready' | 'error'>('loading');

  protected readonly simTime = computed(() => new Date(this.simMs()).toISOString());

  private readonly positions = computed(() => {
    const routes = this.directory.routeById();
    const last = this.lastPositions();
    return trackFleet(
      this.trips(),
      this.directory.drivers(),
      this.simMs(),
      (routeId) => (routeId ? routes.get(routeId)?.waypoints : undefined),
      (tripId) => last.get(tripId),
    );
  });

  protected readonly units = computed<UnitView[]>(() =>
    this.positions()
      .units.sort((a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase))
      .map((unit) => {
        const driver = this.directory.driver(unit.driverId);
        return {
          unit,
          name: this.directory.driverName(unit.driverId),
          initials: driver ? `${driver.firstName[0]}${driver.lastName[0]}` : '?',
          plate: this.directory.plate(unit.vehicleId),
          place: unit.trip ? this.directory.routeLabel(unit.trip) : (driver?.city ?? '—'),
          badge: PHASE_BADGE[unit.phase],
          gpsTime: unit.live && unit.lastPosition ? this.format.date(unit.lastPosition.recordedAt, 'time') : null,
        };
      }),
  );

  protected readonly popupView = computed(() => this.units().find((view) => view.unit.driverId === this.popupId()) ?? null);
  protected readonly followedView = computed(() => this.units().find((view) => view.unit.driverId === this.followId()) ?? null);

  /** Active trips and waiting drivers in places the map does not know: they are not drawn. */
  protected readonly unlocated = computed(() => this.positions().unlocatedTrips.length + this.positions().unlocatedDrivers.length);
  protected readonly activeTripsQuery = { status: 'preparing,in_transit,delayed' };

  protected readonly counts = computed(() => {
    const counts = Object.fromEntries(PHASE_ORDER.map((phase) => [phase, 0])) as Record<TrackingPhase, number>;
    for (const { unit } of this.units()) counts[unit.phase]++;
    return counts;
  });

  private leaflet: typeof Leaflet | null = null;
  private map: Leaflet.Map | null = null;
  /** The map is fitted to the fleet once, when the first positions are known. */
  private fitted = false;
  private readonly layers = new Map<string, UnitLayers>();

  constructor() {
    const destroyRef = inject(DestroyRef);

    effect((onCleanup) => {
      if (!this.playing()) return;
      const timer = setInterval(() => this.simMs.update((ms) => ms + TICK_MS * this.speed()), TICK_MS);
      onCleanup(() => clearInterval(timer));
    });

    afterNextRender(() => {
      let resize: ResizeObserver | null = null;
      loadLeaflet()
        .then((L) => {
          if (this.map || !this.canvas()) return;
          this.leaflet = L;
          this.map = L.map(this.canvas().nativeElement, { zoomControl: true, attributionControl: true, minZoom: 4, maxZoom: 13 });
          streetTiles(L).addTo(this.map);
          this.map.fitBounds(L.latLngBounds(DEFAULT_MAP_BOUNDS.southWest, DEFAULT_MAP_BOUNDS.northEast));
          resize = new ResizeObserver(() => this.map?.invalidateSize());
          resize.observe(this.canvas().nativeElement);
          // Panning by hand takes over from "follow on map".
          this.map.on('dragstart', () => this.followId.set(null));
          this.mapState.set('ready');
        })
        .catch((error: unknown) => {
          this.errors.report(error, 'dashboard.map');
          this.mapState.set('error');
        });
      destroyRef.onDestroy(() => {
        resize?.disconnect();
        this.map?.remove();
        this.map = null;
      });
    });

    effect(() => {
      const units = this.units();
      const selected = this.selectedId();
      if (this.mapState() !== 'ready' || this.loading()) return;
      this.syncLayers(units, selected);
      if (!this.fitted) {
        this.fitted = true;
        this.fitFleet();
      }
      const followed = this.followedView();
      if (followed) this.map?.panTo(followed.unit.position, { animate: false });
    });
  }

  protected togglePlay(): void {
    this.playing.update((playing) => !playing);
  }

  protected reset(): void {
    this.simMs.set(Date.parse(this.clock.now()));
  }

  /** Highlights the driver, centres the map on them and opens their popup. */
  protected open(driverId: string): void {
    this.selectedId.set(driverId);
    this.popupId.set(driverId);
    if (this.followId() !== driverId) this.followId.set(null);
    const view = this.units().find((item) => item.unit.driverId === driverId);
    if (view && this.map) this.map.flyTo(view.unit.position, Math.max(this.map.getZoom(), 7), { duration: 0.8 });
  }

  protected closePopup(): void {
    this.popupId.set(null);
  }

  /** Toggles "follow on map" for a driver and closes the popup so the map is visible. */
  protected toggleFollow(driverId: string): void {
    const follow = this.followId() !== driverId;
    this.followId.set(follow ? driverId : null);
    this.selectedId.set(driverId);
    this.popupId.set(null);
    const view = this.units().find((item) => item.unit.driverId === driverId);
    if (follow && view && this.map) this.map.setView(view.unit.position, Math.max(this.map.getZoom(), 8));
  }

  protected stopFollowing(): void {
    this.followId.set(null);
  }

  protected fitAll(): void {
    this.selectedId.set(null);
    this.followId.set(null);
    this.fitFleet();
  }

  protected chooseSpeed(speed: number): void {
    this.chosenSpeed.set(speed);
  }

  protected speedLabel(speed: number): string {
    return `${speed}×`;
  }

  private syncLayers(units: UnitView[], selected: string | null): void {
    const L = this.leaflet!;
    const map = this.map!;
    const seen = new Set<string>();

    for (const view of units) {
      const { unit } = view;
      seen.add(unit.driverId);
      const isSelected = unit.driverId === selected;
      const dimmed = selected !== null && !isSelected;
      let layers = this.layers.get(unit.driverId);

      if (!layers) {
        // A placeholder divIcon avoids Leaflet's default image icon; the real one is set below.
        const icon = L.divIcon({ className: 'fleet-pin-host', iconSize: [28, 28] });
        const marker = L.marker(unit.position, { icon, title: `${view.name} · ${view.plate}`, riseOnHover: true })
          .bindTooltip('', { direction: 'top', offset: [0, -14] })
          .on('click', () => this.open(unit.driverId))
          .addTo(map);
        layers = { marker, iconKey: '', done: null, ahead: null };
        if (unit.path) {
          layers.ahead = L.polyline([], { className: 'fleet-route fleet-route--ahead', interactive: false }).addTo(map);
          layers.done = L.polyline([], { className: `fleet-route fleet-route--done fleet-route--${unit.phase}`, interactive: false }).addTo(map);
        }
        this.layers.set(unit.driverId, layers);
      }

      layers.marker.setLatLng(unit.position);
      const iconKey = `${unit.phase}|${isSelected}|${dimmed}|${view.gpsTime}`;
      if (iconKey !== layers.iconKey) {
        layers.iconKey = iconKey;
        const source = view.gpsTime ? this.i18n.t('dashboard.map.gpsAt', { time: view.gpsTime }) : this.i18n.t('dashboard.map.simulated');
        layers.marker.setTooltipContent(`<strong>${escapeHtml(view.name)}</strong><br>${escapeHtml(`${view.plate} · ${view.place}`)}<br>${escapeHtml(source)}`);
        layers.marker.setIcon(
          L.divIcon({
            className: 'fleet-pin-host',
            html: `<span class="fleet-pin fleet-pin--${unit.phase}${view.gpsTime ? ' is-live' : ''}${isSelected ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}">${escapeHtml(view.initials)}</span>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
        );
        layers.marker.setZIndexOffset(isSelected ? 1000 : unit.phase === 'idle' ? -100 : 0);
        const state = `${isSelected ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}`;
        layers.done?.getElement()?.setAttribute('class', `fleet-route fleet-route--done fleet-route--${unit.phase}${state}`);
        layers.ahead?.getElement()?.setAttribute('class', `fleet-route fleet-route--ahead${state}`);
      }

      if (unit.path && layers.done && layers.ahead) {
        const { done, ahead } = splitPath(unit.path, unit.progress);
        layers.done.setLatLngs(done);
        layers.ahead.setLatLngs(ahead);
        if (isSelected) layers.done.bringToFront();
      }
    }

    for (const [driverId, layers] of this.layers) {
      if (seen.has(driverId)) continue;
      layers.marker.remove();
      layers.done?.remove();
      layers.ahead?.remove();
      this.layers.delete(driverId);
    }
  }

  /** Shows every unit and the routes they are on; the whole country when there is nothing to show. */
  private fitFleet(): void {
    const L = this.leaflet;
    if (!this.map || !L) return;
    const points = untracked(this.units).flatMap(({ unit }) => [unit.position, ...(unit.path?.points ?? [])]);
    const bounds = points.length ? L.latLngBounds(points) : L.latLngBounds(DEFAULT_MAP_BOUNDS.southWest, DEFAULT_MAP_BOUNDS.northEast);
    this.map.fitBounds(bounds, { padding: [24, 24], maxZoom: 9 });
  }

  protected phaseLabel(phase: TrackingPhase): string {
    return this.i18n.t(`dashboard.map.phases.${phase}`);
  }
}
