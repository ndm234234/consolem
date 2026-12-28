import { type RefObject } from "react";
import { useT } from "../core/i18n/I18n";
import { canRename, isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { busyOf, queue } from "../core/ops/queue";
import { isInCard } from "../ui/pressed";
import { toast } from "../ui/toasts";
import { useFreeKeys } from "../ui/useFreeKeys";
import { useCutPaste } from "./cutPaste";
import { setQuery, useTreeFilter } from "./filter";
import { canOpen, rowsInside } from "./marks";
import { useStarMarked } from "./rowMenu";
import type { NodeRow, Row } from "./rows";
import { clearSelection, useSelection } from "./selection";
import { openTask } from "./unitTasks";
import { useRename } from "./useRename";
import { useStar } from "./useStar";

interface Props {
  rows: readonly Row[];
  current: NodeRow | null;
  /** Где в rows стоит current */
  at: number;
  /** Само дерево: часть клавиш действует, только когда фокус в нём */
  area: RefObject<HTMLElement | null>;
  move: (to: number) => void;
  flip: (row: NodeRow) => void;
  fold: (row: Row, open: boolean) => void;
  mark: { check: (row: NodeRow) => Promise<void>; visible: () => void };
  slice: string;
}
/** Щёлкнули карточку — эти клавиши её: прокрутка. Дереву они вернутся, когда щёлкнут его */
const CARD_KEYS: ReadonlySet<string> = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", " "]);

/** Клавиши дерева: действуют во всём «Оборудовании»; стрелки и пробел — пока не щёлкнули карточку. */
export function useTreeKeys({ rows, current, at, area, move, flip, fold, mark, slice }: Props) {
  const t = useT();
  const system = useSystem();
  const clip = useCutPaste();
  const star = useStar();
  const rename = useRename();
  const starMarked = useStarMarked();
  const q = useTreeFilter((s) => s.q);
  const marked = useSelection((s) => s.ids);
  const checking = useSelection((s) => s.checking);
  const node = current?.node;

  const step = (from: number, by: 1 | -1) => {
    let i = from + by;
    for (let row = rows[i]; row && !(row.type === "node" && canOpen(row)); row = rows[i]) i += by;
    move(i);
  };
  const above = (row: NodeRow): number => {
    const i = rows.findIndex((r) => r.key === row.parentKey);
    const parent = rows[i];
    return parent?.type === "node" && !canOpen(parent) ? above(parent) : i;
  };
  const withCtrl = (code: string): (() => void) | undefined => {
    if (code === "KeyA") return mark.visible;
    if (!current || !node) return;
    if (code === "KeyX") return () => void clip.cut(marked.size > 1 ? [...marked] : [node.id]);
    if (code === "KeyV") return () => clip.paste({ id: node.id, kind: node.kind, domainId: node.unit?.domainId });
    if (code === "ArrowLeft")
      return () => {
        for (const r of rowsInside(rows, current)) if (r.type === "node" && r.open) fold(r, false);
      };
    return;
  };
  const escape = (): (() => void) | undefined => {
    if (clip.ids.length) return clip.drop;
    if (q) return () => setQuery("");
    return checking || marked.size ? clearSelection : undefined;
  };
  const plain = (e: KeyboardEvent): (() => void) | undefined => {
    if (e.key === "Escape") return escape();
    if (CARD_KEYS.has(e.key) && isInCard(e)) return;
    if (e.key === "ArrowDown") return () => step(at, 1);
    if (e.key === "ArrowUp") return () => step(at, -1);
    if ((e.key === "Delete" || e.key === "Backspace") && marked.size > 1)
      return () => openTask({ do: "remove", ids: [...marked] });
    if (!current || !node) return;
    if (e.key === "ArrowRight") {
      if (current.expandable && !current.open) return () => flip(current);
      return () => step(at, 1);
    }
    if (e.key === "ArrowLeft") {
      if (current.open) return () => flip(current);
      return () => move(above(current));
    }
    if (e.key === "*")
      return () => {
        for (const r of rows)
          if (r.type === "node" && r.parentKey === current.parentKey && r.expandable && !r.open) fold(r, true);
      };
    if (e.code === "KeyF") {
      if (marked.size > 1) return starMarked;
      return node.group ? undefined : () => star({ id: node.id, name: node.name, slice });
    }
    if (e.key === " " && checking && !(e.target instanceof HTMLButtonElement)) return () => void mark.check(current);
    if (e.target instanceof Node && area.current?.contains(e.target)) return inTree(e.key, node);
    return;
  };
  // В карточке эти клавиши — её: прокрутка, удаление в списках
  const inTree = (key: string, { id, kind, group }: NodeRow["node"]): (() => void) | undefined => {
    if (key === "Home") return () => move(0);
    if (key === "End") return () => step(rows.length, -1);
    if (key === "Delete" && !group) return () => openTask({ do: "remove", ids: marked.size ? [...marked] : [id] });
    // Имя тома — его место: F2 его не правит и называет причину, как меню (useUnitMenu)
    if (key === "F2" && isOf(system, kind, "vms.volume/1")) return () => toast(t("card.nameNote.volume"));
    if (key === "F2" && !busyOf(queue.getState().job).has(id) && canRename(system, { kind }))
      return () => void rename(id, "name");
    return;
  };
  useFreeKeys((e) => {
    if (e.altKey) return;
    const act = e.ctrlKey || e.metaKey ? (e.shiftKey ? undefined : withCtrl(e.code)) : plain(e);
    if (!act || (e.shiftKey && e.key.startsWith("Arrow"))) return;
    e.preventDefault();
    act();
  });
}
