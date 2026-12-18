import { useQueryClient } from "@tanstack/react-query";
import { createAction } from "../core/api/action";
import { createUnits } from "../core/api/gen/contract";
import type { UnitsCreateRequest, UnitsCreateResult } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { toast } from "../ui/toasts";
import { folderKind } from "./contents/NewFolderRow";
import { renameInTree } from "./unitTasks";

const create = createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body));

/** Новая папка из меню: создаётся сразу, имя правят в дереве. parentId null — в корне домена. */
export function useNewFolder() {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  return async (parentId: string | null, domainId: string) => {
    try {
      const item = { kind: folderKind(system) ?? "", name: t("folder.newName"), properties: {} };
      const { done, failed } = await create({
        items: [{ ...item, ...(parentId === null ? { domainId } : { parentId }) }],
      });
      const unit = done[0]?.units[0];
      if (!unit) {
        toast(problemText(failed[0]));
        return;
      }
      void client.invalidateQueries({ queryKey: ["tree"] });
      void client.invalidateQueries({ queryKey: ["units"] });
      go({ ...place, app: "hw", node: unit.uid, tab: "gen" });
      renameInTree({ id: unit.uid, field: "name", inline: true });
    } catch (e) {
      toast(problemText(e));
    }
  };
}
