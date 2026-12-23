import { isRecord, type Edit } from "../../../core/draft/draft";
import type { FieldSchema } from "../../../form/schema";

/** Правка одного поставщика: путь поля через точку → набранное. Числа — текстом: негодное остаётся в поле с ошибкой. */
export interface ProviderEdit {
  /** Поставщика ещё нет на сервере */
  added?: true;
  /** Сервер удалит его после «Применить» */
  removed?: true;
  values: Readonly<Record<string, string | boolean>>;
}
export interface Draft {
  providers: Readonly<Record<string, ProviderEdit>>;
  /** Новый ключ; null — убрать сохранённый */
  secrets: Readonly<Record<string, string | null>>;
}
export const NO_DRAFT: Draft = { providers: {}, secrets: {} };
/** Правка домена: место в объекте и значение. */
export type MapEdit = Pick<Edit, "path" | "value">;
export const MAP_PROVIDERS = ["properties", "mapProviders"];

/** Ключи поставщика — свойства домена: сервер хранит их рядом с mapProviders и стирает вместе с поставщиком. */
export const PROVIDER_KEYS = {
  osm: { main: ["mapOsmKey"], search: ["mapOsmDadataToken", "mapOsmDadataSecret"] },
  google: { main: ["mapGoogleKey"], search: [] },
  yandex: { main: ["mapYandexKey"], search: ["mapYandexGeocodeKey", "mapYandexSuggestKey"] },
  "2gis": { main: ["map2gisKey"], search: ["map2gisGeocodeKey"] },
} as const;
export type ProviderId = keyof typeof PROVIDER_KEYS;
export type SecretName = (typeof PROVIDER_KEYS)[ProviderId]["main" | "search"][number];
export const LAYERS = ["map", "hybrid", "satellite"] as const;
export type LayerId = (typeof LAYERS)[number];
export const isLayer = (v: string): v is LayerId => (LAYERS as readonly string[]).includes(v);

export const PROVIDERS = Object.keys(PROVIDER_KEYS) as ProviderId[];
export const secretsOf = (id: ProviderId): readonly SecretName[] => [
  ...PROVIDER_KEYS[id].main,
  ...PROVIDER_KEYS[id].search,
];

const PROVIDER_OF = new Map<string, ProviderId>(PROVIDERS.flatMap((id) => secretsOf(id).map((name) => [name, id])));
export const isSecret = (name: string): name is SecretName => PROVIDER_OF.has(name);
export const providerOf = (secret: SecretName) => PROVIDER_OF.get(secret);

/** Черновик против того, что сейчас на сервере. Другой администратор удалил поставщика — правок и ключей для него больше
 * нет: сервер сохранил бы ключ без поставщика. Добавил того же — это уже правка, а не новый поставщик. */
export function liveDraft(
  draft: Draft,
  saved: Readonly<Record<string, unknown>>,
  known: readonly ProviderId[] = PROVIDERS,
): Draft {
  const providers = Object.fromEntries(
    PROVIDERS.flatMap((id) => {
      const edit = draft.providers[id];
      if (!edit) return [];
      if (!isRecord(saved[id])) return edit.added && known.includes(id) ? [[id, edit] as const] : [];
      return [[id, edit.added ? { values: edit.values } : edit] as const];
    }),
  );
  const secrets = Object.fromEntries(
    Object.entries(draft.secrets).filter(([name]) => {
      const id = PROVIDER_OF.get(name);
      return id !== undefined && (isRecord(saved[id]) || id in providers);
    }),
  );
  return { providers, secrets };
}

/** Поставщики, которых знает система: остальных консоль не предлагает. */
export const knownProviders = (domain: FieldSchema): readonly ProviderId[] => {
  const declared = domain.properties?.["mapProviders"]?.properties ?? {};
  return PROVIDERS.filter((id) => id in declared);
};

/** Образцы строки: форма по схеме их не проверяет, а адресам карт они нужны. У адреса плиток их несколько — в allOf. */
interface MapField extends FieldSchema {
  pattern?: string;
}
const patternsOf = (s: MapField): string[] => [
  ...(s.pattern === undefined ? [] : [s.pattern]),
  ...(s.allOf ?? []).flatMap(patternsOf),
];
export function schemaAt(schema: FieldSchema | undefined, path: string): MapField | undefined {
  return path.split(".").reduce<FieldSchema | undefined>((s, key) => s?.properties?.[key], schema);
}
/** Умолчание поля: своё или из умолчания группы (центр карты). */
export function defaultAt(schema: FieldSchema | undefined, path: string): unknown {
  const own = schemaAt(schema, path)?.default;
  if (own !== undefined) return own;
  const cut = path.lastIndexOf(".");
  const group = cut < 0 ? undefined : schemaAt(schema, path.slice(0, cut))?.default;
  return isRecord(group) ? group[path.slice(cut + 1)] : undefined;
}
const dig = (from: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((v, key) => (isRecord(v) ? v[key] : undefined), from);

/** Поля поставщика по схеме: у Google — у каждого слоя свои. */
export function pathsOf(schema: FieldSchema | undefined, at = ""): string[] {
  return Object.entries(schema?.properties ?? {}).flatMap(([name, s]) =>
    s.properties ? pathsOf(s, `${at}${name}.`) : [`${at}${name}`],
  );
}

/** Поставщик на экране: сохранённое, поверх — набранное. */
export interface Provider {
  id: ProviderId;
  schema: FieldSchema | undefined;
  saved: unknown;
  edit: ProviderEdit | undefined;
}
/** Значение на сервере: заданное или умолчание. */
export const savedValue = ({ schema, saved }: Provider, path: string): unknown =>
  dig(saved, path) ?? defaultAt(schema, path);
export const flagOf = (p: Provider, path: string) => (p.edit?.values[path] ?? savedValue(p, path)) === true;
export function textOf(p: Provider, path: string): string {
  const v = p.edit?.values[path] ?? savedValue(p, path);
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

const isNumber = (s: FieldSchema | undefined) => s?.type === "integer" || s?.type === "number";
/** Число из поля; NaN — не число. */
export const numberOf = (text: string) => (text.trim() ? Number(text.trim().replace(",", ".")) : NaN);
const valueAt = (p: Provider, path: string): unknown => {
  const typed = p.edit?.values[path];
  if (typeof typed !== "string") return typed ?? savedValue(p, path);
  return isNumber(schemaAt(p.schema, path)) ? numberOf(typed) : typed.trim();
};

/** Набранное поверх прежних правок. Вернули то, что на сервере, — правки нет: иначе она откатила бы чужую. */
export function withValue(p: Provider, path: string, value: string | boolean): ProviderEdit | undefined {
  const base = { ...p, edit: undefined };
  const same = value === (typeof value === "string" ? textOf(base, path) : flagOf(base, path));
  const rest = Object.fromEntries(Object.entries(p.edit?.values ?? {}).filter(([at]) => at !== path));
  if (p.edit?.added || !same) return { ...p.edit, values: { ...rest, [path]: value } };
  return Object.keys(rest).length ? { ...p.edit, values: rest } : undefined;
}

/** Поля, где набранное отличается от сервера. */
export function changedPaths(p: Provider): string[] {
  return Object.keys(p.edit?.values ?? {}).filter((path) => valueAt(p, path) !== savedValue(p, path));
}

export type FieldError = { kind: "name" | "url" | "tiles" } | { kind: "integer" | "number"; min: number; max: number };

/** Пределы масштаба: порядок «наименьший, при открытии, наибольший» уже в них. */
export function zoomRange(p: Provider, path: string): { min: number; max: number } {
  const { minimum: lo = 0, maximum: hi = 19 } = schemaAt(p.schema, path) ?? {};
  const cut = path.lastIndexOf(".") + 1;
  const at = path.slice(0, cut);
  const near = (name: string, spare: number) => {
    const n = numberOf(textOf(p, at + name));
    return Number.isInteger(n) && n >= lo && n <= hi ? n : spare;
  };
  const name = path.slice(cut);
  const min = name === "zoomMin" ? lo : near("zoomMin", lo);
  const max = name === "zoomDefault" ? near("zoomMax", hi) : hi;
  // Границы сами не по порядку: ошибка — у наибольшего масштаба, здесь остаётся предел схемы
  return min <= max ? { min, max } : { min: lo, max: hi };
}
const isZoom = (path: string) => /(^|\.)zoom(Min|Max|Default)$/.test(path);

export function errorAt(p: Provider, path: string): FieldError | null {
  const schema = schemaAt(p.schema, path);
  if (!schema || schema.type === "boolean") return null;
  const value = valueAt(p, path);
  if (isNumber(schema)) {
    const integer = schema.type === "integer";
    const { min, max } = isZoom(path)
      ? zoomRange(p, path)
      : { min: schema.minimum ?? -Infinity, max: schema.maximum ?? Infinity };
    const n = Number(value);
    const fits = value !== undefined && n >= min && n <= max && (!integer || Number.isInteger(n));
    return fits ? null : { kind: integer ? "integer" : "number", min, max };
  }
  const text = typeof value === "string" ? value : "";
  if (path === "name" || path.endsWith(".name"))
    return p.edit?.values[path] !== undefined && !text ? { kind: "name" } : null;
  // Предел адреса объявляет система: консоль проверяет тем же образцом, что и сервер
  if (patternsOf(schema).some((pattern) => !new RegExp(pattern, "u").test(text)))
    return { kind: path.endsWith("tileUrl") ? "tiles" : "url" };
  return null;
}
export const errorsOf = (p: Provider): string[] =>
  p.edit?.removed ? [] : pathsOf(p.schema).filter((path) => errorAt(p, path) !== null);

/** Объявляет ли система этого поставщика. Нет — он остался от прежней системы: его можно только удалить. */
export const isSupported = (p: Provider) => p.schema !== undefined;

/** Показывает ли клиент эту карту: у Google — хотя бы один слой. */
export const isShown = (p: Provider) =>
  schemaAt(p.schema, "enabled")
    ? flagOf(p, "enabled")
    : pathsOf(p.schema).some((path) => path.endsWith(".enabled") && flagOf(p, path));

function put(into: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split(".");
  const last = keys.pop() ?? path;
  let at = into;
  for (const key of keys) {
    const next = at[key];
    const inner = isRecord(next) ? next : {};
    at[key] = inner;
    at = inner;
  }
  at[last] = value;
}

/** Набранное — правками домена: только изменённое. Удаление — null, ключи удалённого стирает сервер; новый поставщик —
 * одна правка со всеми полями. Не число остаётся только на экране. */
export function editsOf(providers: readonly Provider[], secrets: Draft["secrets"]): MapEdit[] {
  // Ключ без своего поставщика сервер сохранил бы, а на экране его не было бы видно
  const own = new Set<string>(providers.filter((p) => !p.edit?.removed).flatMap((p) => secretsOf(p.id)));
  const fields = providers.flatMap((p): MapEdit[] => {
    if (!p.edit) return [];
    const at = [...MAP_PROVIDERS, p.id];
    if (p.edit.removed) return [{ path: at, value: null }];
    const next: Record<string, unknown> = {};
    // Точку сервер принимает только целой
    const pairs = changedPaths(p).flatMap((path) =>
      /(^|\.)center\./.test(path) ? ["lat", "lon"].map((name) => path.replace(/(lat|lon)$/, name)) : [path],
    );
    const paths = [...new Set(pairs)].filter((path) => !Number.isNaN(valueAt(p, path)));
    const whole = paths.filter((path) => !/(^|\.)center\./.test(path) || paths.includes(otherOf(path)));
    for (const path of whole) put(next, path, valueAt(p, path));
    if (p.edit.added) return [{ path: at, value: next }];
    const places = new Set(whole.map((path) => path.replace(/(^|\.)center\.(lat|lon)$/, "$1center")));
    return [...places].map((path) => ({ path: [...at, ...path.split(".")], value: dig(next, path) }));
  });
  // null черновик читает как «значения нет»: сохранённый ключ стирает пустая строка
  const keys = Object.entries(secrets).filter(([name]) => own.has(name));
  return [...fields, ...keys.map(([name, value]) => ({ path: ["properties", name], value: value ?? "" }))];
}
const otherOf = (path: string) => (path.endsWith("lat") ? path.replace(/lat$/, "lon") : path.replace(/lon$/, "lat"));

const flat = (value: unknown, at = ""): Record<string, string | boolean> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([key, v]) => Object.entries(flat(v, at ? `${at}.${key}` : key))),
      )
    : {
        [at]:
          typeof value === "boolean"
            ? value
            : typeof value === "number" || typeof value === "string"
              ? String(value)
              : "",
      };
/** Обратно: правки домена — тем, что стоит в полях. */
export function draftFrom(edits: readonly MapEdit[]): Draft {
  const providers: Record<string, ProviderEdit> = {};
  const secrets: Record<string, string | null> = {};
  for (const { path, value } of edits) {
    const [, name = "", id = "", ...rest] = path;
    if (isSecret(name)) secrets[name] = typeof value === "string" && value !== "" ? value : null;
    else if (rest.length)
      providers[id] = { ...providers[id], values: { ...providers[id]?.values, ...flat(value, rest.join(".")) } };
    else providers[id] = isRecord(value) ? { added: true, values: flat(value) } : { removed: true, values: {} };
  }
  return { providers, secrets };
}

/** Место отказа сервера: «/properties/mapProviders/google/layers/hybrid» → поставщик и поле; ключ — по его имени. */
export function placeOf(field: string, reason: unknown): { id: ProviderId; path: string } | null {
  const name = field.split("/").pop() ?? "";
  const owner = PROVIDER_OF.get(name);
  if (owner) return { id: owner, path: name };
  const [, id = "", rest = ""] = /\/mapProviders\/([^/]+)(?:\/(.+))?$/.exec(field) ?? [];
  const known = PROVIDERS.find((p) => p === id);
  if (!known) return null;
  const path = rest.replaceAll("/", ".");
  return { id: known, path: reason === "zoomOrder" ? [path, "zoomDefault"].filter(Boolean).join(".") : path };
}
