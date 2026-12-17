import { useQueryClient } from "@tanstack/react-query";
import { useProblemText } from "../core/i18n/useProblemText";
import { denialOf } from "../core/kinds/rights";
import { useDenialText } from "../core/kinds/useDenialText";
import { unitQuery } from "../core/units/queries";
import { toast } from "../ui/toasts";
import { renameInTree } from "./unitTasks";

/** Переименовать в дереве. Запрет знает только сам объект, а строка его не несёт: сначала прочитать. */
export function useRename() {
  const client = useQueryClient();
  const problemText = useProblemText();
  const denialText = useDenialText();
  return async (id: string, field: "name" | "short") => {
    try {
      const denial = denialOf(await client.query(unitQuery(id)), "edit");
      if (denial) toast(denialText(denial));
      else renameInTree({ id, field });
    } catch (e) {
      toast(problemText(e));
    }
  };
}
