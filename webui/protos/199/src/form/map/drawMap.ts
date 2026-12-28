import type { LatLng, Leaflet } from "./leaflet";

/** Точка и азимут камеры. */
export interface Spot {
  lat: number;
  lon: number;
  azimuth: number;
}
interface Options {
  box: HTMLElement;
  center: { lat: number; lon: number; zoom: number };
  spot: Spot | null;
  azimuth: number;
  onMove: (spot: Spot) => void;
  /** Тайлы не пришли */
  onFail: () => void;
}
export interface SpotMap {
  put: (lat: number, lon: number) => void;
  look: (lat: number, lon: number, bounds?: readonly number[]) => void;
  remove: () => void;
}
const ARROW = 64;
const RAD = Math.PI / 180;
export const turn = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360;

/** Карта: щелчок ставит точку, ручка на конце стрелки задаёт азимут. */
export function drawMap(L: Leaflet, { box, center, spot, azimuth, onMove, onFail }: Options): SpotMap {
  let now: Spot | null = spot;
  let angle = azimuth;
  let loaded = 0;
  let failed = 0;
  const map = L.map(box, { center: [center.lat, center.lon], zoom: center.zoom, minZoom: 2, maxZoom: 19 });
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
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
  // Атрибуты SVG не читают var(): цвета берём готовыми
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue("--one-accent").trim() || "currentColor";
  const onAccent = css.getPropertyValue("--one-accent-on").trim() || "Canvas";
  const zero = [0, 0] as const;
  const dot = L.circleMarker(zero, {
    radius: 7,
    color: onAccent,
    weight: 2,
    fillColor: accent,
    fillOpacity: 1,
    interactive: false,
  });
  const line = L.polyline([zero, zero], { color: accent, weight: 3, interactive: false });
  const icon = L.divIcon({ className: "geo-handle", html: "", iconSize: [16, 16], iconAnchor: [8, 8] });
  const handle = L.marker(zero, { draggable: true, keyboard: false, icon });
  const draw = () => {
    if (!now) return;
    const from = [now.lat, now.lon] as const;
    const p = map.latLngToLayerPoint(from);
    const r = angle * RAD;
    const end = map.layerPointToLatLng(L.point(p.x + ARROW * Math.sin(r), p.y - ARROW * Math.cos(r)));
    dot.setLatLng(from);
    line.setLatLngs([from, end]);
    handle.setLatLng(end);
  };
  const put = (lat: number, lon: number) => {
    const inside = lon >= -180 && lon <= 180 ? lon : ((lon + 540) % 360) - 180;
    now = { lat: Math.min(90, Math.max(-90, lat)), lon: inside, azimuth: angle };
    if (!map.hasLayer(dot)) for (const layer of [dot, line, handle]) layer.addTo(map);
    draw();
    onMove(now);
  };
  const aim = (to: LatLng) => {
    if (!now) return;
    const p = map.latLngToLayerPoint([now.lat, now.lon]);
    const h = map.latLngToLayerPoint(to);
    if (h.x === p.x && h.y === p.y) return;
    angle = turn(Math.atan2(h.x - p.x, p.y - h.y) / RAD);
    now = { ...now, azimuth: angle };
    line.setLatLngs([[now.lat, now.lon], to]);
    onMove(now);
  };
  map.on("click", (e) => put(e.latlng.lat, e.latlng.lng));
  map.on("zoomend", draw);
  handle.on("drag", (e) => aim(e.target.getLatLng()));
  handle.on("dragend", draw);
  if (now) put(now.lat, now.lon);
  // Окно ещё раскрывается: размер карты известен чуть позже
  const timer = setTimeout(() => map.invalidateSize(), 50);
  return {
    put,
    look: (lat, lon, bounds) => {
      const [south, north, west, east] = bounds ?? [];
      if (south === undefined || north === undefined || west === undefined || east === undefined)
        map.setView([lat, lon], 17);
      else
        map.fitBounds(
          [
            [south, west],
            [north, east],
          ],
          { maxZoom: 17 },
        );
      put(lat, lon);
    },
    remove: () => {
      clearTimeout(timer);
      map.remove();
    },
  };
}
