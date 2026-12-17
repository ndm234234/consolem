import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { runUnitAction } from "../../core/api/gen/contract";
import type { JsonSchema } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import { uuid } from "../../core/uuid";
import type { Pos } from "./usePos";

const ACTION = "pos.parse";
/** Сколько строк читает и «Строки от кассы» */
const LINES = 50;
const PAUSE_MS = 300;

export interface Parsed {
  parser: {
    path: string;
    format: "xml" | "pos";
    functions?: number;
    start?: string[];
    end?: string[];
  } | null;
  problem: { reason: string; line?: number } | null;
  items: { at: string; text: string; mark?: "start" | "end" }[];
  skipped: number;
  receiptLinesMax: number;
}

const asText = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Что сервер получит из последних строк кассы с настройками карточки, вместе с черновиком. Ничего не сохраняет.
 * wanted — ответ нужен экрану. */
export function usePosParse({ unit, schema, value }: Pos, { rawAt = 0, wanted = true } = {}) {
  const { can, kinds } = useSystem();
  const able = can("runUnitAction") && kinds.get(unit.kind)?.actions?.some((a) => a.id === ACTION) === true;
  const path = asText(value("parserFile"));
  const pattern = (schema.properties?.["parserFile"] as JsonSchema | undefined)?.pattern;
  // Команда не принимает путь, который не подходит схеме
  const badPath = path !== null && typeof pattern === "string" && !new RegExp(pattern).test(path);
  const now = JSON.stringify({
    vendor: asText(value("vendor")) ?? undefined,
    encoding: asText(value("encoding")) ?? undefined,
    processing: asText(value("processing")) ?? undefined,
    terminalType: asText(value("terminalType")),
    parserFile: badPath ? null : path,
    limit: LINES,
  });
  const params = usePaused(now);
  const read = useQuery({
    queryKey: ["unit", unit.uid, "posParse", params, rawAt],
    enabled: able && wanted,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const answer = await runUnitAction(unit.uid, ACTION, {
        idempotencyKey: uuid(),
        params: JSON.parse(params) as Record<string, unknown>,
      });
      return ("result" in answer ? answer.result : null) as Parsed | null;
    },
  });
  return {
    able,
    badPath,
    /** Команда читает файл на сохранённом сервере, а в черновике — другой */
    otherServer: path !== null && movedServer({ unit, value }),
    data: read.data ?? undefined,
    error: read.error,
    /** Ответ — на прежние настройки */
    busy: read.isPending || read.isPlaceholderData || params !== now,
  };
}
export type PosParse = ReturnType<typeof usePosParse>;

export const movedServer = ({ unit, value }: Pick<Pos, "unit" | "value">) =>
  (value("serverId") ?? null) !== (unit.properties["serverId"] ?? null);

/** Границы чека, которые поставил парсер XML; undefined — их ищут по словам. */
export function markedBounds(parsed: Parsed | undefined) {
  if (parsed?.parser?.format !== "xml" || parsed.problem) return undefined;
  const first = parsed.items.findIndex((x) => x.mark === "start");
  const end = parsed.items.findIndex((x, i) => x.mark === "end" && i >= first);
  return { first, last: end };
}

function usePaused(value: string): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setPaused(value), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return paused;
}
