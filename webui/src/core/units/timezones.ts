import { useQuery } from "@tanstack/react-query";
import { runUnitAction } from "../api/gen/contract";
import type { Unit } from "../api/gen/contract.schemas";
import { useSystem } from "../kinds/SystemProvider";
import { uuid } from "../uuid";

const ACTION = "timezones.list";
interface Timezone {
  id: string;
  name: string;
}

/** Часовые пояса, которые знает операционная система сервера. error — сервер их не назвал: пояс не изменить.
 * Список читает команда, и каждый вызов — запись в журнале: читаем один раз и только у сервера, который сообщает пояс. */
export function useTimezones(unit: Unit) {
  const { can, kinds } = useSystem();
  const able = can("runUnitAction") && kinds.get(unit.kind)?.actions?.some((a) => a.id === ACTION) === true;
  const read = useQuery({
    // Не под ключом объекта: его перечитывают после каждой правки сервера
    queryKey: ["timezones", unit.uid],
    enabled: able && unit.status?.link !== "offline" && typeof unit.properties["timezoneId"] === "string",
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const answer = await runUnitAction(unit.uid, ACTION, { idempotencyKey: uuid(), params: {} });
      return "result" in answer ? (answer.result["items"] as Timezone[]) : [];
    },
  });
  return { zones: read.data, error: read.error, isLoading: read.isLoading };
}

/** Название пояса, как в списке сервера. */
export function useZoneName(unit: Unit) {
  const { zones, isLoading } = useTimezones(unit);
  const name = (id: unknown) => zones?.find((z) => z.id === id)?.name ?? (typeof id === "string" ? id : undefined);
  return { name, isLoading };
}
