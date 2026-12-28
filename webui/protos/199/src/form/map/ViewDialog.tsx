import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { drawView, type MapView, type ViewMap } from "./drawView";
import { loadLeaflet, type Leaflet } from "./leaflet";
import { PlaceSearch } from "./PlaceSearch";
import "./view.css";

const MOSCOW = { lat: 55.75, lon: 37.62, zoom: 12 };

interface Props {
  title: string;
  hint: string;
  /** Выбранное место; null — ещё не выбирали */
  view: MapView | null;
  /** Место словами */
  say: (view: MapView) => string;
  onClose: () => void;
  onDone: (view: MapView) => void;
}
/** Место на карте: центр и масштаб. Карта не открылась — координаты вводят числами. */
export function ViewDialog({ title, hint, view, say, onClose, onDone }: Props) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const map = useRef<ViewMap>(null);
  const [now, setNow] = useState(view);
  const [off, setOff] = useState(false);
  const draw = useEffectEvent((lib: Leaflet) => {
    if (box.current)
      map.current = drawView(lib, {
        box: box.current,
        view: view ?? MOSCOW,
        zoomTitles: { zoomInTitle: t("kbd.act.zin"), zoomOutTitle: t("kbd.act.zout") },
        onMove: setNow,
        onFail: () => setOff(true),
      });
  });
  useEffect(() => {
    let open = true;
    loadLeaflet()
      .then((lib) => {
        if (open) draw(lib);
      })
      .catch(() => setOff(true));
    return () => {
      open = false;
      map.current?.remove();
      map.current = null;
    };
  }, []);
  return (
    <Dialog
      title={title}
      className="geo-box"
      focus={find}
      onClose={onClose}
      foot={
        <>
          <span className="geo-txt" role="status">
            {now ? say(now) : "—"}
          </span>
          <span className="tfoot-gap" />
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary disabled={!now} onClick={() => now && onDone(now)}>
            {t("common.done")}
          </Button>
        </>
      }
    >
      <PlaceSearch
        ref={find}
        onFound={(lat, lon, bounds) => {
          if (map.current) map.current.look(lat, lon, bounds);
          else setNow({ lat, lon, zoom: now?.zoom ?? MOSCOW.zoom });
        }}
      />
      <div className="geo-view">
        <div ref={box} className="geo-map" role="application" aria-label={t("cam.geo.map")}>
          {off && <div className="geo-off">{t("cam.geo.off")}</div>}
        </div>
        {!off && <span className="geo-aim" aria-hidden />}
      </div>
      <p className="sub geo-hint">{hint}</p>
    </Dialog>
  );
}
