import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Rule, RuleFire, Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { hasAbility, isOf } from "../../../core/kinds/abilities";
import type { System } from "../../../core/kinds/system";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { runsQuery } from "../../../core/units/lists";
import { kindsWith } from "../catalog";
import { isMuted, modeOf } from "../model";
import { runsOf, type Run } from "./runs";

const NO_FIRES: readonly RuleFire[] = [];
export interface Runs {
  /** Система объявила работы */
  known: boolean;
  /** null — ещё не прочитаны */
  runs: readonly Run[] | null;
  /** Работы не прочитались: в перечне только то, что знает журнал */
  failed: unknown;
}

/** Запуски сценария. fires — записи журнала о нём: пока их читают, порядок запусков неизвестен. */
export function useRuns(
  scenario: Unit | undefined,
  fires: { data?: readonly RuleFire[] | undefined; isLoading: boolean },
): Runs {
  const { kinds, can } = useSystem();
  const own = kindsWith(kinds, ["core.work/1"]) ?? [];
  const known = scenario !== undefined && own.length > 0 && can("listUnits");
  const { data, error } = useQuery({ ...runsQuery(own, { ref: scenario?.uid ?? "" }), enabled: known });
  const { data: log = NO_FIRES, isLoading } = fires;
  const ready = !isLoading && (data !== undefined || error !== null);
  const runs = useMemo(() => (ready ? runsOf(data ?? [], log) : null), [ready, data, log]);
  return { known, runs, failed: data ? null : error };
}

/** Вид работы, которую человек может завести сам: её создание и есть запуск сценария. */
export function launchKind(system: Pick<System, "kinds" | "can">): UnitKind | undefined {
  if (!system.can("createUnits")) return undefined;
  return [...system.kinds.values()].find(
    (k) =>
      isOf(system, k.kind, "core.work/1") &&
      hasAbility(system, k.kind, "create") &&
      k.createParents?.includes(null) === true,
  );
}
interface Now {
  pending: boolean;
  broken: boolean;
  dirty: boolean;
  now: number;
}
/** Почему сценарий сейчас не запустить: ключ словаря. Запуск выключенного сценария только ждал бы. */
export function launchWhy(rule: Rule, { pending, broken, dirty, now }: Now) {
  if (pending) return "work.run.why.pending";
  if (broken) return "work.run.why.broken";
  if (modeOf(rule) === "off") return "work.run.why.off";
  if (modeOf(rule) === "watch") return "work.run.why.watch";
  // Такой запуск система сразу закончит сбоем, ни одного задания не выполнив
  if (isMuted(rule, now) || rule.status?.state === "off") return "work.run.why.stopped";
  return dirty ? "rules.why.dirty" : null;
}
