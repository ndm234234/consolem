import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { pluginKinds } from "../../core/kinds/plugin";
import { useSystem } from "../../core/kinds/SystemProvider";
import { runsQuery } from "../../core/units/lists";

const numberOf = ({ properties: { short } }: Unit) => Number(short) || Infinity;

/** Плагины сервера по короткому номеру; undefined — ещё не прочитаны. Добавил другой человек — список прочитают заново. */
export function usePlugins({ uid }: Unit): Unit[] | undefined {
  const kinds = pluginKinds(useSystem());
  const { data } = useQuery({
    ...runsQuery(kinds, { parentId: uid }),
    enabled: kinds.length > 0,
  });
  return data?.toSorted((a, b) =>
    numberOf(a) === numberOf(b) ? a.name.localeCompare(b.name) : numberOf(a) - numberOf(b),
  );
}
