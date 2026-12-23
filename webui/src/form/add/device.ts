import type { DiscoveryCandidate } from "../../core/api/gen/contract.schemas";
import { isOf } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { asFields, solve, type Entry, type FieldSchema } from "../schema";

export const RECORD = ["none", "always", "motion", "sched"] as const;
export type RecordMode = (typeof RECORD)[number];
export const isRecordMode = (mode: string): mode is RecordMode => RECORD.some((r) => r === mode);
export type Values = Readonly<Record<string, unknown>>;

/** Устройство, которое собираются добавить: как его ввёл человек. */
export interface Device {
  kind: string;
  vendor: string;
  model: string;
  ip: string;
  port: string;
  mac: string;
  /** Адреса потоков RTSP через «;»; у регистратора — шаблон с {канал} */
  rtsp: string;
  /** Свой адрес канала вместо шаблона */
  channelUrls: Readonly<Record<number, string>>;
  login: string;
  password: string;
  name: string;
  identifier: string;
  short: string;
  /** uid или пусто */
  folder: string;
  archive: string;
  record: RecordMode;
  schedule: string;
  lat: string;
  lon: string;
  azimuth: string;
  /** Параметры модели */
  values: Values;
  /** Настройки камеры при добавлении */
  config: "current" | "default" | "template";
  template: string;
  /** Отправлять настройки устройству */
  send: boolean;
}

const EMPTY: Device = {
  kind: "camera",
  vendor: "",
  model: "",
  ip: "",
  port: "80",
  mac: "",
  rtsp: "",
  channelUrls: {},
  login: "",
  password: "",
  name: "",
  identifier: "",
  short: "",
  folder: "",
  archive: "",
  record: "none",
  schedule: "",
  lat: "",
  lon: "",
  azimuth: "",
  values: {},
  config: "current",
  template: "",
  send: false,
};
export const newDevice = (some: Partial<Device>): Device => ({ ...EMPTY, ...some });

export const fromCandidate = (c: DiscoveryCandidate) => ({
  kind: c.type,
  vendor: c.vendor,
  model: c.model,
  ip: c.ip,
  port: String(c.port || 80),
  mac: c.mac,
  login: c.login ?? "",
  password: c.password ?? "",
});

type Kinds = Pick<System, "kinds" | "can">;
export const isCamera = (system: Kinds, kind: string) => isOf(system, kind, "vms.camera/1");

/** Виды устройств, которые заводят в домене сами по себе: камера, источник событий, СКУД. */
export function deviceKinds(system: Kinds): string[] {
  if (!system.can("createUnits")) return [];
  return ["vms.camera/1", "vms.pos/1", "vms.acs/1"].flatMap((profile) => {
    const kind = [...system.kinds.values()].find(
      (k) =>
        k.implements?.includes(profile) &&
        k.capabilities?.includes("create") &&
        k.createParents?.some((p) => p === null),
    );
    return kind ? [kind.kind] : [];
  });
}
/** IP-сервер: регистратор или плата ввода-вывода. Профиля у него нет, и консоль знает его по коду вида */
export const HUB = "ipsrv";

const schemaOf = ({ kinds }: Kinds, kind: string) => asFields(kinds.get(kind)?.schema);
/** Схема вида под производителя и модель. */
export const modelSchema = (system: Kinds, d: Device): FieldSchema =>
  solve(schemaOf(system, d.kind), { ...d.values, vendor: d.vendor, model: d.model });

/** Поле есть у вида, и модель его не прячет. */
export const hasField = (schema: FieldSchema, name: string) => {
  const p = schema.properties?.[name];
  return p !== undefined && !p["x-hidden"];
};

const listed = (system: Kinds, kind: string) =>
  (schemaOf(system, kind).properties?.["vendor"]?.examples ?? []).map(String);
/** Производители, у которых вид знает свои модели (ветки allOf по vendor). */
const branched = (system: Kinds, kind: string) =>
  (schemaOf(system, kind).allOf ?? []).flatMap(({ if: when }) => {
    const v = when?.properties?.["vendor"]?.const;
    return typeof v === "string" || typeof v === "number" ? [String(v)] : [];
  });
/** Виды со своими драйверами: кассу и ACFA выбирают в их типе */
const OWN_DRIVERS = ["eventsrc", "acfa"];

/** Производители вида: список драйверов и те, чьи модели вид знает (у ACFA списка нет, есть только модели). */
export function vendorsOf(system: Kinds, kind: string): string[] {
  const all = [...new Set([...listed(system, kind), ...branched(system, kind)])];
  if (kind !== "camera" && kind !== HUB) return all;
  // Как в старой: драйверы кассы и ACFA ещё перечислены у камеры и IP-сервера; вид оставляет их, только если знает их модели
  const own = new Set(OWN_DRIVERS.flatMap((k) => [...listed(system, k), ...branched(system, k)]));
  const models = new Set(branched(system, kind));
  return all.filter((v) => !own.has(v) || models.has(v));
}
export const modelsOf = (system: Kinds, kind: string, vendor: string): string[] =>
  (solve(schemaOf(system, kind), { vendor }).properties?.["model"]?.examples ?? []).map(String);
const plain = (s: string) => s.replace(/\s+/g, "").toLowerCase();
/** Производитель так, как он написан в списке драйверов: «hik vision» — «Hikvision». */
export const knownVendor = (vendors: readonly string[], vendor: string) =>
  vendors.find((v) => plain(v) === plain(vendor)) ?? null;

/** Параметры модели: в схеме вида скрыты, модель их открыла. */
export function modelFields(system: Kinds, d: Device): Entry[] {
  if (!d.vendor) return [];
  const base = schemaOf(system, d.kind).properties ?? {};
  const core = new Set(["ip", "port", "login", "password", "model", "vendor"]);
  // Временные поля форма объекта не рисует, а здесь они говорят, что создать: каналы, входы.
  // Поворот и команды пресетов настраивают у готовой камеры: пресетов у новой ещё нет
  return Object.entries(modelSchema(system, d).properties ?? {}).filter(
    ([name, p]) =>
      base[name]?.["x-hidden"] === true && !p["x-hidden"] && !core.has(name) && p["x-ui-tab"]?.key !== "tab.camera.ptz",
  );
}

export const isRtsp = (system: Kinds, d: Device) => isCamera(system, d.kind) && /^rtsp$/i.test(d.vendor.trim());
export const isGbt = (system: Kinds, d: Device) => isCamera(system, d.kind) && /^gbt28181$/i.test(d.vendor.trim());
const CHANNELS_MAX = 64;
const RTSP_URLS_MAX = 3;
/** Адреса потоков камеры RTSP: первый — основной. */
export const rtspUrls = (d: Device) =>
  d.rtsp
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
export const tooManyUrls = (d: Device) => rtspUrls(d).length > RTSP_URLS_MAX;
export const channelModel = (n: number) => `${n}_channel_device`;

const count = (value: unknown, max: number) => Math.min(Math.max(0, Math.trunc(Number(value) || 0)), max);
/** Сколько камер даст устройство; 1 — оно само камера. */
export function channelsOf(system: Kinds, d: Device): number {
  if (!isCamera(system, d.kind) || !hasField(modelSchema(system, d), "channels")) return 1;
  const named = isRtsp(system, d) ? /^(\d+)_channel_device$/i.exec(d.model.trim())?.[1] : undefined;
  const byModel = modelSchema(system, d).properties?.["channels"]?.default;
  return Math.max(1, count(named ?? d.values["channels"] ?? byModel, CHANNELS_MAX));
}
/** Регистратор RTSP: число каналов называет модель. */
export function withChannels(d: Device, n: number): Device {
  const channels = Math.max(1, count(n, CHANNELS_MAX));
  const model = channels > 1 ? channelModel(channels) : /^\d+_channel_device$/i.test(d.model) ? "" : d.model;
  return { ...d, model, values: { ...d.values, channels } };
}
/** Число входов виртуальной платы (HttpListener): введённое и пределы; null — это не плата. */
export function inputsRange(system: Kinds, d: Device) {
  const schema = modelSchema(system, d).properties?.["inputs"];
  if (!d.vendor || !schema || schema["x-hidden"]) return null;
  const own = d.values["inputs"] ?? schema.default ?? 1;
  const value = typeof own === "string" || typeof own === "number" ? String(own).trim() : "";
  return { schema, lo: schema.minimum ?? 1, hi: schema.maximum ?? CHANNELS_MAX, value };
}
/** Сколько у платы входов; 0 — не плата или число неверное. */
export function inputsOf(system: Kinds, d: Device): number {
  const range = inputsRange(system, d);
  const n = range && /^\d+$/.test(range.value) ? Number(range.value) : 0;
  return range && n >= range.lo && n <= range.hi ? n : 0;
}
/** Адрес канала: свой или из шаблона; пусто — укажут позже. */
export function channelUrl(d: Device, n: number): string {
  const own = d.channelUrls[n]?.trim();
  if (own) return own;
  const place = /\{(канал|ch|n)\}/gi;
  return d.rtsp.search(place) < 0 ? "" : d.rtsp.trim().replace(place, String(n));
}

/** Нужны ли устройству логин и пароль: без них его добавляют выключенным. */
export function lacksLogin(system: Kinds, d: Device): "both" | "login" | "password" | null {
  const schema = modelSchema(system, d);
  if (isGbt(system, d) || inputsOf(system, d) || !hasField(schema, "login") || !hasField(schema, "password"))
    return null;
  if (d.login.trim() && d.password) return null;
  return d.login.trim() ? "password" : d.password ? "login" : "both";
}
/** Адрес — IPv4: у RTSP, GB/T28181 и особых моделей он свой. */
export function plainAddress(system: Kinds, d: Device): boolean {
  const base = schemaOf(system, d.kind).properties?.["ip"];
  const ip = modelSchema(system, d).properties?.["ip"];
  return (
    !isRtsp(system, d) && !isGbt(system, d) && !!ip && !ip["x-hidden"] && ip.examples?.join() === base?.examples?.join()
  );
}

/** У модели свой вид адреса: экран, окно, USB, RTP. */
export function ownAddress(system: Kinds, d: Device): FieldSchema | null {
  const ip = d.vendor && d.model ? modelSchema(system, d).properties?.["ip"] : undefined;
  return ip?.examples?.length && !ip["x-hidden"] ? ip : null;
}

/** Новый производитель: модель — первая из его списка, порт — какой принят у нового. Списка нет — модель unlisted. */
export function withVendor(system: Kinds, d: Device, vendor: string, unlisted = ""): Device {
  return withModel(system, d, modelsOf(system, d.kind, vendor)[0] ?? unlisted, vendor);
}
export function withModel(system: Kinds, d: Device, model: string, vendor = d.vendor): Device {
  const next = { ...d, vendor, model, values: {}, channelUrls: {} };
  const was = portOf(system, d);
  return d.port === was || d.port === "" ? { ...next, port: portOf(system, next) } : next;
}
const portOf = (system: Kinds, d: Device) =>
  isGbt(system, d) ? "5060" : String(Number(modelSchema(system, d).properties?.["port"]?.default ?? 80));
