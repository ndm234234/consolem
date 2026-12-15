import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { RuleRunWork, Unit } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsQuery } from "../../../core/units/lists";
import { asFields, entries, typeOf, type Entry, type FieldSchema } from "../../../form/schema";
import { taskKinds } from "../catalog";
import { OUTCOMES, type Outcome } from "../model";

/** Задание: объект с профилем core.step/1, которое запускает правило */
export interface Task {
  uid: string;
  name: string;
  code: string;
  outcomes: readonly Outcome[];
  /** Что задают при запуске: плоская схема */
  fields: readonly Entry[];
  /** Все поля схемы: и те, что форма не рисует, система принимает */
  all: readonly Entry[];
  required: readonly string[];
  timeoutSec: number | null;
}
export type Tasks = ReadonlyMap<string, Task>;

export function taskOf({ uid, name, properties: p }: Pick<Unit, "uid" | "name" | "properties">): Task {
  const declared = Array.isArray(p["outcomes"]) ? (p["outcomes"] as unknown[]) : [];
  const schema: FieldSchema = p["paramsSchema"] ? asFields(p["paramsSchema"] as Record<string, unknown>) : {};
  const all = Object.entries(schema.properties ?? {});
  const drawn = new Set(entries(schema).map(([x]) => x));
  const order = ([, p]: Entry) => p["x-ui-order"] ?? Infinity;
  return {
    uid,
    name,
    code: typeof p["code"] === "string" ? p["code"] : "",
    // Нет поля или пусто — все четыре
    outcomes: declared.length ? OUTCOMES.filter((o) => declared.includes(o)) : OUTCOMES,
    // В том порядке, в каком поля составил человек
    fields: all.filter(([x]) => drawn.has(x)).toSorted((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b))),
    all,
    required: schema.required ?? [],
    timeoutSec: typeof p["timeoutSec"] === "number" ? p["timeoutSec"] : null,
  };
}
/** Задания системы; null — ещё не прочитаны или не нужны. */
export function useTasks(needed = true): Tasks | null {
  const { kinds } = useSystem();
  const own = taskKinds(kinds);
  const { data } = useQuery({ ...unitsQuery({ kind: own.join(",") }), enabled: needed && own.length > 0 });
  return useMemo(() => (data ? new Map(data.map((u) => [u.uid, taskOf(u)])) : null), [data]);
}

type Values = Pick<RuleRunWork, "params" | "paramsFrom">;
const blank = (v: unknown) => v === undefined || v === null || v === "";
/** Обязательные поля, которые не заполнены. from — поля, значения которых система возьмёт при запуске (paramsFrom) */
export const lackOf = (task: Task, { params = {}, paramsFrom: from = {} }: Values): Entry[] =>
  task.all.filter(([name]) => task.required.includes(name) && blank(params[name]) && !(name in from));
/** Значения полей, которых у задания больше нет: система их не примет */
export const staleOf = (task: Task, { params, paramsFrom }: Values): string[] =>
  Object.keys({ ...params, ...paramsFrom }).filter((name) => !task.all.some(([x]) => x === name));
/** Первое значение не по схеме поля */
export const wrongOf = (task: Task, params: RuleRunWork["params"] = {}): Entry | undefined =>
  task.all.find(([name, schema]) => !blank(params[name]) && !fits(schema, params[name]));
function fits(schema: FieldSchema, v: unknown): boolean {
  if (schema.enum && !schema.enum.some((x) => x === v)) return false;
  const type = typeOf(schema);
  switch (type) {
    case "string":
      return typeof v === "string";
    case "boolean":
      return typeof v === "boolean";
    case "array":
      return Array.isArray(v) && v.every((x) => !schema.items || fits(schema.items, x));
    case "integer":
    case "number":
      return (
        typeof v === "number" &&
        (type === "number" || Number.isInteger(v)) &&
        v >= (schema.minimum ?? -Infinity) &&
        v <= (schema.maximum ?? Infinity)
      );
    default:
      return true;
  }
}
/** Запустить задание. Обязательное поле с умолчанием и обязательный переключатель сразу получают значение. */
export function runTask({ uid, fields, required }: Task): RuleRunWork {
  const params = Object.fromEntries(
    fields.flatMap(([name, schema]) => {
      const first = schema.default ?? (typeOf(schema) === "boolean" ? false : undefined);
      return required.includes(name) && first !== undefined ? [[name, first]] : [];
    }),
  );
  return { control: "runWork", kind: uid, ...(Object.keys(params).length > 0 && { params }) };
}
