import { useEffect, useRef, type PointerEvent } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { busyOf, queue } from "../../core/ops/queue";
import { unitsByIds } from "../../core/units/lists";
import { dragStep } from "../../ui/dragStep";
import { toast } from "../../ui/toasts";
import { useCutPaste } from "../cutPaste";
import { useFolderDrop, useFolderMove } from "../FolderDialog";
import { foldersOf } from "../movedUnits";
import type { NodeRow, Row } from "../rows";
import { selection } from "../selection";
import { treeState } from "../treeState";
import { useAllFolders } from "../useAllFolders";
import type { useTreeView } from "../useTree";
import { drag, endDrag, flashRows } from "./dragStore";
import { nextFolders, pickMovable, placeRefusal, sourcesOf, targetRow } from "./place";

/** Закрытая папка под мышью раскрывается */
const OPEN_MS = 700;
/** Причина словами переноса: у «Вставить сюда» свои слова. */
const dragWords = (key: MessageKey): MessageKey =>
  key === "tree.menu.onlyFolder" ? "tree.drag.onlyFolder" : key === "tree.cut.onlyPlace" ? "tree.drag.onlyPlace" : key;
const MAC = /Mac/.test(navigator.userAgent);

interface Props {
  rows: readonly Row[];
  tree: ReturnType<typeof useTreeView>;
  rowId: (key: string) => string;
  rowHeight: number;
  /** Раскрыть строку */
  open: (row: Row, open: boolean) => void;
}
/** Взятое мышью: пока объекты читаются, list — null. */
interface Held {
  grabbed: NodeRow;
  ids: readonly string[];
  refusal: MessageKey | null;
  list: readonly Unit[] | null;
  folder: boolean;
  from: ReadonlyMap<string, string | null>;
  read: Promise<void>;
  /** Переносимые строки: считаем заново, только когда сменились строки или прочитались объекты */
  src: { rows: readonly Row[]; list: readonly Unit[] | null; keys: ReadonlySet<string> } | null;
  x: number;
  y: number;
  add: boolean;
}

/** Перенос строк дерева мышью в папку, в корень домена и в «Без папки». */
export function useTreeDrag(props: Props) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const { movable } = useCutPaste();
  const move = useFolderMove();
  const drop = useFolderDrop();
  const { all } = useAllFolders();
  const held = useRef<Held | null>(null);
  const area = useRef<HTMLElement | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const hover = useRef<{ key: string; timer: number } | null>(null);

  const leave = () => {
    clearTimeout(hover.current?.timer);
    hover.current = null;
  };
  const noFolders = (): string | null => {
    const { rows, tree } = props;
    if (tree.group !== "folder") return t(tree.groups.includes("folder") ? "tree.drag.noFolders" : "tree.noFolders");
    // Найденное списком: у строки — путь, папок-строк нет
    return rows.some((r) => r.type === "node" && r.path !== undefined) ? t("tree.drag.flat") : null;
  };
  /** Строка под точкой: по высоте строки и прокрутке, без поиска по странице. */
  const rowAt = (x: number, y: number): Row | undefined => {
    const el = area.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return;
    return props.rows[Math.floor((y - box.top + el.scrollTop) / props.rowHeight)];
  };

  /** Что будет, если отпустить здесь. */
  const verdict = (item: Held, over: Row | undefined) => {
    const list = item.list ?? [];
    const [first] = list;
    const who = item.ids.length === 1 ? item.grabbed.node.name : t("bulk.title", { n: item.ids.length });
    const no = (text: string, row: NodeRow | null = null) => ({ row, no: true as const, text });
    const idle = { row: null, no: false as const, text: who, go: null };
    const why = item.refusal ? t(item.refusal) : noFolders();
    if (why !== null) return no(why);
    const row = targetRow(system, props.rows, over);
    if (!row || !first) return idle;
    const { id, kind, name, unit } = row.node;
    const loose = kind === "nofolder";
    const folder = all?.find((f) => f.uid === id);
    const domainId = loose ? id.slice(id.indexOf(":") + 1) : (unit?.domainId ?? folder?.domainId);
    const place = { id, kind, domainId };
    const to = { row, name, domainId: domainId ?? id, path: folder?.path ?? [] };
    if (item.folder) {
      const key = placeRefusal(system, first, place) ?? (folder?.path.includes(first.uid) ? "tree.cut.self" : null);
      if (key) return no(t(dragWords(key)), row);
      return { row, no: false as const, text: t("tree.drag.one", { who, name }), go: { ...to, edits: null } };
    }
    for (const u of list) {
      const key = loose ? (u.domainId === domainId ? null : "tree.cut.other") : placeRefusal(system, u, place);
      if (key) return no(t(dragWords(key)), row);
    }
    const add = item.add && !loose;
    const edits = list.map((u) => {
      const was = foldersOf(u);
      const from = item.from.get(u.uid) ?? null;
      return { unit: u, was, next: nextFolders(was, from, loose ? null : id, add) };
    });
    if (edits.every((e) => e.was.length === e.next.length && e.was.every((f) => e.next.includes(f))))
      return no(loose ? t("folder.none") : t("folder.same", { name }), row);
    const text = loose
      ? t("tree.drag.out")
      : add
        ? t("tree.drag.add", { name })
        : list.length === 1
          ? t("tree.drag.one", { who: first.name, name })
          : t("tree.drag.many", { n: list.length, name });
    return { row, no: false as const, text, go: { ...to, edits } };
  };

  const sources = (item: Held): ReadonlySet<string> => {
    if (item.src?.rows === props.rows && item.src.list === item.list) return item.src.keys;
    const keys = new Set([item.grabbed.key]);
    const at = new Map(item.ids.map((id) => [id, item.from.get(id)]));
    if (item.ids.length > 1)
      for (const r of props.rows) {
        if (r.type !== "node" || !at.has(r.node.id) || r.node.id === item.grabbed.node.id) continue;
        const from = at.get(r.node.id);
        if (!from || r.parentKey?.endsWith(`/${from}`)) keys.add(r.key);
      }
    item.src = { rows: props.rows, list: item.list, keys };
    return keys;
  };

  const show = () => {
    const item = held.current;
    if (!item) return;
    const over = rowAt(item.x, item.y);
    const now = verdict(item, over);
    const { x, y } = item;
    drag.setState({
      chip: { text: now.text, no: now.no, x, y },
      over: now.row?.key ?? null,
      src: item.refusal ? new Set() : sources(item),
    });
    // Закрытая папка и домен под мышью
    const closed =
      over?.type === "node" &&
      over.expandable &&
      !over.open &&
      (["core.folder/1", "core.domain/1"] as const).some((p) =>
        system.kinds.get(over.node.kind)?.implements?.includes(p),
      );
    if (hover.current?.key === (closed ? over.key : undefined)) return;
    leave();
    if (closed) hover.current = { key: over.key, timer: window.setTimeout(() => props.open(over, true), OPEN_MS) };
  };

  const read = async (item: Held) => {
    try {
      const units = await unitsByIds(item.ids, system.limits.idsMax);
      const picked = pickMovable(
        system,
        units,
        item.grabbed.node.id,
        (id) => all?.find((f) => f.uid === id)?.path ?? [id],
      );
      if ("refusal" in picked) item.refusal = picked.refusal;
      else {
        item.folder = picked.folder;
        item.from = sourcesOf(
          system,
          props.rows,
          item.grabbed,
          picked.list.map((u) => ({ uid: u.uid, folders: foldersOf(u) })),
        );
        item.ids = picked.list.map((u) => u.uid);
        item.list = picked.list;
      }
    } catch (e) {
      item.refusal = "tree.drag.what";
      toast(problemText(e));
    }
  };

  const take = (grabbed: NodeRow): Held => {
    const marked = selection.getState().ids;
    const ids = marked.has(grabbed.node.id) ? [...marked] : [grabbed.node.id];
    const busy = busyOf(queue.getState().job);
    const refusal: MessageKey | null =
      grabbed.node.group || !movable(grabbed.node.kind)
        ? "tree.drag.what"
        : ids.some((id) => busy.has(id))
          ? "tree.drag.busy"
          : null;
    const item: Held = {
      grabbed,
      ids,
      refusal,
      list: null,
      folder: false,
      from: new Map(),
      read: Promise.resolve(),
      src: null,
      x: 0,
      y: 0,
      add: false,
    };
    return item;
  };

  /** over — строка, над которой отпустили: пока объекты читались, дерево могло сдвинуться. */
  const commit = async (item: Held, over: Row | undefined) => {
    const now = verdict(item, over);
    if (now.no || !now.go) return;
    const { row, edits, ...to } = now.go;
    const [first] = item.list ?? [];
    if (!first) return;
    // Выбор переходит на строку там, куда положили
    const select = () => treeState.setState({ picked: `${row.key}/${first.uid}` });
    if (edits) {
      select();
      drop(edits, row.node.kind === "nofolder" ? null : { ...to, id: row.node.id }, row.node.id);
      return;
    }
    await move({ ids: [first.uid], how: "move" }, row.node.id);
    select();
    flashRows([[row.node.id, first.uid]]);
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || e.pointerType === "touch" || (MAC && e.ctrlKey) || !(e.target instanceof Element)) return;
    if (e.target.closest(".tw, .n-chk, .n-fav, .n-menu, input, button")) return;
    const id = e.target.closest("[role=treeitem]")?.id;
    const grabbed = props.rows.find((r): r is NodeRow => r.type === "node" && props.rowId(r.key) === id);
    if (!grabbed) return;
    stop.current?.();
    const el = e.currentTarget;
    area.current = el;
    const item = take(grabbed);
    const off = new AbortController();
    const { signal } = off;
    // Клавишу нажали или отпустили, а мышь стоит
    const key = (ev: KeyboardEvent | globalThis.PointerEvent) => {
      const add = ev.ctrlKey || (MAC && ev.altKey);
      if (add === item.add) return;
      item.add = add;
      live.current.show();
    };
    const done = () => {
      off.abort();
      leave();
      held.current = null;
      stop.current = null;
      endDrag();
    };
    window.addEventListener("pointerup", () => off.abort(), { signal });
    window.addEventListener("pointercancel", () => off.abort(), { signal });
    window.addEventListener("selectstart", (ev) => ev.preventDefault(), { signal });
    const cancel = dragStep(
      { x: e.clientX, y: e.clientY, el },
      {
        onStart: () => {
          held.current = item;
          // Отпускание кнопки мыши снимает слушателей само, после Esc — done
          window.addEventListener("keydown", key, { signal });
          window.addEventListener("keyup", key, { signal });
          window.addEventListener("pointermove", key, { signal });
          el.addEventListener("scroll", () => live.current.show(), { signal });
          item.add = e.ctrlKey || (MAC && e.altKey);
          if (!item.refusal && !noFolders()) item.read = read(item).then(() => live.current.show());
        },
        onMove: (x, y) => {
          item.x = x;
          item.y = y;
          live.current.show();
        },
        onEnd: (dropped) => {
          const over = live.current.rowAt(item.x, item.y);
          if (dropped) void item.read.then(() => live.current.commit(item, over));
          done();
        },
      },
      el,
    );
    stop.current = () => {
      cancel();
      done();
    };
  };

  // Мышь слушаем с нажатия, а дерево за это время меняется: зовём то, что видит нынешние строки
  const live = useRef({ show, commit, rowAt });
  useEffect(() => {
    live.current = { show, commit, rowAt };
  });
  // Ветка дочиталась или раскрылась: под мышью уже другая строка
  const { rows } = props;
  useEffect(() => {
    live.current.show();
  }, [rows]);
  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );
  return onPointerDown;
}
