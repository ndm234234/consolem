import { useRef, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { same, shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { FieldList } from "../FieldList";
import type { Entry, FieldSchema } from "../schema";
import { UnitField } from "../SchemaFields";
import { turn, type Spot } from "./drawMap";
import { MapDialog } from "./MapDialog";

interface Props {
  unit: Unit;
  schema: FieldSchema;
  fields: Entry[];
  editing: boolean;
}
const at = (name: string) => ["properties", name];

/** «Геолокация»: координаты и азимут числами, в правке — ещё и на карте. */
export function GeoFields({ unit, schema, fields, editing }: Props) {
  const t = useT();
  const system = useSystem();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const number = (name: string) => {
    const v = shown(unit, draft, at(name));
    return typeof v === "number" ? v : null;
  };
  const [lat, lon, azimuth] = [number("lat"), number("lon"), number("azimuth")];
  if (!editing) {
    const row = (name: string, value: number | null, mark = "") => ({
      id: name,
      label: t(`add.f.${name}` as "add.f.lat"),
      value: value === null ? "" : `${mark ? value : value.toFixed(6)}${mark}`,
      changed: !same(shown(unit, draft, at(name)), unit.properties[name]),
    });
    const rows = [row("lat", lat), row("lon", lon), row("azimuth", azimuth, "°")];
    return <FieldList rows={rows.filter((r) => fields.some(([name]) => name === r.id))} />;
  }
  const spot =
    lat !== null && lon !== null && (lat !== 0 || lon !== 0) ? { lat, lon, azimuth: turn(azimuth ?? 0) } : null;
  const done = (next: Spot) => {
    setOpen(false);
    const moved = next.lat !== lat || next.lon !== lon;
    if (next.lat !== lat) editUnit(unit, at("lat"), Number(next.lat.toFixed(6)));
    if (next.lon !== lon) editUnit(unit, at("lon"), Number(next.lon.toFixed(6)));
    if (canEditField(system, unit, "azimuth") && (moved || next.azimuth !== spot?.azimuth))
      editUnit(unit, at("azimuth"), next.azimuth);
  };
  return (
    <>
      <div className="g">
        {fields.map(([name, p]) => (
          <UnitField
            key={name}
            unit={unit}
            parent={schema}
            path={at(name)}
            schema={p}
            locked={false}
            label={name === "azimuth" ? t("cam.geo.azimuth") : undefined}
            {...(name !== "azimuth" && { fixed: 6 })}
          />
        ))}
      </div>
      <div className="geo-act">
        <Button
          small
          ref={button}
          disabled={!["lat", "lon"].every((name) => canEditField(system, unit, name))}
          onClick={() => setOpen(true)}
        >
          {t("cam.geo.pick")}
        </Button>
      </div>
      {open && (
        <MapDialog
          name={unit.name}
          spot={spot}
          azimuth={turn(azimuth ?? 0)}
          onClose={() => setOpen(false)}
          onDone={done}
        />
      )}
    </>
  );
}
