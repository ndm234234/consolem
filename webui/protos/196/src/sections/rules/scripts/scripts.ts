import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { hasAbility, isOf } from "../../../core/kinds/abilities";
import { hasProfile, type System } from "../../../core/kinds/system";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsQuery } from "../../../core/units/lists";
import { useUnitsOf } from "../work/objects";

const PROFILE = "vms.script/1";
export type Source = "body" | "file";

/** Скрипты всех серверов. units: null — ещё не прочитаны. */
export const useScripts = () => useUnitsOf(PROFILE);
/** Система знает скрипты. */
export const hasScripts = ({ kinds }: Pick<System, "kinds">) => hasProfile(kinds, PROFILE);
/** Вид скрипта, который консоль может завести. */
export const scriptKind = (system: Pick<System, "kinds" | "can">) =>
  system.can("createUnits")
    ? [...system.kinds.values()].find((k) => isOf(system, k.kind, PROFILE) && hasAbility(system, k.kind, "create"))
    : undefined;

export const isOn = ({ properties }: Unit) => properties["enabled"] === true;
export const sourceOf = ({ properties }: Unit): Source => (properties["sourceType"] === "file" ? "file" : "body");
export const textOf = (v: unknown) => (typeof v === "string" ? v : "");

/** Нет уровня «Администрирование» на этот сервер. Скрипт исполняет код на сервере, поэтому без него скрипт не создать. */
export const lacksAdmin = ({ denied }: Pick<Unit, "denied">) =>
  denied?.some(({ right }) => right?.class === "server" && right.level === "admin") === true;

/** Серверы домена: у каждого свои скрипты. undefined — ещё не прочитаны. */
export function useServers(): readonly Unit[] | undefined {
  const { can } = useSystem();
  return useQuery({ ...unitsQuery({ implements: "vms.server/1" }), enabled: can("listUnits") }).data?.filter(
    (s) => s.properties["allocated"] !== false,
  );
}
