import { useQueryClient } from "@tanstack/react-query";
import { useProblemText } from "../core/i18n/useProblemText";
import { denialOf } from "../core/kinds/rights";
import { useDenialText } from "../core/kinds/useDenialText";
import { unitQuery } from "../core/units/queries";
import { focusField } from "../ui/fieldFocus";
import { toast } from "../ui/toasts";
import { renameInTree, tasks } from "./unitTasks";

/** Где правят имя: name — Unit.name, short — короткое имя в свойствах. */
export const renamePath = (field: "name" | "short") => (field === "name" ? ["name"] : ["properties", "short"]);

/** Переименовать: в строке дерева. Строки нет, а поле имени на экране — в нём; нет и его — дерево раскроет путь к
 * строке, а не сможет — откроет поле в карточке (Tree). Запрет знает только сам объект, а строка его не несёт:
 * сначала прочитать. */
export function useRename() {
  const client = useQueryClient();
  const problemText = useProblemText();
  const denialText = useDenialText();
  return async (id: string, field: "name" | "short") => {
    try {
      const denial = denialOf(await client.query(unitQuery(id)), "edit");
      const inTree = tasks.getState().rows.some((r) => r.type === "node" && r.node.id === id);
      if (denial) toast(denialText(denial));
      else if (inTree || !focusField(id, renamePath(field))) renameInTree({ id, field });
    } catch (e) {
      toast(problemText(e));
    }
  };
}
