import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useWord } from "../../../core/i18n/useWord";
import { unitQuery } from "../../../core/units/queries";
import type { MapView } from "../../../form/map/drawView";
import { ViewDialog } from "../../../form/map/ViewDialog";
import type { FieldSchema } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { isBlank } from "../check/tools";
import { limitError, limitValues } from "../limits";
import { PLACE } from "../keepCamera";
import { without } from "../model";

type Values = Readonly<Record<string, unknown>>;

/** Масштаб, с которым открывается карта, если его не задали */
const NEAR = 16;

interface Props {
  values: Values;
  /** Что система объявила о полях действия */
  schemaOf: (id: string) => FieldSchema | undefined;
  onChange: (values: Record<string, unknown>) => void;
}
/** Положение на карте местности: числами или на самой карте (пункт D15). У плана положения нет. */
export function PlaceField({ values, schemaOf, onChange }: Props) {
  const t = useT();
  const word = useWord();
  const id = useId();
  const [open, setOpen] = useState(false);
  const mapId = typeof values["mapId"] === "string" ? values["mapId"] : "";
  const { data: map } = useQuery({ ...unitQuery(mapId), enabled: mapId !== "" });
  const isSet = PLACE.some((x) => !isBlank(values[x]));
  // Необъявленного числа в форме нет; уже заданное видно: его надо убрать
  const shown = PLACE.filter((x) => schemaOf(x) || !isBlank(values[x]));
  const clear = (
    <Button small disabled={!isSet} onClick={() => onChange(without(values, ...PLACE))}>
      {t("common.clear")}
    </Button>
  );
  const number = (x: string) => (isBlank(values[x]) ? undefined : Number(values[x]));
  const say = (v: Partial<Record<(typeof PLACE)[number], number | undefined>>) =>
    t("rules.place.now", { lat: String(v.lat ?? "—"), lon: String(v.lon ?? "—"), zoom: String(v.zoom ?? "—") });
  const now = { lat: number("lat"), lon: number("lon"), zoom: number("zoom") };
  if (map?.properties["mapType"] === "plan")
    return isSet ? (
      <>
        <div className="sub st-warn" role="status">
          {t("rules.place.onPlan", { place: say(now) })}
        </div>
        {clear}
      </>
    ) : (
      <div className="sub st-calm">{t("rules.place.plan")}</div>
    );
  const labelOf = (x: string) => word(`rules.param.${x}`, x);
  const errors = PLACE.flatMap((x) => {
    const schema = schemaOf(x);
    const code = limitError(schema, values[x]);
    return code && schema ? [{ x, text: t(`rules.mf.err.${code}`, limitValues(schema)) }] : [];
  });
  const fits = (x: (typeof PLACE)[number]) => now[x] !== undefined && !errors.some((e) => e.x === x);
  const view: MapView | null =
    fits("lat") && fits("lon")
      ? { lat: Number(now.lat), lon: Number(now.lon), zoom: fits("zoom") ? Number(now.zoom) : NEAR }
      : null;
  return (
    <>
      <div className="st-place">
        {shown.map((x) => {
          const schema = schemaOf(x);
          const bad = errors.some((e) => e.x === x);
          return (
            <label key={x}>
              {labelOf(x)}{" "}
              <input
                type="number"
                step={x === "zoom" ? 1 : "any"}
                min={schema?.minimum}
                max={schema?.maximum}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? `${id}${x}` : undefined}
                value={typeof values[x] === "number" || typeof values[x] === "string" ? values[x] : ""}
                onChange={(e) =>
                  onChange(e.target.value === "" ? without(values, x) : { ...values, [x]: Number(e.target.value) })
                }
              />
            </label>
          );
        })}
        {schemaOf("lat") && schemaOf("lon") && (
          <Button small onClick={() => setOpen(true)}>
            {t("rules.place.pick")}
          </Button>
        )}
        {/* Стоит и без положения: появляясь, она сдвигала поля под собой */}
        {clear}
      </div>
      {errors.map((e) => (
        <div className="sub rl-err" role="alert" key={e.x} id={`${id}${e.x}`}>
          {t("rules.rest.param", { label: labelOf(e.x), value: e.text })}
        </div>
      ))}
      {open && (
        <ViewDialog
          title={t("rules.place.title", { name: map?.name ?? "—" })}
          hint={view ? t("rules.place.hint") : t("rules.place.hintNew")}
          view={view}
          say={say}
          onClose={() => setOpen(false)}
          onDone={(v) => {
            setOpen(false);
            onChange({ ...values, ...Object.fromEntries(Object.entries(v).filter(([x]) => schemaOf(x))) });
          }}
        />
      )}
    </>
  );
}
