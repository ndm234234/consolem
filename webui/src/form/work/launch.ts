import type { PlanLine } from "../../core/kinds/card";
import type { useT } from "../../core/i18n/I18n";
import { same } from "../../core/draft/draft";
import { typeOf, type FieldSchema } from "../schema";

// ── Поля запуска: paramsSchema сценария (core.task/1) и задания (core.step/1) — плоская JSON Schema ──

export const LAUNCH_TYPES = ["string", "integer", "number", "boolean", "choice", "lines"] as const;
export type LaunchType = (typeof LAUNCH_TYPES)[number];

/** Поле запуска. Что консоль в схеме не правит (пределы, умолчание, описание), остаётся как было. */
export interface LaunchField {
  /** Имя свойства: по нему задание читает значение. Потом не меняется */
  code: string;
  title: string;
  /** null — такого поля консоль не знает: только название и «обязательное» */
  type: LaunchType | null;
  options: readonly string[];
  required: boolean;
  schema: FieldSchema;
}

function launchType(schema: FieldSchema): LaunchType | null {
  const type = typeOf(schema);
  if (schema.enum) return type === "string" ? "choice" : null;
  if (type === "array") return schema.items?.enum ? null : "lines";
  return LAUNCH_TYPES.find((x) => x === type) ?? null;
}
/** Поля по порядку схемы. */
export function launchFields(value: unknown): LaunchField[] {
  const { properties = {}, required = [] } = (value ?? {}) as FieldSchema;
  return Object.entries(properties).map(([code, schema]) => ({
    code,
    title: schema.title ?? "",
    type: launchType(schema),
    options: (schema.enum ?? []).map(String),
    required: required.includes(code),
    schema,
  }));
}

const SHAPE: Record<Exclude<LaunchType, "choice">, FieldSchema> = {
  string: { type: "string" },
  integer: { type: "integer" },
  number: { type: "number" },
  boolean: { type: "boolean" },
  lines: { type: "array", items: { type: "string" } },
};
/** Схема поля другого типа: название и описание остаются, пределы и умолчание прежнего типа — нет. */
export function retyped(
  { title, description }: FieldSchema,
  type: LaunchType,
  options: readonly string[] = [],
): FieldSchema {
  const shape: FieldSchema = type === "choice" ? { type: "string", enum: [...options] } : SHAPE[type];
  return { ...shape, ...(title !== undefined && { title }), ...(description !== undefined && { description }) };
}
/** Другие значения списка. Умолчание, которого в списке больше нет, система не приняла бы. */
export function withOptions(schema: FieldSchema, options: readonly string[]): FieldSchema {
  const { default: usual, ...rest } = schema;
  const kept = options.some((x) => x === usual);
  return { ...rest, enum: [...options], ...(kept && { default: usual }) };
}
export function withTitle(schema: FieldSchema, title: string): FieldSchema {
  const rest = { ...schema };
  delete rest.title;
  return title ? { ...rest, title } : rest;
}

type Fields = readonly Pick<LaunchField, "code" | "schema" | "required">[];
/** Схема с этими полями; остальное в ней — как было. */
export function launchSchema(was: unknown, fields: Fields): FieldSchema {
  const rest = { ...((was ?? { type: "object" }) as FieldSchema) };
  delete rest.required;
  const required = fields.filter((f) => f.required).map((f) => f.code);
  return {
    ...rest,
    properties: Object.fromEntries(fields.map((f) => [f.code, f.schema])),
    ...(required.length > 0 && { required }),
  };
}

/** Код поля — имя для задания: латинские буквы, цифры и «_». */
export const CODE = /^[A-Za-z_]\w*$/;

type T = ReturnType<typeof useT>;
/** Запятая внутри значения: без кавычек одно выглядит как два */
const whole = (option: string) => (option.includes(",") ? `«${option}»` : option);
/** Поле словами: «список: малая, большая; обязательное». */
export function launchText(f: LaunchField, t: T): string {
  const type = f.type ? t(`work.launch.type.${f.type}`) : t("work.launch.type.other");
  return [
    f.options.length ? `${type}: ${f.options.map(whole).join(", ")}` : type,
    f.required && t("work.launch.requiredShort"),
  ]
    .filter(Boolean)
    .join("; ");
}
/** Чем отличаются поля запуска сценария или параметры задания: строка плана на поле. */
export function launchLines(
  was: unknown,
  now: unknown,
  t: T,
  one: "work.launch.one" | "work.paramOne" = "work.launch.one",
): PlanLine[] {
  const [before, after] = [launchFields(was), launchFields(now)];
  const codes = [...new Set([...before, ...after].map((f) => f.code))];
  return codes.flatMap((code) => {
    const a = before.find((f) => f.code === code);
    const b = after.find((f) => f.code === code);
    if (a && b && a.required === b.required && same(a.schema, b.schema)) return [];
    const renamed = a && b && a.title !== b.title;
    const say = (f: LaunchField | undefined) =>
      f ? [renamed && `«${f.title || f.code}»`, launchText(f, t)].filter(Boolean).join(", ") : t("work.launch.none");
    return [{ label: t(one, { name: a?.title || b?.title || code }), from: say(a), to: say(b) }];
  });
}

/** 30 суток: дольше система исхода не ждёт */
export const WAIT_MAX_SEC = 2_592_000;
/** Человек видит минуты, сервер хранит секунды */
export const minutes = (sec: number) => Math.round((sec / 60) * 100) / 100;
/** Срок словами: «90 мин»; нет — «без срока». */
export const limitText = (sec: unknown, t: T) =>
  typeof sec === "number" ? t("work.limit", { n: minutes(sec) }) : t("work.limitNone");
