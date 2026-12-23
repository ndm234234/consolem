import { useQueryClient } from "@tanstack/react-query";
import { createAction } from "../core/api/action";
import { createOperation, getUnit } from "../core/api/gen/contract";
import type { Operation, OperationRequest, Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { track } from "../core/ops/queue";
import { toast } from "../ui/toasts";
import { setOpen } from "./treeState";
import { useAllFolders } from "./useAllFolders";
import { useTreeView } from "./useTree";

const start = createAction<OperationRequest, Operation>((body) => createOperation(body));
export const UNDO_SECS = 8;

/** Папку — в другую папку или в корень домена. Ответ — переехала ли она. */
export function useMoveFolder() {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const { view } = useTreeView();
  const { all } = useAllFolders();
  const pathOf = (uid: string) => all?.find((f) => f.uid === uid);

  const step = async ({ uid, name, version, domainId }: Unit, target: string) => {
    // Корень домена — null, а не uid домена: родитель папки — папка или никто
    const move = target === domainId ? null : target;
    const started = await start({ items: [{ uid, move }], expectedVersions: { [uid]: version }, wait: true });
    const { items } = await track(t("folder.title"), started, new Map([[uid, name]]));
    for (const key of [["tree"], ["units"], ["unit", uid]]) void client.invalidateQueries({ queryKey: key });
    const bad = items.find((i) => i.state === "fail");
    if (bad) {
      toast(problemText({ code: bad.code ?? "", ...(bad.params && { params: bad.params }) }));
      return false;
    }
    // Папку видно на новом месте
    setOpen(view, [domainId ?? "", ...(pathOf(target)?.path ?? [])], true);
    go(nodePlace(place, uid), { link: true });
    return true;
  };
  return async (folder: Unit, target: string): Promise<boolean> => {
    const { uid, name } = folder;
    const was = folder.parentId ?? folder.domainId ?? "";
    if (was === target || uid === target || !(await step(folder, target))) return false;
    const undo = async () => {
      try {
        await step(await getUnit(uid), was);
      } catch (e) {
        toast(problemText(e));
      }
    };
    const to = pathOf(target)?.name.split(" / ").at(-1);
    toast(to === undefined ? t("folder.moved.root", { name }) : t("folder.moved", { to, name }), {
      label: t("common.undo"),
      run: () => void undo(),
      secs: UNDO_SECS,
    });
    return true;
  };
}
