// ── Копия детекторов камеры на другие камеры («Применить к другим…» камеры) ──
// Правка старой cc82b662 (dacCamPlan, js/det-actions.js): новый детектор получает вид источника и его настройки, кроме
// зон, размеров на кадре, поддетекторов и «Включён» (новый включён). Что не подходит камере или серверу получателя,
// пропускается с причиной (form/detectors/passField.ts). Детектор того же вида и имени у получателя не меняется:
// docs/react-decisions.md, «Перенос правок Максима — 2026-12-14, камера»
import type { Unit, UnitCreate } from "../../../core/api/gen/contract.schemas";
import { same } from "../../../core/draft/draft";
import { modelOf } from "../../../core/units/modelOf";
import { optionsOf } from "../../../form/detectors/family";
import { refusalOf, worldOf, type Choice, type Refusal } from "../../../form/detectors/wizard/plan";
import {
  NEVER,
  pass,
  VISUAL,
  why,
  type FieldChecks,
  type Passing,
  type ServerFacts,
  type Why,
} from "../../../form/detectors/passField";
import type { FieldSchema } from "../../../form/schema";

export interface Recipient {
  camera: Unit;
  server: ServerFacts | null;
  streams: readonly Unit[];
  /** Детекторы камеры */
  detectors: readonly Unit[];
}
export interface Source {
  detector: Unit;
  camera: Unit;
  streams: readonly Unit[];
  /** Схема детектора, решённая по его свойствам */
  fields: FieldSchema;
}
/** Что получит одна камера. refuse — детектор не создаётся. */
export interface Result {
  create?: UnitCreate;
  /** Поля, которые не перейдут: подпись и причина */
  skip: { field: string; why: Why }[];
  refuse?: Why;
  /** Детекторы этого вида с другим именем у получателя */
  also: string[];
}
export interface Checks extends FieldChecks {
  /** Причина мастера «Добавить детекторы» словами */
  refusalText: (refusal: Refusal) => string;
  conflicts: Readonly<Record<string, readonly string[]>> | undefined;
  offline: readonly Unit[];
}

/** Поля источника, которые переходят: значение есть, поле этого вида (не скрыто схемой), не зона и не вид. */
export function copiedFields(source: Pick<Source, "detector" | "fields">): string[] {
  const props = source.fields.properties ?? {};
  return Object.entries(source.detector.properties).flatMap(([name, value]) =>
    value === undefined || value === null || NEVER.has(name) || VISUAL.has(name) || props[name]?.["x-hidden"] === true
      ? []
      : [name],
  );
}

const pairOf = ({ properties: p }: Unit) => [p["detectorKind"] ?? null, p["analyticsKind"] ?? null];
/** Чем камера не подходит виду — та же причина, что в мастере «Добавить детекторы» (повтор вида разрешён). */
function refusal(source: Source, to: Recipient, checks: Checks): Why | null {
  const p = source.detector.properties;
  const template = typeof p["template"] === "string" ? p["template"] : undefined;
  const builtin = p["builtin"] === true;
  const values: Choice["values"] = builtin
    ? { detectorKind: p["detectorKind"], builtin: true, template }
    : p["detectorKind"] === "other" && p["analyticsKind"] !== undefined
      ? { detectorKind: "other", analyticsKind: p["analyticsKind"] }
      : { detectorKind: p["detectorKind"] };
  const option = builtin ? (optionsOf(source.camera).find((o) => o.template === template) ?? null) : null;
  const choice: Choice = { key: "", name: source.detector.name, values, option, cameras: 0, models: [] };
  const world = worldOf([to.camera], to.detectors, checks.offline, checks.conflicts);
  const r = refusalOf(choice, to.camera, world, { again: true, stream: 0, enabled: true });
  return r && { text: checks.refusalText(r) };
}

/** Что получит камера to от детектора источника. */
export async function copyTo(source: Source, to: Recipient, checks: Checks): Promise<Result> {
  const { detector } = source;
  const sameKind = to.detectors.filter((d) => same(pairOf(d), pairOf(detector)));
  const skip: Result["skip"] = [];
  if (sameKind.some((d) => d.name === detector.name)) return { skip, refuse: why("exists"), also: [] };
  const p = detector.properties;
  if (p["builtin"] === true && modelOf(to.camera) !== modelOf(source.camera))
    return { skip, refuse: why("builtinModel", { model: modelOf(to.camera) || "—" }), also: [] };
  const refused = refusal(source, to, checks);
  if (refused) return { skip, refuse: refused, also: [] };
  const properties: Record<string, unknown> = { detectorKind: p["detectorKind"] };
  if (p["analyticsKind"] !== undefined) properties["analyticsKind"] = p["analyticsKind"];
  if (p["builtin"] === true) Object.assign(properties, { builtin: true, template: p["template"] });
  const passing: Passing = {
    server: to.server,
    sameDomain: to.camera.domainId === source.camera.domainId,
    from: source.streams,
    to: to.streams,
  };
  for (const field of copiedFields(source)) {
    const r = await pass(field, p[field], passing, checks);
    if ("why" in r) skip.push({ field, why: r.why });
    else properties[field] = r.v;
  }
  return {
    create: { kind: detector.kind, name: detector.name, parentId: to.camera.uid, properties },
    skip,
    also: sameKind.map((d) => d.name),
  };
}
