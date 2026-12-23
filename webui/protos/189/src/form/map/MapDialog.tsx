import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { drawMap, type Spot, type SpotMap } from "./drawMap";
import { loadLeaflet, type Leaflet } from "./leaflet";
import { PlaceSearch } from "./PlaceSearch";

const MOSCOW = { lat: 55.75, lon: 37.62, zoom: 12 };

interface Props {
  name: string;
  spot: Spot | null;
  azimuth: number;
  onClose: () => void;
  onDone: (spot: Spot) => void;
}
/** «Указать на карте»: точка и азимут. Нет сети — координаты вводят числами. */
export function MapDialog({ name, spot, azimuth, onClose, onDone }: Props) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const map = useRef<SpotMap>(null);
  const [now, setNow] = useState(spot);
  const [off, setOff] = useState(false);
  const draw = useEffectEvent((lib: Leaflet) => {
    if (!box.current) return;
    const center = spot ? { lat: spot.lat, lon: spot.lon, zoom: 15 } : MOSCOW;
    const onFail = () => setOff(true);
    map.current = drawMap(lib, { box: box.current, center, spot, azimuth, onMove: setNow, onFail });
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
      title={t("cam.geo.title", { name })}
      className="geo-box"
      focus={find}
      onClose={onClose}
      foot={
        <>
          <span className="geo-txt">
            {now ? `${now.lat.toFixed(6)}, ${now.lon.toFixed(6)} · ${now.azimuth}°` : "—"}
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
          else setNow({ lat, lon, azimuth: now?.azimuth ?? azimuth });
        }}
      />
      <div ref={box} className="geo-map" role="application" aria-label={t("cam.geo.map")}>
        {off && <div className="geo-off">{t("cam.geo.off")}</div>}
      </div>
      <p className="sub geo-hint">{t("cam.geo.hint")}</p>
    </Dialog>
  );
}
