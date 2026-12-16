import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { fullName, installOf, packageKinds, versionOf } from "../../../core/kinds/packages";
import type { System } from "../../../core/kinds/system";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsQuery } from "../../../core/units/lists";
import { asFields, entries, refOf } from "../../../form/schema";
import { kindsWith } from "../catalog";
import { PROFILE, useTaskUnits } from "./objects";

/** Вкладка страницы «Задания» */
export const PACKS = "packs";
export const PACKS_LIST = "work:packs";

/** Установленный пакет одной версии */
export interface Pack {
  unit: Unit;
  /** Имя с версией */
  name: string;
  version: string;
  /** Какие задания его запускают; null — задания не прочитаны */
  tasks: readonly Unit[] | null;
}

type Kinds = Pick<System, "kinds">;
/** Поле задания, в котором стоит пакет. */
const packField = ({ kinds }: Kinds, kind: UnitKind | undefined) =>
  entries(asFields(kind?.schema)).find(([, p]) => refOf(p)?.kinds?.some((k) => installOf(kinds.get(k))))?.[0];
/** uid пакета, который запускает задание; нет — пусто. */
export function packOf(system: Kinds, task: Unit): string {
  // Система не ставит пакеты из консоли — поле узнаём по имени из контракта
  const uid = task.properties[packField(system, system.kinds.get(task.kind)) ?? "packageId"];
  return typeof uid === "string" ? uid : "";
}
/** Задание берёт пакет: у его вида есть такое поле. */
export const takesPack = (system: Kinds, kind: string) => packField(system, system.kinds.get(kind)) !== undefined;
/** Новые версии — первыми. */
export const byPack = (a: Pack, b: Pack) =>
  a.unit.name.localeCompare(b.unit.name, undefined, { numeric: true }) ||
  b.version.localeCompare(a.version, undefined, { numeric: true });

/** Пакеты системы. null — видов пакета нет: ничего о пакетах консоль не показывает. */
export function usePacks() {
  const system = useSystem();
  const kinds = packageKinds(system);
  const known = kinds.length > 0 && system.can("listUnits");
  const { data, isError } = useQuery({ ...unitsQuery({ kind: kinds.map((k) => k.kind).join(",") }), enabled: known });
  const { units: tasks } = useTaskUnits();
  const packs = useMemo(() => {
    const byPackage = tasks && new Map<string, Unit[]>();
    for (const x of tasks ?? []) {
      const uid = packOf(system, x);
      byPackage?.set(uid, [...(byPackage.get(uid) ?? []), x]);
    }
    const list = data?.map((unit): Pack => ({
      unit,
      name: fullName(system, unit),
      version: versionOf(unit),
      tasks: byPackage && (byPackage.get(unit.uid) ?? []),
    }));
    return list?.sort(byPack) ?? null;
  }, [data, tasks, system]);
  if (!known) return null;
  const taskKinds = kindsWith(system.kinds, [PROFILE.task]) ?? [];
  return {
    packs,
    failed: isError,
    /** Видно, какие задания запускают пакет */
    counted: taskKinds.some((k) => takesPack(system, k)),
  };
}

/** Вид, чьи пакеты ставят из консоли: команду система выполнит и архив примет. */
export function installKind(system: Pick<System, "kinds" | "can">): UnitKind | undefined {
  const [kind] = packageKinds(system);
  const takesFile = entries(asFields(installOf(kind)?.params)).some(([, p]) => p.format === "file");
  return system.can("runKindAction") && (!takesFile || system.can("uploadFile")) ? kind : undefined;
}
export const useInstallKind = () => installKind(useSystem());
