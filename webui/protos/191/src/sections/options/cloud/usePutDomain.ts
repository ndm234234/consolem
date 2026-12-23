import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { unitKey } from "../../../core/units/queries";

const DOMAINS = ["units", "domains"];

/** Домен из ответа команды — сразу на экран. Идущее чтение списка отменяем: оно вернуло бы прежнее состояние. */
export function usePutDomain() {
  const client = useQueryClient();
  return useCallback(
    async (unit: Unit) => {
      await client.cancelQueries({ queryKey: DOMAINS });
      client.setQueryData<Unit[]>(DOMAINS, (list) => list?.map((d) => (d.uid === unit.uid ? unit : d)));
      client.setQueryData(unitKey(unit.uid), unit);
      void client.invalidateQueries({ queryKey: DOMAINS });
    },
    [client],
  );
}
