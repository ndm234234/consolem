import type { RuleTrigger } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { asFields, entries, solve, typeOf, type Entry, type FieldSchema } from "../../form/schema";
import { containsOf } from "../../form/rules/contains";
import { isPlainEvent, type EventOption } from "./catalog";
import { withMatch } from "./model";

type Match = RuleTrigger["match"];
/** Чем задают поле события: «от — до», одно число, да/нет, расписание, текст; other — списком. */
type FieldType = "enum" | "bool" | "num" | "range" | "sched" | "text" | "contains" | "other";
export interface EventField {
  name: string;
  schema: FieldSchema;
  type: FieldType;
  /** Порог нагрузки: какие границы у него, говорит поле trend */
  load: boolean;
  /** Поле события, которое консоль называет по-своему (isPlainEvent) */
  plain: boolean;
}
/** «Текст содержит»: строка текста источника, правило ищет в ней слова {contains} */
const isLine = (event: string, name: string, p: FieldSchema) =>
  event === "text" && name === "line" && typeOf(p) === "string";
export interface Range {
  min?: number;
  max?: number;
  outside?: boolean;
}
export type Bound = "min" | "max" | "=";

export const isSet = (v: unknown) => v !== undefined && v !== null && v !== "";
const num = (v: unknown) => (typeof v === "number" ? v : undefined);
export function rangeOf(v: unknown): Range {
  if (typeof v === "number") return { min: v, max: v };
  return isRecord(v) ? range(num(v["min"]), num(v["max"]), v["outside"] === true) : {};
}
const range = (min: number | undefined, max: number | undefined, outside = false): Range => ({
  ...(min !== undefined && { min }),
  ...(max !== undefined && { max }),
  ...(outside && { outside }),
});

function fieldType(p: FieldSchema): FieldType {
  if (p.enum) return "enum";
  const type = typeOf(p);
  if (type === "boolean") return "bool";
  if (type === "integer" || type === "number") return p["x-ui-widget"] === "number" ? "num" : "range";
  if (type !== "string") return "other";
  if (p["x-ui-widget"] === "schedule") return "sched";
  // Ссылка на объект и дата — не свободный текст
  return p["x-ref"] || ["date", "date-time", "time", "uuid"].includes(p.format ?? "") ? "other" : "text";
}
/** Поля события; поле из ветки if/then — пока условие выполнено. */
export function eventFields(o: EventOption | undefined, match: Match): EventField[] {
  if (!o) return [];
  const schema = solve(asFields(o.event.params), match);
  const own = isPlainEvent(o.event.id);
  const list: Entry[] = own
    ? entries(schema)
    : Object.entries(schema.properties ?? {}).filter(([, p]) => !p["x-hidden"] && !p["x-transient"]);
  return list.map(([name, p]) => {
    const entry = name === "entryId" && "listId" in (schema.properties ?? {});
    const type = isLine(o.event.id, name, p) ? "contains" : entry || (own && !p.enum) ? "other" : fieldType(p);
    return {
      name,
      schema: p,
      type,
      load: o.event.id === "load.high" && name === "percent" && isNumber(type),
      plain: own,
    };
  });
}
export const isNumber = (type: FieldType) => type === "num" || type === "range";

/** Записать поле: скрывшиеся поля и границы с другим смыслом уходят. */
export function putField(o: EventOption | undefined, match: Match, name: string, value: unknown): Match {
  let next = withMatch(match, name, value);
  const load = eventFields(o, next).find((f) => f.load);
  if (load && name === "trend") next = withMatch(next, load.name, turned(next[load.name], next["trend"]));
  const shown = new Set(eventFields(o, next).map((f) => f.name));
  const gone = eventFields(o, match).filter((f) => !shown.has(f.name));
  return gone.reduce((m, f) => withMatch(m, f.name, undefined), next);
}
/** Рост и спад хранят одно значение. У выхода из диапазона границы значат другое: их вводят заново. */
function turned(value: unknown, trend: unknown): Range | undefined {
  const { min, max, outside } = rangeOf(value);
  if ((min === undefined && max === undefined) || trend === "leave" || outside) return undefined;
  return trend === "down" ? range(undefined, max ?? min) : range(min ?? max, undefined);
}

export const isLeave = (f: EventField, match: Match) => f.load && match["trend"] === "leave";
/** Границы, которые вводят. */
export function boundsOf(f: EventField, match: Match): Bound[] {
  if (f.load && !isLeave(f, match)) return match["trend"] === "down" ? ["max"] : ["min"];
  return f.type === "num" && !f.load ? ["="] : ["min", "max"];
}
export function withBound(f: EventField, match: Match, bound: Bound, n: number | undefined) {
  if (bound === "=") return n;
  const was = rangeOf(match[f.name]);
  const next = bound === "min" ? range(n, was.max) : range(was.min, n);
  if (!Object.keys(next).length) return undefined;
  return isLeave(f, match) ? { ...next, outside: true } : next;
}
export type RangeError = "between" | "least" | "most" | "order" | "orderOut";
export function rangeError(f: EventField, match: Match): RangeError | null {
  if (!isNumber(f.type) || !isSet(match[f.name])) return null;
  const { min, max } = rangeOf(match[f.name]);
  const { minimum: lo, maximum: hi } = f.schema;
  const bad = (n: number | undefined) =>
    n !== undefined && ((lo !== undefined && n < lo) || (hi !== undefined && n > hi));
  if (bad(min) || bad(max)) return lo === undefined ? "most" : hi === undefined ? "least" : "between";
  if (min !== undefined && max !== undefined && min > max) return isLeave(f, match) ? "orderOut" : "order";
  return null;
}

/** Событие, от которого правило сработает: середина диапазона, значение за границей. */
export function sampleMatch(o: EventOption | undefined, match: Match): Match {
  const fields = eventFields(o, match);
  const found = Object.entries(match).map(([name, v]): [string, unknown] => {
    const words = containsOf(v);
    if (words !== null) return [name, words.join(" ")];
    const f = fields.find((x) => x.name === name);
    return [name, f && isNumber(f.type) && isRecord(v) ? sample(rangeOf(v), f.schema.type === "integer") : v];
  });
  return Object.fromEntries(found.filter(([, v]) => isSet(v)));
}
function sample({ min, max, outside }: Range, whole: boolean): number | undefined {
  if (outside) return max !== undefined ? max + 1 : min !== undefined ? min - 1 : undefined;
  if (min === undefined || max === undefined) return min ?? max;
  const middle = (min + max) / 2;
  return whole ? Math.round(middle) : Math.round(middle * 10) / 10;
}
