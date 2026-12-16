import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord, same } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Values } from "../../../form/detectors/family";
import { changesOf, pipelineOf } from "../../../form/detectors/pipeline/pipeline";
import { useZoneText } from "../../../form/detectors/useZoneText";
import type { FieldSchema } from "../../../form/schema";
import { serverLabels, useAlarmKinds } from "../../../form/serverLabels";
import { useFieldText } from "../../../form/useFieldText";
import { useValueText } from "../../../form/useValueText";
import { useCountries } from "../kinds/FaceFields";
import { frameOf, winCount, winOf } from "../kinds/ScanWindow";
import { ANY, CHIPS_ALL, CHIPS_DEFAULT, KIND_FIELDS, KIND_LABEL, kindKey, UNITS, VERBS } from "../kinds/table";
import { NESTED_DEFAULT } from "../kinds/useKind";
import { NAMES as PROCESSORS } from "../NeuralSection";
import { ABSENT, NAMES, NESTED, VALUES } from "../planNames";
import { planWords } from "../planWords";

/** Строка «Параметр — Было — Станет». */
export interface Row {
  field: string;
  label: string;
  from: string;
  to: string;
}
/** Детектор и то, чем названы его значения. */
export interface Place {
  unit: Unit;
  /** Схема, решённая по значениям детектора */
  schema: FieldSchema;
  /** Потоки камеры; строкам не нужны — пусто */
  streams: readonly Unit[];
  server: Unit | null;
  /** Имена объектов, на которые ссылаются поля: списки лиц, внешний распознаватель */
  names: ReadonlyMap<string, string>;
}

export const ZONES: readonly string[] = ["zone", "extraZones", "zoneTo"];
/** Фигуры на кадре */
const POINTS: ReadonlySet<string> = new Set([
  "zone",
  "humanSize",
  "speedCalibArea",
  "levelingRods",
  "peopleZone",
  "waterGauge",
]);
/** Поля-словари: строка на каждое изменённое внутри */
const SPLIT: ReadonlySet<string> = new Set([
  "liveness",
  "faceAttributes",
  "repeatFilter",
  "neuralNet",
  "neuralFilter",
  "ppeNets",
]);
/** Что действует, пока поля нет: в схеме этого нет (старая DAC_NUM, DFX_DEF) */
const USUAL: Readonly<Record<string, unknown>> = {
  ...NESTED_DEFAULT,
  ...ABSENT,
  confidence: 60,
  minDurationSec: 0,
  crowdMin: 4,
  crowdHoldSec: 10,
  stillSec: 60,
};
const SECONDS: ReadonlySet<string> = new Set(["minDurationSec", "crowdHoldSec", "stillSec", "repeatFilter.periodSec"]);
const PERCENT: ReadonlySet<string> = new Set(["liveness.threshold", "repeatFilter.similarity"]);
const CLASSES = ["person", "car", "bike"] as const;

const isObject = (v: unknown) => typeof v === "object" && v !== null;
const at = (v: unknown, key: string) => (isRecord(v) ? v[key] : undefined);
const baseName = (path: unknown) => (typeof path === "string" ? (path.split(/[\\/]/).at(-1) ?? path) : "");
const percent = (v: unknown, none: number) => Number(((typeof v === "number" ? v : none) * 100).toFixed(1));
const pair = (v: unknown, none: number) => {
  const [w, h] = Array.isArray(v) ? (v as unknown[]) : [];
  return [percent(w, none), percent(h, none)] as const;
};

/** Разница настроек словами окна детектора (старая dacDiff). */
export function useRows() {
  const t = useT();
  const system = useSystem();
  const zoneText = useZoneText();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const countries = useCountries();
  const alarms = useAlarmKinds(system);
  const labels = serverLabels(system);
  const listOr = (names: readonly string[]) => names.join(", ") || t("det.act.none");
  const named = (options: readonly { id: string; label: string }[], v: unknown) =>
    listOr((Array.isArray(v) ? v.map(String) : []).map((x) => options.find((o) => o.id === x)?.label ?? x));

  const labelOf = (place: Place, path: string): string => {
    const [name = "", sub] = path.split(".");
    switch (path) {
      case "ppeNets.segmentation":
        return t("det.k.ppe.seg");
      case "ppeNets.classification":
        return t("det.act.ppeFiles");
      case "ppeNets.standardInvert":
        return t("det.act.ppeStandard");
      case "ppeNets.processor":
        return t("det.act.ppeProcessor");
      case "alarmKinds":
        return t("det.alarms");
    }
    const { properties } = place.unit;
    const key = kindKey(properties, properties["builtin"] === true);
    const verb = key && VERBS.find((f) => f === name);
    const own = KIND_LABEL[key]?.[name] ?? NESTED[path] ?? (verb ? (`det.k.label.${verb}` as const) : NAMES[name]);
    if (own) return t(own);
    const p = place.schema.properties?.[name];
    return fieldText.label(sub ?? name, sub ? p?.properties?.[sub] : p);
  };

  const scanText = (place: Place, values: Values, v: unknown) => {
    const win = winOf(v);
    if (!win) return t("det.plan.scanOff");
    const n = winCount(win, frameOf(place.streams, values["stream"]));
    const size = [
      t("det.plan.scanSize", { w: win.width, h: win.height }),
      ...(n === null ? [] : [t("det.plan.scanCount", { n })]),
    ].join(", ");
    return win.stepWidth || win.stepHeight
      ? t("det.plan.scanStep", { size, w: win.stepWidth ?? win.width, h: win.stepHeight ?? win.height })
      : size;
  };

  /** Значения, у которых свои слова; undefined — обычное значение. */
  const ownText = (place: Place, values: Values, path: string, v: unknown): string | undefined => {
    switch (path) {
      case "ppeNets.classification":
        return listOr(
          (Array.isArray(v) ? v.filter(isRecord) : []).map((x) => {
            const file = baseName(x["file"]);
            return x["invert"] === true ? t("det.act.ppeInvert", { file }) : file;
          }),
        );
      case "ppeNets.segmentation":
      case "neuralNet.file":
        return baseName(v) || t("det.act.standardNet");
      case "neuralFilter.file":
        return baseName(v) || "—";
      case "scanWindow":
        return scanText(place, values, v);
      case "countries":
        return Array.isArray(v) && v.length
          ? v.map((c) => countries.find(([code]) => code === c)?.[1] ?? String(c)).join(", ")
          : t("det.plan.allCountries");
      case "classes":
        return listOr(CLASSES.filter((c) => !Array.isArray(v) || v.includes(c)).map((c) => t(`det.class.${c}`)));
      case "objectClasses":
        return Array.isArray(v) && v.length ? v.join(", ") : t("det.act.allClasses");
      case "labels":
        return named(labels, v);
      case "alarmKinds":
        return named(alarms, v);
      case "objectSize": {
        const [[w, h], [maxW, maxH]] = [pair(at(v, "min"), 0), pair(at(v, "max"), 1)];
        const free = w === 0 && h === 0 && maxW === 100 && maxH === 100;
        return free ? t("det.noLimit") : t("det.act.size", { w, h, maxW, maxH });
      }
      case "plateWidth": {
        const [min, max] = [percent(at(v, "min"), 0), percent(at(v, "max"), 1)];
        return min === 0 && max === 100 ? t("det.noLimit") : t("det.act.share", { min, max });
      }
      case "minPersonSize": {
        const [w, h] = pair(v, 0);
        return Array.isArray(v) ? t("det.act.person", { w, h }) : undefined;
      }
    }
    return undefined;
  };

  const textOf = (place: Place, values: Values, path: string, value: unknown): string => {
    const [name = "", sub] = path.split(".");
    const field = place.schema.properties?.[name];
    const p: FieldSchema = (sub ? field?.properties?.[sub] : field) ?? {};
    const chips = CHIPS_ALL.includes(name) ? p.items?.enum : CHIPS_DEFAULT[name];
    const v = value ?? p.default ?? USUAL[path] ?? chips;
    const own = ownText(place, values, path, v);
    if (own !== undefined) return own;
    if (v === undefined) return t(ANY[name] ?? "det.act.byDefault");
    if (typeof v === "boolean") return t(v ? "plan.on" : "plan.off");
    if (Array.isArray(v)) {
      const shown = planWords[name]?.(v, t);
      if (shown) return shown;
      const known = v.map((x) => (typeof x === "string" ? (place.names.get(x) ?? x) : (x as unknown)));
      return known.length ? valueText(p, known) : t("det.act.none");
    }
    if (isRecord(v)) {
      const shown = planWords[name]?.(v, t);
      const { min, max } = v;
      const edge = (x: unknown) => (typeof x === "number" ? x : "—");
      if (shown) return shown;
      if (min !== undefined || max !== undefined) return t("det.act.range", { min: edge(min), max: edge(max) });
      return valueText(p, v);
    }
    if (typeof v !== "string" && typeof v !== "number") return t("field.complex");
    const words = VALUES[path]?.[String(v)];
    if (words) return t(words);
    if (name === "stream") {
      const stream = place.streams.find((s) => s.properties["streamId"] === v || s.uid === v);
      if (stream) return stream.name;
    }
    if (path === "processor") {
      const devices = place.server?.properties["computeDevices"];
      const device = Array.isArray(devices) ? (devices as unknown[]).find((d) => at(d, "id") === v) : undefined;
      const title = at(device, "name");
      if (typeof title === "string") return title;
    }
    if (sub === "processor" && !p["x-enum-labels"] && (v === "cpu" || v === "gpu" || v === "npu")) return PROCESSORS[v];
    const target = typeof v === "string" ? place.names.get(v) : undefined;
    if (target !== undefined) return target;
    const shown = valueText(p, v);
    if (p["x-ui-unit"]) return shown;
    const unit = SECONDS.has(path)
      ? "sec"
      : PERCENT.has(path)
        ? "pct"
        : KIND_FIELDS.includes(name)
          ? UNITS[name]
          : undefined;
    return unit ? `${shown} ${t(`det.k.unit.${unit}`)}` : shown;
  };

  /** Строки: значения before станут after. Меняются только fields. */
  return (place: Place, before: Values, after: Values, fields: readonly string[]): Row[] => {
    const rows: Row[] = [];
    const add = (field: string, label: string, was: unknown, now: unknown, from: string, to: string) => {
      if (from !== to) rows.push({ field, label, from, to });
      // Слова те же, а значение другое: точки на кадре, вложенные настройки
      else if (isObject(was) && isObject(now))
        rows.push({ field, label, from, to: t(POINTS.has(field) ? "det.plan.moved" : "det.act.other") });
    };
    const changed = fields.filter((f) => !same(before[f], after[f]));
    if (changed.some((f) => ZONES.includes(f))) {
      const shapes = (values: Values) => ZONES.map((f) => values[f] ?? null);
      const text = (properties: Record<string, unknown>) => zoneText({ kind: place.unit.kind, properties });
      add("zone", t("det.zonesShort"), shapes(before), shapes(after), text({ ...before }), text({ ...after }));
    }
    for (const field of changed) {
      if (ZONES.includes(field)) continue;
      const [was, now] = [before[field], after[field]];
      if (field === "pipeline") {
        rows.push(...changesOf(pipelineOf(was), pipelineOf(now), t).map((r) => ({ field, ...r })));
        continue;
      }
      const keys = SPLIT.has(field)
        ? [...new Set([was, now].flatMap((v) => (isRecord(v) ? Object.keys(v) : [])))]
        : [null];
      for (const key of keys) {
        const path = key === null ? field : `${field}.${key}`;
        const [a, b] = key === null ? [was, now] : [at(was, key), at(now, key)];
        if (same(a, b)) continue;
        add(field, labelOf(place, path), a, b, textOf(place, before, path, a), textOf(place, after, path, b));
      }
    }
    return rows;
  };
}
