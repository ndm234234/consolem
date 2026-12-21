import type { RuleContent, RuleStep, UnitKind } from "../../core/api/gen/contract.schemas";
import { isAcsRelay } from "../../core/units/acsRelay";
import { allSteps, isUnitStep, type UnitStep } from "./model";

type Units = ReadonlyMap<string, { name: string; kind: string; parentId: string | null }>;
type Kinds = ReadonlyMap<string, UnitKind>;

const isRelay = (uid: string, units: Units, kinds: Kinds) => {
  const u = units.get(uid);
  return u !== undefined && isAcsRelay(kinds, u.kind, units.get(u.parentId ?? "")?.kind);
};

/** Реле СКУД, выбранные для «Управлять реле»: такое правило сервер не примет. Внутри области реле не мешает. */
function acsRelays(s: RuleStep, units: Units, kinds: Kinds) {
  if (!isUnitStep(s) || s.action !== "output") return [];
  return (s.target?.include ?? []).filter((i) => i.area === undefined && isRelay(i.uid, units, kinds));
}
/** Их имена через запятую; пусто — таких реле нет. */
export const acsRelayNames = (s: RuleStep, units: Units, kinds: Kinds) =>
  acsRelays(s, units, kinds)
    .map((i) => units.get(i.uid)?.name)
    .join(", ");
/** Те же реле с действием, которое им подходит. Обычные реле и области остаются в «Управлять реле» отдельным шагом. */
export function withCommand(s: UnitStep, units: Units, kinds: Kinds): UnitStep[] {
  const relays = acsRelays(s, units, kinds);
  const rest = (s.target?.include ?? []).filter((i) => !relays.includes(i));
  const command = (target: UnitStep["target"]): UnitStep => ({
    type: "unitAction",
    action: "unit",
    target,
    params: {},
  });
  if (!s.target || !rest.length) return [command(s.target)];
  return [
    { ...s, target: { ...s.target, include: rest } },
    command({ include: relays, exclude: [], gone: [], fromEvent: false }),
  ];
}
/** Правило, которого сервер не примет и выключенным. */
export const isRefused = (c: Pick<RuleContent, "steps">, units: Units, kinds: Kinds) =>
  allSteps(c.steps).some((s) => acsRelays(s, units, kinds).length > 0);
