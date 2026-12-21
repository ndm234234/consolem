import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDomainChoice } from "../../core/domain/domain";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useText } from "../../core/i18n/useText";
import { allUnits, findUnits, NO_KINDS, unitsByIds, unitsQuery } from "../../core/units/lists";
import { optionsOf } from "../../form/detectors/family";
import { useTypeText } from "../../form/detectors/useTypeText";
import { sliceUnits } from "../sliceUnits";
import { rowsOf, type DetectorRow, type Scope } from "./rows";

const NONE: Unit[] = [];
/** Все детекторы: место, вид и признаки отбирает сам список. */
export const ALL: Scope = { of: "all" };

/** Детекторы области вместе с камерами, а объекты сервера — с серверами. scope undefined — читать не надо. */
export function useDetectors(scope: Scope | undefined) {
  const system = useSystem();
  const { limits, kinds } = system;
  const chosen = useDomainChoice();
  const domainId = scope && "domainId" in scope ? scope.domainId : (chosen ?? undefined);
  const kind = sliceUnits(kinds, "det")?.kinds.join(",") || NO_KINDS;
  const read = useQuery({
    queryKey: ["units", "detectors", domainId],
    enabled: scope !== undefined,
    staleTime: 0,
    queryFn: async () => {
      const list = await allUnits({ kind, ...(domainId !== undefined && { domainId }) });
      const owners = await unitsByIds([...new Set(list.flatMap((d) => d.parentId ?? []))], limits.idsMax);
      return { list, owners: new Map(owners.map((u) => [u.uid, u])) };
    },
  });
  const folders = useQuery({ ...unitsQuery({ implements: "core.folder/1" }), enabled: scope?.of === "folder" });
  // Детекторы нужны дереву, списку и меню: строки считаем, когда пришли данные, а не при каждой перерисовке
  const { data } = read;
  const inFolders = folders.data ?? NONE;
  const rows = useMemo(() => {
    const isServer = (u: Unit) => isOf(system, u.kind, "vms.server/1");
    return data && scope && rowsOf(data.list, data.owners, inFolders, scope, isServer);
  }, [data, inFolders, scope, system]);
  return {
    rows,
    error: read.error,
    retry: () => void read.refetch(),
  };
}

/** Датчик и его камера или канал: строка группы «Входы». */
export interface InputRow {
  unit: Unit;
  owner: Unit;
}
/**
 * Группа «Входы» среза «Детекторы» (старая 58c68440, пробел F214): датчики камер и каналов, не больше selectMax.
 * Вида датчика у системы нет или датчики не прочитались — группы нет, остальной срез работает.
 */
export function useInputs(on: boolean): readonly InputRow[] {
  const { limits, kinds } = useSystem();
  const domainId = useDomainChoice() ?? undefined;
  const read = useQuery({
    queryKey: ["units", "inputs", domainId],
    enabled: on && kinds.has("sensor"),
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const list = await findUnits(
        { kind: "sensor", ...(domainId !== undefined && { domainId }) },
        limits.selectMax,
        signal,
      );
      const owners = await unitsByIds([...new Set(list.flatMap((d) => d.parentId ?? []))], limits.idsMax);
      return list.flatMap((unit) => {
        const owner = owners.find((o) => o.uid === unit.parentId);
        return owner ? [{ unit, owner }] : [];
      });
    },
  });
  return read.data ?? NO_INPUTS;
}
const NO_INPUTS: InputRow[] = [];

/** Вид детектора словами. «Другой» встроенный: вид называет камера. */
export function useDetectorKind(): (row: DetectorRow) => string {
  const system = useSystem();
  const text = useText();
  const typeText = useTypeText();
  return ({ unit, owner }) => {
    if (!isOf(system, unit.kind, "vms.detector/1")) return text(system.kinds.get(unit.kind)?.label) || unit.kind;
    const { detectorKind, template } = unit.properties;
    const option = detectorKind === "other" && owner && optionsOf(owner).find((o) => o.template === template);
    return option ? option.name : typeText(unit);
  };
}
