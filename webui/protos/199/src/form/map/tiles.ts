import type { Leaflet, LeafletMap } from "./leaflet";

export const ZOOM = { minZoom: 2, maxZoom: 19 };

/** Карта OpenStreetMap. Первые тайлы не пришли — карта недоступна. */
export function addTiles(L: Leaflet, map: LeafletMap, onFail: () => void) {
  let loaded = 0;
  let failed = 0;
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: ZOOM.maxZoom,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);
  tiles.on("tileload", () => {
    loaded++;
  });
  tiles.on("tileerror", () => {
    failed++;
    if (!loaded && failed >= 3) onFail();
  });
}
/** Карту можно прокрутить дальше края мира: координаты — те же, что внутри него. */
export const insideWorld = (lat: number, lon: number) => ({
  lat: Math.min(90, Math.max(-90, lat)),
  lon: lon >= -180 && lon <= 180 ? lon : ((((lon + 180) % 360) + 360) % 360) - 180,
});
