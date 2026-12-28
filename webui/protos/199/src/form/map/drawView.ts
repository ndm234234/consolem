import type { Leaflet } from "./leaflet";
import { addTiles, insideWorld, ZOOM } from "./tiles";

/** Что показать на карте: центр и масштаб. */
export interface MapView {
  lat: number;
  lon: number;
  zoom: number;
}
interface Options {
  box: HTMLElement;
  view: MapView;
  /** Подписи кнопок «+» и «−» */
  zoomTitles: { zoomInTitle: string; zoomOutTitle: string };
  onMove: (view: MapView) => void;
  /** Тайлы не пришли */
  onFail: () => void;
}
export interface ViewMap {
  look: (lat: number, lon: number, bounds?: readonly number[]) => void;
  remove: () => void;
}
const NEAR = 17;
/** Шесть знаков — это 10 сантиметров: точнее место на карте не выбирают */
const round = (v: number) => Math.round(v * 1e6) / 1e6;

/** Карта, у которой важны центр и масштаб: их меняют, когда тянут карту. */
export function drawView(L: Leaflet, { box, view, zoomTitles, onMove, onFail }: Options): ViewMap {
  const map = L.map(box, { center: [view.lat, view.lon], zoom: view.zoom, zoomControl: false, ...ZOOM });
  L.control.zoom(zoomTitles).addTo(map);
  addTiles(L, map, onFail);
  // Окно ещё раскрывается: размер карты известен чуть позже. До этого карту двигает само окно, а не человек
  const timer = setTimeout(() => {
    map.invalidateSize();
    map.on("moveend", () => {
      const { lat, lng } = map.getCenter();
      const at = insideWorld(lat, lng);
      onMove({ lat: round(at.lat), lon: round(at.lon), zoom: map.getZoom() });
    });
  }, 50);
  return {
    look: (lat, lon, bounds) => {
      const [south, north, west, east] = bounds ?? [];
      if (south === undefined || north === undefined || west === undefined || east === undefined)
        map.setView([lat, lon], NEAR);
      else
        map.fitBounds(
          [
            [south, west],
            [north, east],
          ],
          { maxZoom: NEAR },
        );
    },
    remove: () => {
      clearTimeout(timer);
      map.remove();
    },
  };
}
