import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getUnit } from "../../../core/api/gen/contract";
import type { Operation, Unit, UnitActionResult } from "../../../core/api/gen/contract.schemas";
import { unitKey } from "../../../core/units/queries";

const DOMAINS = ["units", "domains"];

/**
 * Домен после команды — сразу на экран. Идущее чтение списка отменяем: оно вернуло бы прежнее состояние. Объект в ответе
 * не обязателен: нет его — читаем домен сами; не прочитался — null, состояние принесёт список.
 */
export function usePutDomain() {
  const client = useQueryClient();
  return useCallback(
    async (uid: string, answer: UnitActionResult | Operation): Promise<Unit | null> => {
      const unit = ("result" in answer && answer.unit) || (await getUnit(uid).catch(() => null));
      if (unit) {
        await client.cancelQueries({ queryKey: DOMAINS });
        client.setQueryData<Unit[]>(DOMAINS, (list) => list?.map((d) => (d.uid === uid ? unit : d)));
        client.setQueryData(unitKey(uid), unit);
      }
      void client.invalidateQueries({ queryKey: DOMAINS });
      return unit;
    },
    [client],
  );
}
