// Leaflet лежит в assets/leaflet — тот же, что у прежней консоли. Читается, когда окно с картой открыли впервые

export interface LatLng {
  lat: number;
  lng: number;
}
interface XY {
  x: number;
  y: number;
}
type At = LatLng | readonly [number, number];
interface Layer {
  addTo: (map: LeafletMap) => this;
  on: (event: string, run: (e: { target: { getLatLng: () => LatLng } }) => void) => this;
}
export interface LeafletMap {
  on: (event: string, run: (e: { latlng: LatLng }) => void) => void;
  hasLayer: (layer: Layer) => boolean;
  latLngToLayerPoint: (at: At) => XY;
  layerPointToLatLng: (at: XY) => LatLng;
  setView: (at: At, zoom: number) => void;
  getCenter: () => LatLng;
  getZoom: () => number;
  fitBounds: (box: readonly At[], options: object) => void;
  invalidateSize: () => void;
  remove: () => void;
}
export interface Leaflet {
  map: (el: HTMLElement, options: object) => LeafletMap;
  tileLayer: (url: string, options: object) => Layer;
  circleMarker: (at: At, options: object) => Layer & { setLatLng: (at: At) => void };
  polyline: (at: readonly At[], options: object) => Layer & { setLatLngs: (at: readonly At[]) => void };
  marker: (at: At, options: object) => Layer & { setLatLng: (at: At) => void };
  divIcon: (options: object) => unknown;
  point: (x: number, y: number) => XY;
  control: {
    zoom: (options: { zoomInTitle: string; zoomOutTitle: string }) => { addTo: (map: LeafletMap) => unknown };
  };
}

export async function loadLeaflet(): Promise<Leaflet> {
  const [lib] = await Promise.all([
    import("../../../../assets/leaflet/leaflet.min.js"),
    import("../../../../assets/leaflet/leaflet.min.css"),
  ]);
  return lib.default;
}
