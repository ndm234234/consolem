// ── Внешний распознаватель в мастере «Добавить на сервер» (прототип 158, F147; старая js/det-kinds.js, recWiz…) ──
// Поля — все поля схемы вида: умолчания, пределы и подписи — из схемы
import type { MessageKey } from "../../core/i18n/languages";
import { entries, typeOf, type FieldSchema } from "../schema";

export const RECOGNIZER = "recognizer.ext";
export const isRecognizer = (kind: string) => kind === RECOGNIZER;

/** Поля, которые задаёт человек: без «Включён» (он — первым, своей строкой) и без того, что заполняет сервер. */
export const fieldsOf = (schema: FieldSchema) =>
  entries(schema).filter(([name, p]) => name !== "enabled" && !p.readOnly);

/** Значение в мастере: введённое, иначе умолчание схемы. Новый распознаватель добавляют, чтобы подключить:
 * мастер предлагает «включён», хотя умолчание схемы — «выключен». */
export function valueOf(schema: FieldSchema, values: Record<string, unknown>, name: string): unknown {
  const v = values[name];
  if (v !== undefined) return v;
  return name === "enabled" ? true : schema.properties?.[name]?.default;
}

export interface Problem {
  key: MessageKey;
  params?: Record<string, number>;
}
/** Проверка до запроса: адрес, порт и оценка — по пределам схемы. Пусто — ошибок нет. */
/** Значение поля строкой: объект и пустое — пустая строка. */
const textOf = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";

export function problemsOf(schema: FieldSchema, values: Record<string, unknown>): Record<string, Problem> {
  const out: Record<string, Problem> = {};
  for (const [name, p] of entries(schema)) {
    const type = typeOf(p);
    if (type === "boolean" || p.enum || p.readOnly) continue;
    const raw = textOf(valueOf(schema, values, name)).trim();
    if (type === "integer" || type === "number") {
      const n = Number(raw);
      const lo = p.minimum;
      const hi = p.maximum;
      if (
        raw === "" ||
        !Number.isFinite(n) ||
        (type === "integer" && !Number.isInteger(n)) ||
        (lo !== undefined && n < lo) ||
        (hi !== undefined && n > hi)
      )
        out[name] =
          lo !== undefined && hi !== undefined
            ? { key: "svc.rec.range", params: { lo, hi } }
            : { key: "svc.rec.number" };
    } else if (name === "address") {
      if (raw === "") out[name] = { key: "svc.rec.noAddress" };
      else if (p.maxLength !== undefined && raw.length > p.maxLength)
        out[name] = { key: "svc.rec.addressLong", params: { n: p.maxLength } };
    } else if (p.maxLength !== undefined && raw.length > p.maxLength)
      out[name] = { key: "svc.rec.tooLong", params: { n: p.maxLength } };
  }
  return out;
}

/** Свойства нового объекта: все поля схемы, как их задал человек. Пароль уходит, только если его ввели. */
export function propertiesOf(schema: FieldSchema, values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, p] of entries(schema)) {
    if (p.readOnly) continue;
    const type = typeOf(p);
    const v = valueOf(schema, values, name);
    if (type === "boolean") out[name] = v === true;
    else if (p.writeOnly) {
      if (typeof v === "string" && v !== "") out[name] = v;
    } else if (type === "integer" || type === "number") out[name] = Number(v);
    else if (p.enum) out[name] = String(v);
    else out[name] = textOf(v).trim();
  }
  return out;
}
