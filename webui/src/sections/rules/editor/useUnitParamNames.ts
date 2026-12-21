import { useMemo } from "react";
import { commandsOf, templatesOf } from "./unitSpec";
import { useAcsSystems } from "./useTemplates";

/** Подписи параметров команд единиц: «команда/ключ» → name (прототип 177, F251). Сводка шага и запуск называют ими значения. */
export function useUnitParamNames(): ReadonlyMap<string, string> {
  const systems = useAcsSystems();
  return useMemo(
    () =>
      new Map(
        systems
          .flatMap((u) => [
            ...templatesOf(u.properties["unitOptions"]).flatMap((x) => x.commands),
            ...commandsOf(u.properties["commands"]),
          ])
          .flatMap((c) => c.params.map((p): [string, string] => [`${c.id}/${p.key}`, p.name])),
      ),
    [systems],
  );
}
