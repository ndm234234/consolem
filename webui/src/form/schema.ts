import type { JsonSchema, Text } from "../core/api/gen/contract.schemas";

/** Поле схемы вида: что из JSON Schema и расширений x-* понимает форма. Незнакомое пропускает. */
export interface FieldSchema {
  type?: string | string[];
  title?: string;
  enum?: (string | number)[];
  items?: FieldSchema;
  properties?: Record<string, FieldSchema>;
  required?: string[];
  default?: unknown;
  const?: unknown;
  /** Несколько — готовые варианты, один — образец */
  examples?: (string | number)[];
  allOf?: FieldSchema[];
  if?: FieldSchema;
  then?: FieldSchema;
  else?: FieldSchema;
  description?: string;
  format?: string;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  readOnly?: boolean;
  writeOnly?: boolean;
  "x-label"?: Text;
  "x-enum-labels"?: Record<string, Text>;
  "x-ref"?: { implements?: string[]; kinds?: string[]; scope?: string };
  "x-ui-tab"?: Text;
  "x-ui-group"?: Text;
  "x-ui-order"?: number;
  "x-ui-unit"?: string;
  "x-ui-widget"?: string;
  "x-ui-advanced"?: boolean;
  "x-bound-to"?: string;
  "x-hidden"?: boolean;
  "x-future"?: boolean;
  "x-immutable"?: boolean;
  "x-transient"?: boolean;
  /** Текст с подстановками {имя} */
  "x-template"?: boolean;
  /** Значение задают вручную: без него объект не работает */
  "x-ui-manual"?: boolean;
  /** Параметр самого устройства: консоль пишет его, только если отправляет настройки устройству */
  "x-dev"?: boolean;
}
export type Entry = [name: string, schema: FieldSchema];

// Схема приходит с сервера: её форму проверяет контракт, здесь — единственное место приведения
export const asFields = (schema: JsonSchema | undefined): FieldSchema => schema ?? {};

/** Поля по порядку x-ui-order. Скрытых и временных форма не рисует: значение без правки не меняется. */
export function entries(schema: FieldSchema): Entry[] {
  return Object.entries(schema.properties ?? {})
    .filter(([, p]) => !p["x-hidden"] && !p["x-transient"])
    .sort(([a, x], [b, y]) => (x["x-ui-order"] ?? 1e9) - (y["x-ui-order"] ?? 1e9) || (a < b ? -1 : a > b ? 1 : 0));
}
export const typeOf = (p: FieldSchema) =>
  (Array.isArray(p.type) ? p.type.find((t) => t !== "null") : p.type) ?? (p.enum ? "string" : "");
export const isNullable = (p: FieldSchema) => Array.isArray(p.type) && p.type.includes("null");
export const refOf = (p: FieldSchema) => p["x-ref"] ?? p.items?.["x-ref"] ?? null;

type Widget =
  | "text"
  | "textarea"
  | "switch"
  | "select"
  | "multiselect"
  | "number"
  | "password"
  | "ref"
  | "refs"
  | "json"
  | "group"
  | "schedule"
  | "upload"
  | "path";

/** Чем показать поле; null — нечем: поле только для чтения. */
export function widgetOf(p: FieldSchema): Widget | null {
  const type = typeOf(p);
  switch (p["x-ui-widget"]) {
    case undefined:
      break;
    case "text":
    case "textarea":
    case "switch":
    case "select":
    case "multiselect":
    case "number":
    case "password":
    case "schedule":
      return p["x-ui-widget"];
    case "file":
    case "mask":
      return "text";
    case "ref":
      return type === "array" ? "refs" : "ref";
    case "polygon":
    case "line":
    case "point":
      return "json";
    default:
      return null;
  }
  if (p.writeOnly) return "password";
  if (refOf(p)) return type === "array" ? "refs" : "ref";
  if (p.enum) return "select";
  if (type === "array" && p.items?.enum) return "multiselect";
  if (type === "boolean") return "switch";
  if (type === "integer" || type === "number") return "number";
  if (p.format === "server-file" || p.format === "server-folder") return "path";
  if (type === "string") return p.format === "file" ? "upload" : "text";
  if (type === "object" && p.properties && entries(p).length) return "group";
  return null;
}

/** Поле заполняет сервер, его задают только при создании или показать его нечем. */
export function isReadOnly(p: FieldSchema, creating = false): boolean {
  return !!p.readOnly || !!p["x-future"] || (!!p["x-immutable"] && !creating) || widgetOf(p) === null;
}

export interface Group {
  label: Text | null;
  fields: Entry[];
}
export interface Tab {
  id: string;
  label: Text | null;
  groups: Group[];
}
const labelKey = (t: Text | null) => t?.key ?? t?.text ?? "";

/** Вкладки x-ui-tab и группы x-ui-group в порядке полей. Первая вкладка — «gen», как в прежних ссылках. */
export function tabsOf(fields: Entry[]): Tab[] {
  const tabs: Tab[] = [];
  for (const entry of fields) {
    const tabLabel = entry[1]["x-ui-tab"] ?? null;
    const groupLabel = entry[1]["x-ui-group"] ?? null;
    let tab = tabs.find((x) => labelKey(x.label) === labelKey(tabLabel));
    if (!tab) tabs.push((tab = { id: tabs.length ? `sf${tabs.length}` : "gen", label: tabLabel, groups: [] }));
    let group = tab.groups.find((x) => labelKey(x.label) === labelKey(groupLabel));
    if (!group) tab.groups.push((group = { label: groupLabel, fields: [] }));
    group.fields.push(entry);
  }
  return tabs.length ? tabs : [{ id: "gen", label: null, groups: [{ label: null, fields: [] }] }];
}

/** Значения нового объекта по умолчанию. */
export function defaults(schema: FieldSchema): Record<string, unknown> {
  return Object.fromEntries(
    entries(schema).flatMap(([name, p]) =>
      "default" in p && !p.readOnly && !p.writeOnly ? [[name, structuredClone(p.default)]] : [],
    ),
  );
}

/** Объект без описания вида: свойства как пришли, только просмотр. */
export function unknownFields(properties: Record<string, unknown>): FieldSchema {
  return {
    properties: Object.fromEntries(
      Object.keys(properties)
        .sort()
        .map((name) => [name, { readOnly: true }]),
    ),
  };
}

/** Схема под значения объекта: ветки allOf и if/then/else. */
export function solve(schema: FieldSchema, values: Readonly<Record<string, unknown>>): FieldSchema {
  const { allOf = [], if: when, then, else: otherwise, ...own } = schema;
  const branch = when && (holds(when, values) ? then : otherwise);
  return [...allOf, ...(branch ? [branch] : [])].map((s) => solve(s, values)).reduce(merge, own);
}
/** Поле с подписью из первой части схемы, где она есть, — какими бы ни были условия: словами для поля, которое сейчас скрыто. */
export function namedField(schema: FieldSchema, name: string): FieldSchema | undefined {
  const own = schema.properties?.[name];
  if (own?.["x-label"]) return own;
  for (const part of [...(schema.allOf ?? []), schema.then, schema.else]) {
    const found = part && namedField(part, name);
    if (found) return found;
  }
  return undefined;
}
function merge(a: FieldSchema, b: FieldSchema): FieldSchema {
  const properties = { ...a.properties };
  for (const [name, p] of Object.entries(b.properties ?? {})) properties[name] = { ...properties[name], ...p };
  const required = [...new Set([...(a.required ?? []), ...(b.required ?? [])])];
  return { ...a, ...b, properties, ...(required.length && { required }) };
}
function holds({ properties = {}, required = [] }: FieldSchema, values: Readonly<Record<string, unknown>>): boolean {
  const set = (name: string) => values[name] !== undefined && values[name] !== null;
  return (
    required.every(set) &&
    Object.entries(properties).every(([name, p]) => {
      if (!set(name)) return true;
      const v = values[name];
      return (!("const" in p) || p.const === v) && (!p.enum || p.enum.some((x) => x === v));
    })
  );
}
