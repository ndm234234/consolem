import type { FieldSchema } from "../../form/schema";

/** Чем задаётся поле шага. */
type FieldType =
  | "enum"
  | "text"
  | "template"
  | "role"
  | "rule"
  | "archive"
  | "preset"
  | "operation"
  | "endEvents"
  | "relay"
  | "detector"
  | "recipient"
  | "unit"
  | "flag"
  | "sound";
type Values = Readonly<Record<string, unknown>>;
export interface StepField {
  id: string;
  type: FieldType;
  /** Значения списка, когда их не называет сама система */
  options?: readonly string[];
  optional?: boolean;
  /** Поле видно не всегда */
  on?: (values: Values) => boolean;
  /** Редкое поле: стоит под «Ещё параметры» */
  more?: true;
  /** Какие объекты выбирают, если система этого не назвала: до 0.110.0 у полей письма описания нет */
  ref?: NonNullable<FieldSchema["x-ref"]>;
}
interface StepDesc {
  group: StepGroup;
  /** Команда есть не только у камер: у детектора и входа она та же */
  anyKind?: true;
  fields: readonly StepField[];
  /** С чем начинают новый шаг */
  start?: Values;
  /** Каждое поле — своей строкой, подпись слева: полей много, и у списка видно, о чём он */
  rows?: true;
}
export const STEP_GROUPS = ["camera", "detector", "alarm", "operator", "notify", "access", "other"] as const;
type StepGroup = (typeof STEP_GROUPS)[number];

type More = Partial<StepField>;
const field =
  (type: FieldType) =>
  (id: string, more: More = {}): StepField => ({ id, type, ...more });
const text = field("text");
const pick = field("enum");
const template = field("template");
const role = field("role")("roleId");
const unit = (id: string, ref: NonNullable<StepField["ref"]>, more: More = {}): StepField =>
  field("unit")(id, { ref, ...more });
const CAMERA = { implements: ["vms.camera/1"] };
const ARCHIVE = { implements: ["vms.archive/1"] };
const AGENT = { kinds: ["export"] };
const SPEAKER = { implements: ["vms.talk/1"] };
const optional = { optional: true };
const event = { optional: true, on: (v: Values) => v["period"] === "event" };
const list = (...options: string[]): More => ({ optional: true, options });

const hasAttach = (v: Values) => v["attach"] === "snapshot" || v["attach"] === "video";
const hasVideo = (v: Values) => v["attach"] === "video";
/** Вложение письма и push: одни и те же поля. Частые — сразу, редкие — под «Ещё параметры» */
const ATTACH: readonly StepField[] = [
  pick("attach", list("none", "snapshot", "video")),
  unit("attachCameraId", CAMERA, { optional: true, on: hasAttach }),
  text("videoSec", { optional: true, on: hasVideo }),
  text("videoOffsetSec", { optional: true, on: hasVideo, more: true }),
  unit("attachArchive", ARCHIVE, { optional: true, on: hasVideo, more: true }),
  unit("exportAgent", AGENT, { optional: true, on: hasAttach, more: true }),
  field("flag")("oneLetter", { optional: true, on: hasAttach, more: true }),
];

/** Шаги, для которых консоль знает свои поля и их порядок; остальные — формой по описанию команды. */
export const STEPS: Readonly<Record<string, StepDesc>> = {
  arm: { group: "camera", fields: [] },
  disarm: { group: "camera", fields: [] },
  preset: { group: "camera", fields: [field("preset")("preset"), text("speed", optional), text("holdSec", optional)] },
  record: {
    group: "camera",
    fields: [
      pick("duration", list("min", "event", "endEvent", "minOrEvent")),
      field("endEvents")("endEvents", { optional: true, on: (v) => isUntil(v["duration"]) }),
      text("minutes", { on: (v) => v["duration"] !== "event" && v["duration"] !== "endEvent" }),
      text("afterSec", { optional: true, on: (v) => !!v["duration"] && v["duration"] !== "min" }),
      text("preSec", optional),
      text("fps", optional),
      field("archive")("archive", optional),
    ],
  },
  disable: { group: "camera", anyKind: true, fields: [text("minutes")] },
  replicate: {
    group: "camera",
    start: { period: "offline" },
    fields: [
      pick("period", { options: ["offline", "whole", "last", "event"] }),
      text("minutes", { on: (v) => v["period"] === "last" }),
      text("beforeSec", event),
      text("afterSec", event),
      field("archive")("archive", optional),
    ],
  },
  detect: {
    group: "detector",
    fields: [field("detector")("detectorKind"), text("minutes"), text("params", optional)],
  },
  scan: {
    group: "detector",
    start: { beforeSec: 60, afterSec: 60 },
    fields: [
      field("detector")("detectorKind"),
      text("beforeSec", optional),
      text("afterSec", optional),
      field("archive")("archive", optional),
      text("params", optional),
    ],
  },
  alarm: {
    group: "alarm",
    start: { priority: "normal" },
    fields: [
      pick("priority", list("normal", "high")),
      pick("mode", list("always", "armed", "noactive")),
      pick("comment", list("none", "required")),
      template("text", optional),
    ],
  },
  alarmclose: { group: "alarm", fields: [pick("resolution", list("none", "false", "suspicious", "confirmed"))] },
  "client.layout": { group: "operator", fields: [pick("layoutId"), role] },
  wall: { group: "operator", fields: [pick("monitorId", optional)] },
  "ntf.email": {
    group: "notify",
    rows: true,
    fields: [
      unit("notifier", { kinds: ["email"] }, optional),
      text("to"),
      template("subject"),
      template("body", optional),
      ...ATTACH,
    ],
  },
  "ntf.sms": {
    group: "notify",
    rows: true,
    fields: [unit("notifier", { kinds: ["sms"] }, optional), text("to"), template("text")],
  },
  "ntf.push": {
    group: "notify",
    rows: true,
    fields: [
      // Пользователь или роль (role:<id>)
      field("recipient")("to"),
      template("subject"),
      template("body", optional),
      ...ATTACH,
    ],
  },
  // Звук через динамик под камерой или сервером: файл — из списка этого динамика
  play: {
    group: "notify",
    rows: true,
    fields: [
      field("sound")("file"),
      pick("until", optional),
      text("seconds", { on: (v) => v["until"] === "time" || v["until"] === "timeOrEvent" }),
      field("endEvents")("endEvents", { on: (v) => endsOnEvent(v["until"]) }),
      // Звук кончается не на самом событии, а через столько секунд после него (пункт DX2)
      text("afterSec", { optional: true, on: (v) => v["until"] === "endEvent" }),
    ],
  },
  stop: { group: "notify", fields: [] },
  "client.sound": { group: "notify", fields: [text("file"), role] },
  "client.voice": { group: "notify", rows: true, fields: [role, unit("speakerId", SPEAKER, optional)] },
  "client.view": {
    group: "operator",
    start: { view: "select" },
    fields: [pick("view", { options: ["select", "map", "archive", "mark", "slideshow", "restore"] }), role],
  },
  "client.program": { group: "other", fields: [text("path"), role] },
  "ntf.tg": { group: "notify", fields: [text("chat"), template("text")] },
  "client.sound.stop": { group: "notify", fields: [role] },
  // Запись в журнал: текст с подстановками и важность из схемы (прототип 177)
  "journal.write": { group: "notify", fields: [template("text"), pick("level", optional)] },
  "client.voice.stop": { group: "notify", rows: true, fields: [role, unit("speakerId", SPEAKER, optional)] },
  // Команда единицы СКУД, охраны или АСУ ТП — своя группа (прототип 177)
  unit: { group: "access", fields: [field("operation")("operation")] },
  output: {
    group: "other",
    start: { state: true, pulseMs: 1000 },
    fields: [
      field("relay")("state", optional),
      text("pulseMs", { on: (v) => v["state"] !== false && v["pulseMs"] !== undefined }),
    ],
  },
  "net.http": {
    group: "other",
    start: { method: "GET" },
    fields: [
      pick("method", list("GET", "POST", "PUT", "DELETE")),
      template("url"),
      pick("auth", list("none", "basic", "digest", "bearer")),
      text("headers", optional),
      template("body", optional),
    ],
  },
  "rule.runrule": { group: "other", fields: [field("rule")("ruleId")] },
};

/** Параметры, которые действие называет своими словами (stepWords.ts). Приоритет тревоги — только высокий. */
const SAID: Readonly<Record<string, readonly string[]>> = {
  record: ["duration", "minutes", "endEvents", "afterSec", "archive"],
  disable: ["minutes"],
  detect: ["detectorKind", "minutes"],
  scan: ["detectorKind", "beforeSec", "afterSec"],
  output: ["state", "pulseMs", "port"],
  preset: ["preset"],
  alarm: ["priority"],
  wall: ["monitorId"],
  "client.layout": ["layoutId", "roleId"],
  "rule.runrule": ["ruleId"],
  "ntf.email": ["to", "subject", "attach"],
  "ntf.push": ["to", "subject", "attach"],
  "ntf.sms": ["to", "text"],
  "ntf.tg": ["chat", "text"],
  play: ["file"],
  export: ["fileName"],
  unit: ["operation", "parameters"],
  "journal.write": ["text", "level"],
  "net.http": ["method", "url"],
  replicateFrom: ["sourceId", "cameraIds", "heldOnly", "depthSec", "from", "to"],
};
/** Не параметры: чем действие названо */
const SERVICE = new Set(["source", "action", "type"]);
/** Заполненные параметры без своих слов. Выключенный флаг — то же, что его отсутствие. */
export const extraParams = (key: string, values: Values): [id: string, value: unknown][] =>
  Object.entries(dropHidden(key, values)).filter(
    ([id, v]) =>
      !SERVICE.has(id) &&
      (!SAID[key]?.includes(id) || (id === "priority" && v !== "high")) &&
      v !== undefined &&
      v !== null &&
      v !== "" &&
      v !== false &&
      !(Array.isArray(v) && !v.length),
  );

/** Значения без полей, которые сейчас не видны. */
export function dropHidden(key: string, values: Values): Record<string, unknown> {
  const hidden = new Set((STEPS[key]?.fields ?? []).filter((f) => f.on && !f.on(values)).map((f) => f.id));
  return Object.fromEntries(Object.entries(values).filter(([id]) => !hidden.has(id)));
}
/** Видимые поля шага, где выбирают объект: оповещатель, агент экспорта, камера или архив вложения, динамик */
export const unitFields = (key: string, values: Values): string[] =>
  key === "export"
    ? ["exportAgent", "archive"]
    : (STEPS[key]?.fields ?? []).filter((f) => f.type === "unit" && (f.on?.(values) ?? true)).map((f) => f.id);
/** Звук кончается на событии: сразу, через время после него или раньше — по времени (тогда сервер требует и секунды) */
export const endsOnEvent = (until: unknown) => until === "endEvent" || until === "timeOrEvent";
export const isUntil = (duration: unknown) => duration === "endEvent" || duration === "minOrEvent";
/** Поля, где набирают число */
export const NUMBERS = new Set([
  "preset",
  "minutes",
  "afterSec",
  "beforeSec",
  "pulseMs",
  "preSec",
  "fps",
  "speed",
  "holdSec",
  "seconds",
  "videoSec",
  "videoOffsetSec",
]);

export type RelayState = "pulse" | "on" | "off";
export const relayState = (v: Values): RelayState =>
  v["state"] === false ? "off" : v["pulseMs"] !== undefined ? "pulse" : "on";
/** Реле: импульс — включить на время. */
export function withRelayState(v: Values, state: RelayState): Record<string, unknown> {
  const { pulseMs, ...rest } = v;
  return { ...rest, state: state !== "off", ...(state === "pulse" && { pulseMs: pulseMs ?? 1000 }) };
}
