import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { same } from "../core/draft/draft";
import { useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { unitsByIds } from "../core/units/lists";
import { toast } from "../ui/toasts";
import { flashRows } from "./drag/dragStore";
import { parentOf } from "../core/units/folderParents";
import { UNDO_SECS, useMoveFolder } from "./useMoveFolder";
import { foldersOf, setFolders } from "./movedUnits";
import { TargetList } from "./TargetList";
import { setOpen } from "./treeState";
import { useAllFolders } from "./useAllFolders";
import { useTreeView } from "./useTree";

export interface FolderTask {
  ids: readonly string[];
  /** move — вместо прежних папок, add — ещё и в эту, put — объект без папки, remove — убрать из этой */
  how: "move" | "add" | "put" | "remove";
}
const DONE = { move: "folder.done.move", add: "folder.done.add", put: "folder.done.put" } as const;

/** Разложить объекты по папкам, папку — перенести в другую папку или в домен. Всё ждёт в плане. Ответ — вышло ли. */
export function useFolderMove() {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const { all } = useAllFolders();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const { view } = useTreeView();
  const moveFolder = useMoveFolder();
  const remove = useFolderRemove();
  return async ({ ids, how }: FolderTask, target: string): Promise<boolean> => {
    if (how === "remove") {
      await remove(new Map(ids.map((id) => [id, target])));
      return true;
    }
    try {
      const items = await unitsByIds(ids, system.limits.idsMax);
      const [folder] = items;
      if (folder && isOf(system, folder.kind, "core.folder/1")) return moveFolder(folder, target);
      const to = all?.find((f) => f.uid === target);
      const name = to?.name.split(" / ").at(-1) ?? "";
      const edits = items.map((unit) => {
        const was = foldersOf(unit);
        const next = how === "move" ? [target] : [...new Set([...was, target])];
        return { unit, was, next };
      });
      if (edits.every((e) => same(e.was, e.next))) {
        toast(t("folder.same", { name }));
        return false;
      }
      putInPlan(t, edits, t(DONE[how], { name, n: items.length }));
      // Объекты видно на новом месте
      if (to) setOpen(view, [to.domainId, ...to.path], true);
      const [first] = ids;
      if (first !== undefined) go(nodePlace(place, first), { link: true });
      return true;
    } catch (e) {
      toast(problemText(e));
      return false;
    }
  };
}

/** Убрать объекты из папок, в которых они стоят: uid объекта → папка. */
export function useFolderRemove() {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  return async (from: ReadonlyMap<string, string>) => {
    try {
      const items = await unitsByIds([...from.keys()], system.limits.idsMax);
      const edits = items.map((unit) => {
        const was = foldersOf(unit);
        return { unit, was, next: was.filter((f) => f !== from.get(unit.uid)) };
      });
      putInPlan(t, edits, t("folder.done.remove", { n: items.length }));
    } catch (e) {
      toast(problemText(e));
    }
  };
}

/** Перенос мышью: папки каждого объекта уже посчитаны. to null — «Без папки»; at — строка, где объекты видно. */
export function useFolderDrop() {
  const t = useT();
  const { view } = useTreeView();
  return (
    edits: readonly FoldersEdit[],
    to: { id: string; name: string; domainId: string; path: readonly string[] } | null,
    at: string,
  ) => {
    const n = edits.length;
    // Ни из одной папки объект не убрали — так и сказать
    const added = edits.every((e) => e.was.length && e.was.every((f) => e.next.includes(f)));
    const text = to
      ? t(added ? "folder.done.add" : "folder.done.move", { name: to.name, n })
      : t("tree.drag.done.out", { n });
    putInPlan(t, edits, text, () => flashRows(edits.flatMap((e) => e.was.map((f) => [f, e.unit.uid] as const))));
    if (to) setOpen(view, [to.domainId, ...to.path, to.id], true);
    // Выбор переходит на новую строку, когда та появится: раньше дерево раскрыло бы все прежние папки объекта
    flashRows(
      edits.map((e) => [at, e.unit.uid] as const),
      edits[0]?.unit.uid,
    );
  };
}

export interface FoldersEdit {
  unit: Unit;
  was: readonly string[];
  next: readonly string[];
}
function putInPlan(t: ReturnType<typeof useT>, edits: readonly FoldersEdit[], text: string, undone?: () => void) {
  for (const { unit, next } of edits) setFolders(unit, next);
  const undo = () => {
    for (const { unit, was } of edits) setFolders(unit, was);
    undone?.();
  };
  toast(text, { label: t("common.undo"), run: undo, secs: UNDO_SECS });
}
const TITLE = { move: "folder.move", add: "folder.add", put: "folder.put", remove: "folder.add" } as const;

/** Список папок у места нажатия: выбор сразу переносит. */
export function FolderDialog({ task, onClose }: { task: FolderTask; onClose: () => void }) {
  const t = useT();
  const system = useSystem();
  const move = useFolderMove();
  const { all } = useAllFolders();
  const domains = useDomains().data;
  const { data: items } = useQuery({
    queryKey: ["units", "folderTargets", task.ids],
    queryFn: () => unitsByIds(task.ids, system.limits.idsMax),
  });
  if (!items || !all || !domains) return null;
  const [first, ...others] = new Set(items.map((u) => u.domainId));
  const domain = others.length ? undefined : domains.find((d) => d.uid === first);
  const folder = items.length > 0 && items.every((u) => isOf(system, u.kind, "core.folder/1"));
  // Где лежат уже все
  const isHere = (uid: string) =>
    items.every((u) => (folder ? (parentOf(u) ?? u.domainId) === uid : foldersOf(u).includes(uid)));
  // «Переместить» ещё и уберёт из других папок
  const leaves = (uid: string) =>
    !folder && task.how === "move" && items.some((u) => foldersOf(u).some((f) => f !== uid));
  const list = all.filter(
    // Папку нельзя положить в себя: и по плану, и на сервере
    (f) => domain && f.domainId === domain.uid && ![...f.path, ...f.onServer].some((uid) => task.ids.includes(uid)),
  );
  const root = folder && domain ? [{ uid: domain.uid, name: t("folder.root", { name: domain.name }) }] : [];
  const who = items.length === 1 ? `«${items[0]?.name ?? ""}»` : t("bulk.title", { n: items.length });
  const title = t(folder ? "folder.moveFolder" : TITLE[task.how]);
  const pick = (uid: string) => {
    onClose();
    void move(task, uid);
  };
  return (
    <TargetList
      title={t("folder.who", { title, who })}
      list={[...root, ...list].map(({ uid, name }) => ({
        uid,
        name,
        here: isHere(uid),
        off: isHere(uid) && !leaves(uid),
        icon: "folder",
        top: uid === domain?.uid,
      }))}
      find={t("folder.find")}
      hint={t("folder.findHint")}
      none={t(others.length ? "folder.mixed" : "tree.found.none")}
      onPick={pick}
      onClose={onClose}
    />
  );
}
