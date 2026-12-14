import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createAction } from "../../core/api/action";
import { createUnits } from "../../core/api/gen/contract";
import type { ProblemError, Unit, UnitsCreateRequest, UnitsCreateResult } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useProblemText } from "../../core/i18n/useProblemText";
import { toast } from "../../ui/toasts";
import { useSystem } from "../../core/kinds/SystemProvider";

// С autoRules сервер сам заводит правила новых объектов: старая просит это у каждого создания (devicesCreate)
const create = createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body));
const createWithRules = createAction<UnitsCreateRequest, UnitsCreateResult>((body) =>
  createUnits(body, { autoRules: true }),
);

interface Options {
  /** Отказ, который покажет поле формы */
  isField: (e: ProblemError) => boolean;
  /** Свой ответ на отказ; true — больше ничего не нужно */
  onRefused?: (refused: UnitsCreateResult["failed"][number]) => boolean;
  onCreated: (unit: Unit | undefined) => void;
}
/** Создать один объект: отказ по полю — в errors, остальное — уведомлением. */
export function useCreate({ isField, onRefused, onCreated }: Options) {
  const client = useQueryClient();
  const { feature } = useSystem();
  const problemText = useProblemText();
  const [errors, setErrors] = useState<readonly ProblemError[]>([]);
  const [busy, setBusy] = useState(false);
  const add = async (item: UnitsCreateRequest["items"][number]) => {
    setBusy(true);
    try {
      const { done, failed } = await (feature("autoRules") ? createWithRules : create)({ items: [item] });
      const refused = failed[0];
      if (refused) {
        const list = refused.errors ?? [refused];
        setErrors(list);
        if (!onRefused?.(refused) && !list.every(isField)) toast(problemText(refused));
        return;
      }
      void client.invalidateQueries({ queryKey: ["tree"] });
      void client.invalidateQueries({ queryKey: ["units"] });
      onCreated(done[0]?.units[0]);
    } catch (e) {
      if (e instanceof ApiError && e.problem?.errors) setErrors(e.problem.errors);
      else toast(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return { add, busy, errors, forget: () => setErrors([]) };
}
