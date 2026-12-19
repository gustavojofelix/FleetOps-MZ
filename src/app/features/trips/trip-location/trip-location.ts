import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import type * as Leaflet from 'leaflet';
import { createQuery } from '../../../core/data-access/query';
import { refreshEvery } from '../../../core/data-access/refresh-timer';
import { TripPositionRepository } from '../../../core/data-access/repositories';
import { IN_PLACE_KM, LatLng, nearestPlace } from '../../../core/domain/fleet-tracking';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { googleMapsUrl, loadLeaflet, streetTiles } from '../../../shared/maps/leaflet';
import { Icon } from '../../../shared/ui/icon/icon';

const REFRESH_MS = 60_000;

interface TrackMap {
  element: HTMLElement;
  map: Leaflet.Map;
  line: Leaflet.Polyline;
  marker: Leaflet.CircleMarker;
  resize: ResizeObserver;
}

/** Where the driver was, from the positions shared in the Driver app; nothing while there are none. */
@Component({
  selector: 'app-trip-location',
  imports: [TranslatePipe, ...FORMAT_PIPES, Icon],
  templateUrl: './trip-location.html',
  styleUrl: './trip-location.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripLocation {
  readonly tripId = input.required<string>();

  private readonly repository = inject(TripPositionRepository);
  private readonly errors = inject(ErrorLogService);
  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly refresh = refreshEvery(REFRESH_MS);

  private readonly query = createQuery(
    () => ({ tripId: this.tripId(), refresh: this.refresh() }),
    ({ tripId }) => this.repository.listForTrip(tripId),
  );
  /** A query keeps its last value while it loads: never show the positions of another trip. */
  private readonly positions = computed(() => (this.query.value() ?? []).filter((position) => position.tripId === this.tripId()));
  protected readonly last = computed(() => this.positions().at(-1) ?? null);
  protected readonly count = computed(() => this.positions().length);
  private readonly path = computed<LatLng[]>(() => this.positions().map(({ latitude, longitude }) => [latitude, longitude]));
  protected readonly place = computed(() => {
    const point = this.path().at(-1);
    return point ? nearestPlace(point) : null;
  });
  protected readonly inPlace = computed(() => (this.place()?.km ?? Infinity) < IN_PLACE_KM);
  protected readonly url = computed(() => {
    const point = this.path().at(-1);
    return point ? googleMapsUrl(point) : '';
  });

  protected readonly mapFailed = signal(false);
  private readonly leaflet = signal<typeof Leaflet | null>(null);
  private track: TrackMap | null = null;

  constructor() {
    let requested = false;
    effect(() => {
      const element = this.canvas()?.nativeElement;
      const path = this.path();
      const L = this.leaflet();
      if (!element || !path.length) {
        this.removeMap();
      } else if (L) {
        this.draw(L, element, path);
      } else if (!requested) {
        requested = true;
        loadLeaflet().then(
          (loaded) => this.leaflet.set(loaded),
          (error: unknown) => {
            this.errors.report(error, 'trips.location');
            this.mapFailed.set(true);
          },
        );
      }
    });
    inject(DestroyRef).onDestroy(() => this.removeMap());
  }

  private draw(L: typeof Leaflet, element: HTMLElement, path: LatLng[]): void {
    const last = path[path.length - 1];
    if (this.track?.element !== element) {
      this.removeMap();
      const map = L.map(element, { minZoom: 4, maxZoom: 17, scrollWheelZoom: false });
      streetTiles(L).addTo(map);
      const line = L.polyline(path, { className: 'trip-track', interactive: false }).addTo(map);
      const marker = L.circleMarker(last, { radius: 8, className: 'trip-track__last', interactive: false }).addTo(map);
      const fit = () => map.fitBounds(line.getBounds(), { padding: [32, 32], maxZoom: 13, animate: false });
      fit();
      const resize = new ResizeObserver(() => {
        map.invalidateSize({ pan: false });
        fit();
      });
      resize.observe(element);
      this.track = { element, map, line, marker, resize };
      return;
    }
    // Where the map was moved to stays; only a position out of sight brings it back.
    const { map, line, marker } = this.track;
    line.setLatLngs(path);
    marker.setLatLng(last);
    if (!map.getBounds().contains(last)) map.panTo(last);
  }

  private removeMap(): void {
    this.track?.resize.disconnect();
    this.track?.map.remove();
    this.track = null;
  }
}
