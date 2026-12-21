import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { commandsOf } from "./unitSpec";

/** Подписи параметров команд единиц: «команда/ключ» → name (прототип 177, F251). Сводка шага и запуск называют ими значения. */
export function useUnitParamNames(): ReadonlyMap<string, string> {
  const { kinds } = useSystem();
  const unitKinds = [...kinds.values()].filter((k) => k.actions?.some((a) => a.id === "unit")).map((k) => k.kind);
  const { data } = useQuery({
    queryKey: ["units", "ruleUnitParamNames", unitKinds],
    enabled: unitKinds.length > 0,
    staleTime: 60_000,
    queryFn: async () => (await listUnits({ kind: unitKinds.join(","), limit: 1000 })).items,
  });
  return new Map(
    (data ?? []).flatMap((u) =>
      commandsOf(u.properties["commands"]).flatMap((c) =>
        c.params.map((p): [string, string] => [`${c.id}/${p.key}`, p.name]),
      ),
    ),
  );
}
