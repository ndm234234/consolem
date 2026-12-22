import type { QueryClient } from "@tanstack/react-query";
import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import { unitQuery } from "./queries";

type Kinds = ReadonlyMap<string, Pick<UnitKind, "implements" | "createParents">>;
const isAcs = (kinds: Kinds, kind: string | null | undefined) =>
  typeof kind === "string" && kinds.get(kind)?.implements?.includes("vms.acs/1") === true;

/**
 * Реле системы СКУД: стоит под её объектом. Обычное реле включает «Управлять реле», а это — только «Команда СКУД,
 * охраны или АСУ ТП». Признак тот же, что у сервера; свойство operations не годится: у реле без шаблона его нет.
 */
export const isAcsRelay = (kinds: Kinds, kind: string, parentKind: string | undefined): boolean =>
  kind === "relay" && isAcs(kinds, parentKind) && !!kinds.get(kind)?.createParents?.some((p) => isAcs(kinds, p));

/** Каким действием правило включает это реле. */
export async function relayAction(
  client: QueryClient,
  kinds: Kinds,
  { kind, parentId }: Pick<Unit, "kind" | "parentId">,
): Promise<"unit" | "output"> {
  const parent = parentId === null ? undefined : await client.query(unitQuery(parentId));
  return isAcsRelay(kinds, kind, parent?.kind) ? "unit" : "output";
}
