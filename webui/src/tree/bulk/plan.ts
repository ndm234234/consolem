import type { OperationItemRequest, Unit, UnitPatch } from "../../core/api/gen/contract.schemas";
import { same } from "../../core/draft/draft";

/** Что изменить у выборки. Поля, которого здесь нет, план не касается. */
export interface Change {
  values: Readonly<Record<string, unknown>>;
  template: Template | null;
  /** Папка, куда добавить и откуда убрать */
  addTo: string | null;
  /** Ещё папки, куда добавить: объект бывает в нескольких */
  addMore?: readonly string[];
  removeFrom: string | null;
  /** Команда вида */
  action: string | null;
  /** Детектор всем камерам, у кого такого нет */
  addDetector: { kind: string; code: string; name: string } | null;
}
export const NO_CHANGE: Change = {
  values: {},
  template: null,
  addTo: null,
  removeFrom: null,
  action: null,
  addDetector: null,
};

type Reason = "offline" | "busy" | "foreign" | "noArchive" | "refused";
export interface Skip {
  unit: Unit;
  reason: Reason;
  /** Отказ сервера словами */
  text?: string;
}
/** Изменение одного объекта. */
export interface Target {
  unit: Unit;
  item: OperationItemRequest;
  /** Что у него меняется: поля, "name", "addTo:<папка>", "removeFrom", "action" */
  parts: string[];
}
export interface BulkPlan {
  targets: Target[];
  skips: Skip[];
}
/** Что известно о системе. */
export interface World {
  /** Серверы без связи */
  offline: ReadonlySet<string>;
  /** Объекты, которые уже меняет операция */
  busy: ReadonlySet<string>;
  archives: ReadonlyMap<string, Unit>;
  /** Поле у объекта есть, и его можно менять */
  has: (unit: Unit, field: string) => boolean;
  /** Поле у объекта не действует, если правка values его применит: сервер такое отклонит */
  off?: (unit: Unit, field: string, values: Readonly<Record<string, unknown>>) => boolean;
  canRename: (unit: Unit) => boolean;
  kindName: (unit: Unit) => string;
  /** Домен папки; объект чужого домена в неё не положить */
  domainOf: (folder: string) => string | null | undefined;
  inFolders: (unit: Unit) => boolean;
  /** Какие детекторы уже есть у камеры */
  detectors: ReadonlyMap<string, ReadonlySet<string>>;
}

/** План: одно изменение на объект, только то, что у него другое. */
export function planOf(units: readonly Unit[], change: Change, world: World): BulkPlan {
  const targets: Target[] = [];
  const skips: Skip[] = [];
  // «none» у выборки с хранилищами — «Только по правилу»: камере без хранилища он не подходит
  const byRule =
    change.values["recordMode"] === "none" &&
    change.values["archiveId"] === undefined &&
    units.some((u) => u.properties["archiveId"]);
  for (const unit of units) {
    const { target, reasons } = changeOf(unit, change, world);
    if (byRule && !unit.properties["archiveId"] && world.has(unit, "recordMode")) reasons.push("noArchive");
    const detector = detectorFor(unit, change, world);
    if (!target && !detector && !reasons.length) continue;
    const blocked = world.busy.has(unit.uid)
      ? "busy"
      : world.offline.has(String(unit.properties["serverId"]))
        ? "offline"
        : null;
    if (blocked) {
      skips.push({ unit, reason: blocked });
      continue;
    }
    skips.push(...reasons.map((reason) => ({ unit, reason })));
    if (target) targets.push(target);
    if (detector) targets.push(detector);
  }
  return { targets, skips };
}
function detectorFor(unit: Unit, { addDetector }: Change, world: World): Target | null {
  if (!addDetector || world.detectors.get(unit.uid)?.has(addDetector.code)) return null;
  const { kind, name, code } = addDetector;
  return {
    unit,
    item: { uid: unit.uid, createUnit: { kind, name, properties: { detectorKind: code } } },
    parts: ["addDetector"],
  };
}

/** Шаг плана: логин с паролем — один; режим записи, который план ставит сам, идёт с архивом. */
export const stepOf = (part: string, { values }: Change) =>
  part === "password"
    ? "login"
    : part === "res" || part === "fps"
      ? "video"
      : part === "recordMode" && values["recordMode"] === undefined
        ? "archiveId"
        : part;

/** Шаги плана: кому каждый. */
export function stepsOf({ targets }: Pick<BulkPlan, "targets">, change: Change): Map<string, Target[]> {
  const out = new Map<string, Target[]>();
  for (const target of targets)
    for (const step of new Set(target.parts.map((p) => stepOf(p, change))))
      out.set(step, [...(out.get(step) ?? []), target]);
  return out;
}

/** Шаги, если связь есть у всех. */
export const allStepsOf = (units: readonly Unit[], change: Change, world: World) =>
  stepsOf(planOf(units, change, { ...world, offline: new Set(), busy: new Set() }), change);
export const opsOf = (steps: ReadonlyMap<string, readonly Target[]>) =>
  [...steps.values()].reduce((n, list) => n + list.length, 0);

const RECORD_TOGETHER = new Set(["archiveId", "recordMode", "recordScheduleId"]);
export const DEFAULTS: Readonly<Record<string, unknown>> = { enabled: true, recordMode: "none", preRecordSec: 5 };

function changeOf(unit: Unit, change: Change, world: World): { target: Target | null; reasons: Reason[] } {
  const { uid, name } = unit;
  if (change.action !== null)
    return { target: { unit, item: { uid, action: change.action, params: {} }, parts: ["action"] }, reasons: [] };
  const { properties, reasons } = valuesOf(unit, change.values, world);
  const parts = Object.keys(properties);
  const patch: UnitPatch = { ...(parts.length && { properties }) };
  if (change.template && world.canRename(unit)) {
    const next = nameBy(change.template, unit, world.kindName(unit));
    if (next && next !== name) {
      patch.name = next;
      parts.push("name");
    }
  }
  const was = unit.folders ?? [];
  let folders = was;
  const { addTo, addMore = [], removeFrom } = change;
  if (world.inFolders(unit)) {
    if (removeFrom !== null && was.includes(removeFrom)) {
      folders = folders.filter((f) => f !== removeFrom);
      parts.push("removeFrom");
    }
    for (const to of addTo === null ? addMore : [addTo, ...addMore])
      if (!was.includes(to) && world.domainOf(to) === unit.domainId) {
        folders = [...folders, to];
        parts.push(`addTo:${to}`);
      }
  }
  if (folders !== was) patch.folders = folders;
  return { target: parts.length ? { unit, item: { uid, patch }, parts } : null, reasons };
}

function valuesOf(unit: Unit, values: Change["values"], { has, off, archives }: World) {
  const now = unit.properties;
  let wanted: Record<string, unknown> = Object.fromEntries(
    Object.entries(values).filter(([f]) => has(unit, f) && !off?.(unit, f, values)),
  );
  const reasons: Reason[] = [];
  if (wanted["archiveId"] !== undefined) {
    const archive = typeof wanted["archiveId"] === "string" && archives.get(wanted["archiveId"]);
    // Хранилище сервера — только его камерам; у сетевого сервера нет
    if (archive && archive.parentId && now["serverId"] && archive.parentId !== now["serverId"]) {
      reasons.push("foreign");
      wanted = Object.fromEntries(Object.entries(wanted).filter(([f]) => !RECORD_TOGETHER.has(f)));
    } else if (wanted["archiveId"] === null) wanted["recordMode"] = "none";
    // Камера без хранилища начинает писать; с хранилищем «none» — «Только по правилу», режим остаётся
    else wanted["recordMode"] ??= now["archiveId"] ? (now["recordMode"] ?? "none") : "always";
  }
  const archived = "archiveId" in wanted ? wanted["archiveId"] : now["archiveId"];
  if (wanted["recordMode"] !== undefined && wanted["recordMode"] !== "none" && !archived) {
    reasons.push("noArchive");
    delete wanted["recordMode"];
  }
  if (wanted["recordMode"] !== "sched") delete wanted["recordScheduleId"];
  const properties = Object.fromEntries(
    Object.entries(wanted).filter(([f, value]) => !same(value, now[f] ?? DEFAULTS[f] ?? null)),
  );
  return { properties, reasons };
}

export const TEMPLATES = [
  "default",
  "type-model-ip",
  "type-model",
  "type-ip",
  "vendor-model-ip",
  "vendor-model",
  "model-ip",
] as const;
export type Template = (typeof TEMPLATES)[number];

/** Имя объекта по шаблону. */
export function nameBy(template: Template, { properties }: Unit, type: string): string {
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const [vendor, model, ip] = [text(properties["vendor"]), text(properties["model"]), text(properties["ip"])];
  if (template === "default") return type;
  const parts = template.split("-");
  const words = [
    parts.includes("type") && type,
    parts.includes("vendor") && vendor,
    parts.includes("model") && model,
  ].filter(Boolean);
  const base = words.join(" ");
  if (!parts.includes("ip") || !ip) return base || type;
  return base ? `${base} (${ip})` : ip;
}

export function groupBy<T>(list: readonly T[], of: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of list) out.set(of(x), [...(out.get(of(x)) ?? []), x]);
  return out;
}
