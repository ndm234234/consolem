import { useQuery } from "@tanstack/react-query";
import { runUnitAction } from "../../core/api/gen/contract";
import { useSystem } from "../../core/kinds/SystemProvider";
import { uuid } from "../../core/uuid";

const ACTION = "serialPorts.list";
export interface SerialPort {
  name: string;
  description?: string;
}

/** Последовательные порты сервера источника. error — сервер их не назвал: порт вводят сами. */
export function useSerialPorts(serverId: string | null, wanted: boolean) {
  const { can, kinds } = useSystem();
  const able = can("runUnitAction") && kinds.get("server")?.actions?.some((a) => a.id === ACTION) === true;
  const read = useQuery({
    queryKey: ["unit", serverId, "serialPorts"],
    enabled: able && wanted && serverId !== null,
    retry: false,
    queryFn: async () => {
      const answer = await runUnitAction(serverId ?? "", ACTION, { idempotencyKey: uuid(), params: {} });
      return "result" in answer ? (answer.result["items"] as SerialPort[]) : [];
    },
  });
  return { ports: read.data, error: read.error, reading: read.isFetching };
}
