import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useKept } from "../../../core/kept";
import { canEditField } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { NumberDone } from "../../../ui/NumberDone";
import { toast } from "../../../ui/toasts";
import type { Player } from "../../../core/video/player";
import { useFrameVideo } from "./useFrameVideo";
import { FrameStage } from "../../../form/frame/FrameStage";
import { arrowStep, clamp, distance, HEIGHT, WIDTH, type Point } from "../../../form/frame/geometry";

const PATH = ["properties", "fisheyeCircles"];
/** Круг изображения на кадре потока; r — доля ширины. */
interface Circle {
  streamId: string;
  x: number;
  y: number;
  r: number;
}
// Круга нет — драйвер берёт вписанный: диаметр — высота кадра
const INSCRIBED = { x: 0.5, y: 0.5, r: clamp(HEIGHT / WIDTH / 2) };
const isCircle = (v: unknown): v is Circle => typeof v === "object" && v !== null && "streamId" in v;

/** Круг объектива «рыбий глаз»: виден, когда панорама включена, а «Вписать в кадр» — нет. */
interface Props {
  unit: Unit;
  schema: FieldSchema;
  streams: Unit[];
  player: Player;
}
export function FisheyeCircle({ unit, schema, streams, player }: Props) {
  const t = useT();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const on = (name: string) =>
    (shown(unit, draft, ["properties", name]) ?? schema.properties?.[name]?.default) === true;
  if (!schema.properties?.["fisheyeCircles"] || !on("isPanomorphOn")) return null;
  if (on("panomorphFitToFrame"))
    return (
      <div className="cs-after">
        <div className="nt fc-note">{t("cam.circle.fit")}</div>
      </div>
    );
  return (
    <div className="cs-after">
      <div className="fc">
        <div className="fc-h">{t("cam.circle")}</div>
        <CircleEditor
          unit={unit}
          streams={streams}
          player={player}
          max={maxItems(schema.properties["fisheyeCircles"])}
        />
      </div>
    </div>
  );
}
const maxItems = (p: FieldSchema & { maxItems?: number }) => p.maxItems ?? 8;

function CircleEditor({ unit, streams, player, max }: Omit<Props, "schema"> & { max: number }) {
  const t = useT();
  const { video, modes, caption, offline } = useFrameVideo(player, unit);
  const system = useSystem();
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], PATH));
  const [picked, setPicked] = useKept<string | null>(`cam.circle.${unit.uid}`, null);
  const [drag, setDrag] = useState<{ from: Point; was: Circle; resize: boolean } | null>(null);
  const ids = streams.map((s) => String(s.properties["streamId"]));
  const streamId = picked ?? ids[0] ?? "main";
  const list: Circle[] = Array.isArray(value) ? value.filter(isCircle) : [];
  const own = list.find((c) => c.streamId === streamId);
  const circle = own ?? { streamId, ...INSCRIBED };
  const rest = list.filter((c) => c !== own);
  const canEdit = canEditField(system, unit, "fisheyeCircles");
  const set = (next: Partial<Circle>) => {
    if (!own && list.length >= max) {
      toast(t("cam.circle.many", { n: max }));
      return;
    }
    const { x, y, r } = { ...circle, ...next };
    editUnit(unit, PATH, [...rest, { streamId, x: clamp(x), y: clamp(y), r: clamp(r, 1 / WIDTH) }]);
  };
  const onMove = (at: Point) => {
    if (!drag) return;
    const { from, was, resize } = drag;
    if (resize) set({ r: distance(at, [was.x, was.y]) / WIDTH });
    else set({ x: was.x + at[0] - from[0], y: was.y + at[1] - from[1] });
  };
  const onKey = (key: string, shiftKey: boolean) => {
    const step = arrowStep(key, shiftKey);
    if (step) set({ x: circle.x + step[0], y: circle.y + step[1] });
    else if (key === "+" || key === "=") set({ r: circle.r + (shiftKey ? 0.05 : 0.01) });
    else if (key === "-") set({ r: circle.r - (shiftKey ? 0.05 : 0.01) });
    else return false;
    return true;
  };
  const [cx, cy, r] = [circle.x * WIDTH, circle.y * HEIGHT, circle.r * WIDTH];
  return (
    <>
      <div className="dw-tools">
        {streams.length > 1 && (
          <label className="fc-pick">
            {t("cam.circle.stream")}
            <select value={streamId} onChange={(e) => setPicked(e.target.value)}>
              {streams.map((s, i) => (
                <option key={s.uid} value={ids[i]}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {modes}
        <span className="dw-lay">
          <Button
            small
            disabled={!own || !canEdit}
            onClick={() => editUnit(unit, PATH, rest.length || unit.properties["fisheyeCircles"] ? rest : undefined)}
          >
            <Icon name="rotate-ccw" />
            {t("cam.circle.reset")}
          </Button>
        </span>
      </div>
      <FrameStage
        behind={video}
        over={<span className="pm-frame-t">{caption}</span>}
        label={t("cam.circle.frame")}
        className="fc-stage"
        {...(canEdit && {
          onDown: (at, hit) => hit && setDrag({ from: at, was: circle, resize: hit === "edge" }),
          onMove,
          onUp: () => setDrag(null),
          onKey,
        })}
      >
        <circle className={own ? "fc-c" : "fc-c def"} data-hit="circle" cx={cx} cy={cy} r={r} />
        <path className="fc-x" d={`M${cx - 1.5} ${cy}h3M${cx} ${cy - 1.5}v3`} />
        <circle className="fc-hd" data-hit="edge" cx={cx + r} cy={cy} r="1.7" />
      </FrameStage>
      {offline && <p className="sub pm-off">{t("cam.circle.offline")}</p>}
      <div className="fc-nums">
        {(["x", "y", "r"] as const).map((name) => (
          <label key={name}>
            {t(`cam.circle.${name}`)}
            <NumberDone
              min={0}
              max={1}
              step={0.01}
              disabled={!canEdit}
              value={circle[name].toFixed(2)}
              onDone={(v) => v !== "" && set({ [name]: Number(v) })}
            />
          </label>
        ))}
      </div>
      <p className="sub dw-hint">{t("cam.circle.hint")}</p>
    </>
  );
}
