import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allUnits } from "../../../core/units/lists";
import { mergedTemplates, type Template } from "./unitSpec";

/**
 * Системы и контроллеры СКУД: одно чтение на все подписи шаблонов, событий и команд (прототип 177).
 * Их единицы, которых бывает много, здесь не читаем.
 */
export function useAcsSystems(): readonly Unit[] {
  const { kinds } = useSystem();
  const { data } = useQuery({
    queryKey: ["units", "ruleAcsSystems"],
    enabled: kinds.has("acfa"),
    staleTime: 60_000,
    queryFn: () => allUnits({ kind: "acfa" }),
  });
  return data ?? NONE;
}
const NONE: readonly Unit[] = [];

/** Шаблоны систем СКУД по коду модели: подписи шаблона и его событий */
export function useTemplates(): Map<string, Template> {
  const systems = useAcsSystems();
  return useMemo(() => mergedTemplates(systems), [systems]);
}
