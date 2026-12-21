import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { getUnitSchema } from "../core/api/gen/contract";
import type { JsonSchema, Unit, UnitKind } from "../core/api/gen/contract.schemas";
import { same, shown, type Draft } from "../core/draft/draft";
import { drafts, useDrafts } from "../core/draft/drafts";
import { useSystem } from "../core/kinds/SystemProvider";
import type { System } from "../core/kinds/system";
import { asFields, entries, solve, tabsOf, unknownFields, type FieldSchema } from "./schema";

/** Своя схема объекта (schemaPerUnit). */
const unitSchemaQuery = (unit: Unit) =>
  queryOptions({ queryKey: ["unit", unit.uid, "schema", unit.version], queryFn: () => getUnitSchema(unit.uid) });

/** Схема объекта: своя (schemaPerUnit) или вида. Описания вида нет — свойства как пришли. undefined — ещё читается. */
export function useUnitSchema(unit: Unit): FieldSchema | undefined {
  const { kinds, can } = useSystem();
  const kind = kinds.get(unit.kind);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const own = kind?.schemaPerUnit === true && can("getUnitSchema");
  const read = useQuery({
    ...unitSchemaQuery(unit),
    enabled: own,
    placeholderData: (was) => was,
  });
  return useMemo(() => {
    if (!kind) return unknownFields(unit.properties);
    if (own && read.isPending) return undefined;
    return schemaNow(kind, unit, draft, own ? read.data : undefined);
  }, [kind, own, read.data, read.isPending, unit, draft]);
}

/** Схема вида или объекта (server) при нынешних значениях черновика. */
function schemaNow(kind: UnitKind, unit: Unit, draft: Draft | undefined, server: JsonSchema | undefined): FieldSchema {
  const all = asFields(kind.schema);
  const now = solve(all, unit.properties);
  const base = server ? withExamples(asFields(server), now) : now;
  return draft ? reopen(base, now, solve(all, draftValues(unit, draft))) : base;
}

/** Вкладка «Все параметры», на которой лежит свойство name; null — такого поля в форме нет. */
export async function tabOfField(client: QueryClient, { kinds, can }: System, unit: Unit, name: string) {
  const kind = kinds.get(unit.kind);
  if (!kind) return null;
  const server = kind.schemaPerUnit && can("getUnitSchema") ? await client.query(unitSchemaQuery(unit)) : undefined;
  const schema = schemaNow(kind, unit, drafts.getState().drafts[unit.uid], server);
  return tabsOf(entries(schema)).find((tab) => tab.groups.some((g) => g.fields.some(([n]) => n === name)))?.id ?? null;
}

/** Свойства с черновиком. */
export function draftValues(unit: Unit, draft: Draft | undefined): Record<string, unknown> {
  const names = new Set([...Object.keys(unit.properties), ...(draft?.edits ?? []).map((e) => e.path[1] ?? "")]);
  return Object.fromEntries([...names].map((name) => [name, shown(unit, draft, ["properties", name])]));
}

// Сервер отдаёт решённую схему без вариантов моделей: их берём из описания вида
function withExamples(server: FieldSchema, local: FieldSchema): FieldSchema {
  const properties = Object.fromEntries(
    Object.entries(server.properties ?? {}).map(([name, p]) => {
      const examples = p.examples ?? local.properties?.[name]?.examples;
      return [name, examples ? { ...p, examples } : p];
    }),
  );
  return { ...server, properties };
}

/** Поля, которые черновик открыл, закрыл или изменил, — по новым значениям; остальные — как у сервера. */
function reopen(server: FieldSchema, before: FieldSchema, after: FieldSchema): FieldSchema {
  const properties = { ...server.properties };
  for (const [name, p] of Object.entries(after.properties ?? {}))
    if (!same(before.properties?.[name], p)) properties[name] = p;
  return { ...server, properties };
}
