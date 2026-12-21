import type { RuleContent, RuleStep, UnitKind } from "../../core/api/gen/contract.schemas";
import { isAcsRelay } from "../../core/units/acsRelay";
import { allSteps, isUnitStep } from "./model";

type Units = ReadonlyMap<string, { name: string; kind: string; parentId: string | null }>;
type Kinds = ReadonlyMap<string, UnitKind>;

/** Имя реле СКУД, выбранного для «Управлять реле»: такое правило сервер не примет. Внутри области реле не мешает. */
export function acsRelayIn(s: RuleStep, units: Units, kinds: Kinds): string | undefined {
  if (!isUnitStep(s) || s.action !== "output") return undefined;
  const chosen = (s.target?.include ?? []).flatMap((i) => (i.area === undefined ? (units.get(i.uid) ?? []) : []));
  return chosen.find((u) => isAcsRelay(kinds, u.kind, units.get(u.parentId ?? "")?.kind))?.name;
}
/** Правило, которого сервер не примет и выключенным. */
export const isRefused = (c: Pick<RuleContent, "steps">, units: Units, kinds: Kinds) =>
  allSteps(c.steps).some((s) => acsRelayIn(s, units, kinds) !== undefined);
