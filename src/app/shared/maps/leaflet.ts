import type * as Leaflet from 'leaflet';

// Standard OpenStreetMap tiles; the dark theme darkens them with a CSS filter (mixin `leaflet-theme`).
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** Loaded only where there is a map to show. */
export async function loadLeaflet(): Promise<typeof Leaflet> {
  const module = await import('leaflet');
  // Leaflet is CommonJS/UMD: the production bundle exposes it only as the default export,
  // while the dev server also adds named exports. Use whichever exists.
  return (module as unknown as { default?: typeof Leaflet }).default ?? module;
}

export function streetTiles(L: typeof Leaflet): Leaflet.TileLayer {
  return L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 });
}

export function googleMapsUrl([latitude, longitude]: readonly [number, number]): string {
  return `https://www.google.com/maps?q=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}
