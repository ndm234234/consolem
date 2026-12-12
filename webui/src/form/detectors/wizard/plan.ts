import { modelOf } from "../../../core/units/modelOf";
import type { Unit, UnitCreate } from "../../../core/api/gen/contract.schemas";
import type { FieldSchema } from "../../schema";
import type { DetectorEvent } from "../events";
import { isRecord } from "../../../core/draft/draft";
import { optionsOf, rivals, type DetectorOption, type Values } from "../family";
import { polylineOf } from "../zones";
import type { Drawn, WizardDraft } from "./draft";

/** Что можно создать: вид сервера, вид аналитики или шаблон камеры. */
export interface Choice {
  key: string;
  name: string;
  /** Свойства, которые задают вид */
  values: Values;
  /** Встроенный детектор камеры */
  option: DetectorOption | null;
  /** Сколько камер умеют, какие модели (встроенный) */
  cameras: number;
  models: string[];
}

// Трекеры мастер не предлагает, как и старая консоль
const TRACKERS: ReadonlySet<string> = new Set(["tracker", "neural"]);

/** Всё, что предлагает мастер. Сначала серверные, потом то, что объявили камеры. */
export function choicesOf(
  schema: FieldSchema,
  cameras: readonly Unit[],
  label: (field: string, code: string) => string,
): Choice[] {
  const codes = (field: string) => (schema.properties?.[field]?.enum ?? []).map(String);
  const server = (key: string, field: string, code: string, values: Values): Choice => ({
    key,
    name: label(field, code),
    values,
    option: null,
    cameras: 0,
    models: [],
  });
  const byTemplate = new Map<string, Choice>();
  for (const camera of cameras)
    for (const option of optionsOf(camera)) {
      const { template, name, kind } = option;
      const values = { detectorKind: kind, builtin: true, template };
      const first: Choice = { key: `t:${template}`, name, values, option, cameras: 0, models: [] };
      const at = byTemplate.get(template) ?? first;
      const model = modelOf(camera);
      const models = model && !at.models.includes(model) ? [...at.models, model] : at.models;
      byTemplate.set(template, { ...at, cameras: at.cameras + 1, models });
    }
  return [
    ...codes("detectorKind")
      .filter((k) => k !== "other")
      .map((k) => server(`s:${k}`, "detectorKind", k, { detectorKind: k })),
    ...codes("analyticsKind")
      .filter((k) => !TRACKERS.has(k))
      .map((k) => server(`a:${k}`, "analyticsKind", k, { detectorKind: "other", analyticsKind: k })),
    ...byTemplate.values(),
  ];
}

/** Поток камеры: код и имя. */
export interface Stream {
  id: string;
  name: string;
}
/** Что уже есть в системе. */
export interface World {
  /** Детекторы по камере */
  byCamera: ReadonlyMap<string, readonly Unit[]>;
  /** Детекторы аналитики по серверу */
  byServer: ReadonlyMap<unknown, readonly Unit[]>;
  /** Серверы без связи */
  offline: ReadonlySet<unknown>;
  conflicts: Readonly<Record<string, readonly string[]>> | undefined;
  /** Потоки по камере, основной — первым */
  streams: ReadonlyMap<string, readonly Stream[]>;
}
export function worldOf(
  cameras: readonly Unit[],
  detectors: readonly Unit[],
  servers: readonly Unit[],
  conflicts: World["conflicts"],
  streams: ReadonlyMap<string, readonly Stream[]> = new Map(),
): World {
  const serverOf = new Map(cameras.map((c) => [c.uid, c.properties["serverId"]]));
  const byCamera = new Map<string, Unit[]>();
  const byServer = new Map<unknown, Unit[]>();
  const add = <K>(map: Map<K, Unit[]>, key: K, unit: Unit) => {
    const list = map.get(key);
    if (list) list.push(unit);
    else map.set(key, [unit]);
  };
  for (const d of detectors) {
    if (d.parentId) add(byCamera, d.parentId, d);
    const server = d.properties["serverId"] ?? serverOf.get(d.parentId ?? "");
    if (server && d.properties["analyticsKind"]) add(byServer, server, d);
  }
  const offline = new Set(servers.filter((s) => s.status?.link === "offline").map((s) => s.uid));
  return { byCamera, byServer, offline, conflicts, streams };
}

// Камера не назвала потоков: детектор берёт основной
const MAIN: readonly Stream[] = [{ id: "main", name: "" }];
const streamsOf = (world: World, camera: Unit) => {
  const list = world.streams.get(camera.uid);
  return list?.length ? list : MAIN;
};
/** Поток камеры по номеру из мастера; такого нет — первый. */
export const streamAt = (world: World, camera: Unit, no: number): Stream => {
  const list = streamsOf(world, camera);
  return list[no] ?? list[0] ?? { id: "main", name: "" };
};

/** Предел одинаковых детекторов на поток камеры (detectorLimits); 0 — без предела, как на сервере. */
export function limitOf({ values }: Choice, camera: Unit): number {
  const list = camera.properties["detectorLimits"];
  if (!Array.isArray(list)) return 0;
  const { template, analyticsKind, detectorKind } = values;
  const line = list
    .filter(isRecord)
    .find((x) =>
      template !== undefined
        ? x["template"] === template
        : analyticsKind !== undefined
          ? x["analyticsKind"] === analyticsKind
          : x["detectorKind"] === detectorKind && x["analyticsKind"] === undefined && x["template"] === undefined,
    );
  return typeof line?.["max"] === "number" ? line["max"] : 0;
}

/** Сколько таких детекторов на камере: серверные — на выбранном потоке (any — на всех), встроенные — того же шаблона. */
export function sameOn({ values }: Choice, camera: Unit, world: World, stream: number, any = false): number {
  const own = world.byCamera.get(camera.uid) ?? [];
  const { template, analyticsKind, detectorKind } = values;
  if (template !== undefined) return own.filter((d) => d.properties["template"] === template).length;
  const first = streamsOf(world, camera)[0]?.id;
  const at = streamAt(world, camera, stream).id;
  const onStream = (d: Unit) => any || (d.properties["stream"] ?? first) === at;
  const server = own.filter((d) => d.properties["builtin"] !== true && onStream(d));
  // analyticsKind считаем только у вида other: после смены вида сервер хранит старое значение, но не считает его
  return analyticsKind !== undefined
    ? server.filter((d) => d.properties["detectorKind"] === "other" && d.properties["analyticsKind"] === analyticsKind)
        .length
    : server.filter((d) => d.properties["detectorKind"] === detectorKind).length;
}

/** Встроенный и серверный детектор, которые камера назвала несовместимыми (serverConflicts), — в обе стороны. */
export function builtinClash({ values }: Choice, camera: Unit, world: World): { unit: Unit; builtin: string } | null {
  const own = world.byCamera.get(camera.uid) ?? [];
  const options = optionsOf(camera);
  const isOn = (u: Unit) => u.properties["enabled"] !== false;
  const { template, analyticsKind, detectorKind } = values;
  if (template !== undefined) {
    const option = options.find((o) => o.template === template);
    const codes = ({ properties: p }: Unit) =>
      [p["detectorKind"], p["detectorKind"] === "other" ? p["analyticsKind"] : undefined].map(String);
    const unit = own.find(
      (u) => isOn(u) && u.properties["builtin"] !== true && codes(u).some((c) => option?.serverConflicts.includes(c)),
    );
    return unit && option ? { unit, builtin: option.name } : null;
  }
  const mine = String(analyticsKind ?? detectorKind);
  const unit = own.find(
    (u) =>
      isOn(u) &&
      u.properties["builtin"] === true &&
      options.find((o) => o.template === u.properties["template"])?.serverConflicts.includes(mine),
  );
  return unit ? { unit, builtin: unit.name } : null;
}

export type Refusal =
  | { code: "offline" | "exists" | "unable" }
  | { code: "limit"; max: number }
  | { code: "clash"; unit: Unit }
  /** Мешает детектор другой камеры того же сервера */
  | { code: "clashAt"; unit: Unit; camera: string }
  /** Встроенный и серверный на одной камере: выключить один из них */
  | { code: "builtin"; unit: Unit; builtin: string };
/** Как выбрано в мастере: повтор разрешён, поток, детекторы включат сразу. */
export interface Ask {
  again: boolean;
  stream: number;
  enabled: boolean;
}
/** Чем камера не подходит; null — подходит. */
export function refusalOf(
  choice: Choice,
  camera: Unit,
  world: World,
  ask: Ask,
  names?: ReadonlyMap<string, string>,
): Refusal | null {
  const { analyticsKind, template } = choice.values;
  const own = world.byCamera.get(camera.uid) ?? [];
  const server = camera.properties["serverId"];
  const isOn = (u: Unit) => u.properties["enabled"] !== false;
  if (world.offline.has(server)) return { code: "offline" };
  const option = template === undefined ? undefined : optionsOf(camera).find((o) => o.template === template);
  if (template !== undefined && !option) return { code: "unable" };
  const same = sameOn(choice, camera, world, ask.stream);
  if (same) {
    if (!ask.again) return { code: "exists" };
    const max = limitOf(choice, camera);
    if (max && same >= max) return { code: "limit", max };
  }
  if (analyticsKind !== undefined) {
    const codes = rivals(world.conflicts, analyticsKind);
    const near = world.byServer.get(server) ?? [];
    const unit = near.find((d) => isOn(d) && codes.includes(String(d.properties["analyticsKind"])));
    // Мешающий детектор может стоять на другой камере того же сервера: причина называет её
    const at = unit?.parentId && unit.parentId !== camera.uid ? names?.get(unit.parentId) : undefined;
    if (unit) return at ? { code: "clashAt", unit, camera: at } : { code: "clash", unit };
  }
  if (option) {
    const unit = own.find((d) => isOn(d) && option.conflicts.includes(String(d.properties["template"])));
    if (unit) return { code: "clash", unit };
  }
  // Выключенный при создании детектор сервер с встроенным не сравнивает
  const clash = ask.enabled ? builtinClash(choice, camera, world) : null;
  return clash && { code: "builtin", ...clash };
}

const META = { metaFrames: 15, metaThreshold: 20, metaFps: 1 };
/** Тело нового детектора. */
export function bodyOf(choice: Choice, kind: string, camera: Unit, draft: WizardDraft, world?: World): UnitCreate {
  // Имя и границы чувствительности — этой камеры: у шаблона они свои у каждой модели
  const option = choice.option && optionsOf(camera).find((o) => o.template === choice.option?.template);
  const sensitivity = option?.sensitivityMin ?? null;
  // Серверный детектор разбирает поток по номеру из мастера; камера без потоков — без поля
  const stream =
    !choice.option && world?.streams.get(camera.uid)?.length
      ? { stream: streamAt(world, camera, draft.stream ?? 0).id }
      : {};
  const { ruleParams: own, ...values } = draft.values;
  return {
    kind,
    parentId: camera.uid,
    ...(camera.domainId && { domainId: camera.domainId }),
    name: option?.name ?? choice.name,
    properties: {
      ...choice.values,
      ...(choice.values["analyticsKind"] === "meta" && META),
      ...stream,
      ...(sensitivity !== null && { sensitivity }),
      ...values,
      ...(option?.profileM && option.ruleSchema && { ruleParams: ruleParamsOf(option.ruleSchema, own) }),
      ...draft.zones[camera.uid]?.values,
      enabled: draft.enabled,
    },
  };
}

/** Правило Profile M уходит со всеми значениями: тронутые — свои, остальные — умолчание схемы этой камеры.
 * Значение вне схемы этой камеры (перечень, пределы) заменяет её умолчание. */
export function ruleParamsOf(schema: FieldSchema, own: unknown): Record<string, unknown> {
  const set = isRecord(own) ? own : {};
  const fits = (p: FieldSchema, v: unknown) =>
    !(p.enum && !p.enum.some((x) => x === v)) &&
    !(
      typeof v === "number" &&
      ((p.minimum !== undefined && v < p.minimum) || (p.maximum !== undefined && v > p.maximum))
    );
  return Object.fromEntries(
    Object.entries(schema.properties ?? {}).flatMap(([name, p]) => {
      const v = name in set && fits(p, set[name]) ? set[name] : p.default;
      return v === undefined ? [] : [[name, v]];
    }),
  );
}

/** Детектору нужна линия, а её нет: детектор линии и запрещённое направление, как в старой (dcNeedsLine). */
export const needsLine = ({ values }: Choice, drawn: Drawn | undefined) =>
  (values["detectorKind"] === "linecross" || values["analyticsKind"] === "wrongDirection") &&
  polylineOf(drawn?.values["zone"]) === null;

/** Событие с камерами словами контракта. */
export const sameEvent = (a: DetectorEvent, b: { event: string; match: object }) =>
  a.event === b.event && JSON.stringify(a.match) === JSON.stringify(b.match);
