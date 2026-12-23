import { useVirtualizer } from "@tanstack/react-virtual";
import { useStore } from "zustand";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { editUnit } from "../core/draft/drafts";
import { keep } from "../core/kept";
import { groupPlace } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { ContextMenu } from "../ui/ContextMenu";
import { askFocus } from "../ui/fieldFocus";
import { MenuAt } from "../ui/Menu";
import { useT } from "../core/i18n/I18n";
import { nav, useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { useWatch } from "../core/units/Live";
import { Favorites } from "./Favorites";
import { useReadKnown } from "./useKnown";
import { useStar } from "./useStar";
import { useKindChoice } from "./detectors/kindChoice";
import { kindOfRow, kindRowId } from "./detectors/kindRows";
import { useKindGo } from "./detectors/listPlace";
import "./detectors/kindRows.css";
import { DragChip } from "./drag/DragChip";
import { drag as dragStore, flashSuffix, useDrag } from "./drag/dragStore";
import { useTreeDrag } from "./drag/useTreeDrag";
import { useRowMenu } from "./rowMenu";
import { SelectionBar } from "./SelectionBar";
import type { MoreRow, NodeRow, Row } from "./rows";
import { clearSelection, selection, useSelection } from "./selection";
import { FoundBar, FoundEnd } from "./FoundBar";
import { useSliceCounts } from "./useSliceCounts";
import { TreeHead } from "./TreeHead";
import { TreeRow, type Part } from "./TreeRow";
import { renameInTree, rowAppears, tasks, useTasks, type Renaming } from "./unitTasks";
import { renamePath } from "./useRename";
import { setOpen, treeState } from "./treeState";
import { useEmptyMenu } from "./useEmptyMenu";
import { useFound } from "./useFound";
import { useOpened } from "./useOpened";
import { useReveal } from "./useReveal";
import { canOpen, NETWORK_GROUP } from "./marks";
import { useTreeKeys } from "./useTreeKeys";
import { useTreeMarks } from "./useTreeMarks";
import { useTreeRows, useTreeView } from "./useTree";

const ROW = 32;
/** Строка «Сетевые хранилища» домена */

/** Дерево объектов: рисует только видимые строки. */
export function Tree({ note }: { note?: ReactNode }) {
  const t = useT();
  const client = useQueryClient();
  const tree = useTreeView();
  const empty = useEmptyMenu(tree.slice);
  const { view } = tree;
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const star = useStar();
  useReadKnown();
  const reveal = useReveal(tree);
  const whole = useTreeRows(tree, reveal.pinned);
  const found = useFound(tree);
  const rows: Row[] = found?.rows ?? whole.rows;
  const { more, shape, loaded } = whole;
  // Ничего не выбрали — выделен домен, чья карточка открыта, а без строк доменов — первая строка; в списке найденного —
  // никакая
  const opened = useOpened();
  const first = rows[0]?.type === "node" && rows[0].path === undefined ? rows[0].node.id : null;
  const isRow = first !== null && rows.some((r) => r.type === "node" && r.node.id === opened);
  const selected = place.node ?? (isRow ? opened : first) ?? null;
  const kindChoice = useKindChoice();
  const goKind = useKindGo();
  const picked = useStore(treeState, (s) => s.picked);
  // Объект бывает в дереве не раз: подсвечена строка, по которой щёлкнули
  const current = useMemo(() => {
    const nodes = rows.filter((r) => r.type === "node");
    const own = nodes.filter(
      (r) => r.node.id === selected || (r.key === picked && NETWORK_GROUP.exec(r.node.id)?.[1] === selected),
    );
    const ofKind = `/${kindRowId(kindChoice)}`;
    return own.find((r) => r.key === picked) ?? own[0] ?? nodes.find((r) => r.key === ofKind) ?? null;
  }, [rows, selected, picked, kindChoice]);
  const marked = useSelection((s) => s.ids);
  const checking = useSelection((s) => s.checking);
  const sliceCount = useSliceCounts(tree.slice, tree.group)(tree.slice).text;
  const total = sliceCount.startsWith("≈") ? "" : sliceCount;
  const { marks, check, toggle, range, visible, all } = useTreeMarks(rows, shape, tree.slice, current, found);

  const scroll = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => ROW,
    getItemKey: (i) => rows[i]?.key ?? i,
    overscan: 12,
  });
  const items = list.getVirtualItems();

  const at = current ? rows.indexOf(current) : -1;
  const scrolled = useRef(-1);
  /** Переход, после которого человек сам взялся за дерево: дальше его не двигаем */
  const [taken, setTaken] = useState(-1);
  const take = () => {
    setTaken(reveal.wish);
  };
  const following = at >= 0 && taken !== reveal.wish;
  // Переход: строка открытого объекта — в окне. Ветки выше дочитываются и сдвигают её, поэтому не один раз
  useEffect(() => {
    if (!following) return;
    const first = scrolled.current !== reveal.wish;
    scrolled.current = reveal.wish;
    list.scrollToIndex(at, { align: first && reveal.wish ? "center" : "auto" });
  }, [at, following, reveal.wish, list]);

  // Пришли по ссылке или «Назад», а строки объекта не видно: раскрыть путь к ней
  const showHidden = useEffectEvent((id: string) => {
    if (!found && !rows.some((r) => r.type === "node" && r.node.id === id)) void reveal.show(id, true);
  });
  const { node } = place;
  useEffect(() => {
    if (node) showHidden(node);
  }, [node]);
  // Выбрали другой срез: открытый объект виден и в нём
  const wasSlice = useRef(tree.slice);
  const showInSlice = useEffectEvent((id: string) => {
    if (!found) void reveal.show(id, "slice");
  });
  useEffect(() => {
    if (wasSlice.current !== tree.slice && node) showInSlice(node);
    wasSlice.current = tree.slice;
  }, [tree.slice, node]);
  // Отбор сняли: открытый объект снова на виду, где бы он ни стоял
  const narrowed = found !== null;
  const keepInView = useEffectEvent((id: string) => {
    if (rows.some((r) => r.type === "node" && r.node.id === id)) treeState.setState((s) => ({ wish: s.wish + 1 }));
    else void reveal.show(id);
  });
  const wasNarrowed = useRef(narrowed);
  useEffect(() => {
    if (wasNarrowed.current && !narrowed && node) keepInView(node);
    wasNarrowed.current = narrowed;
  }, [narrowed, node]);

  const watched = useMemo(() => {
    const open = rows.flatMap((r) =>
      r.type === "node" && r.open && kindOfRow(r.node.id) === undefined ? [r.node.id] : [],
    );
    return selected && !groupPlace(selected) ? [selected, ...open] : open;
  }, [rows, selected]);
  useWatch(watched);

  const pick = useCallback(
    (row: NodeRow) => {
      treeState.setState({ picked: row.key });
      const kind = kindOfRow(row.node.id);
      if (kind !== undefined) {
        goKind(kind);
        return;
      }
      const net = NETWORK_GROUP.exec(row.node.id)?.[1];
      // Отбор таблицы хранилищ: строка «Сетевые хранилища» — только их, другая — все
      keep("astor.filter", net ? "network" : "all");
      if (net) {
        go(nodePlace(place, net));
        return;
      }
      if (!selection.getState().checking) clearSelection();
      go(nodePlace(place.app === "hw" ? place : { app: "hw" }, row.node.id));
    },
    [go, place, goKind],
  );
  const [menuAt, setMenuAt] = useState<{ row: NodeRow; anchor: Element } | null>(null);
  const fold = found?.fold;
  const flip = useCallback(
    (row: NodeRow) => {
      if (fold) fold(row.key, !row.open);
      else setOpen(view, [row.node.id], !row.open);
    },
    [view, fold],
  );
  const onPart = useCallback(
    (row: NodeRow, part: Part, e: MouseEvent) => {
      if (part === "toggle") flip(row);
      else if (part === "star") star({ id: row.node.id, name: row.node.name, slice: tree.slice });
      else if (part === "menu") setMenuAt({ row, anchor: e.currentTarget });
      else if (part === "check") void check(row);
      else if (e.shiftKey) range(row, current?.key ?? null);
      else if (e.ctrlKey || e.metaKey) toggle(row);
      else if (checking) void check(row);
      else if (row.key === current?.key && row.expandable) flip(row);
      else if (canOpen(row) || NETWORK_GROUP.test(row.node.id)) pick(row);
      else flip(row);
    },
    [flip, pick, check, toggle, range, checking, current, tree.slice, star],
  );
  const onMore = useCallback(
    (row: MoreRow) => {
      more(row.ref);
    },
    [more],
  );

  const show = useCallback(
    (row: NodeRow) => {
      list.scrollToIndex(rows.indexOf(row), { align: "center" });
    },
    [list, rows],
  );
  const renaming = useTasks((s) => s.renaming);
  const [menuRow, setMenuRow] = useState<NodeRow | null>(null);
  const readUnit = (uid: string) => client.query(unitQuery(uid));
  const menu = useRowMenu();
  const foldRow = useCallback(
    (row: Row, open: boolean) => {
      if (row.type !== "node") return;
      if (fold) fold(row.key, open);
      else setOpen(view, [row.node.id], open);
    },
    [fold, view],
  );
  // Меню карточки сворачивает строки дерева и правит имя в них же
  useEffect(() => {
    tasks.setState({ rows, fold: foldRow });
  }, [rows, foldRow]);
  // «Переименовать», а строки объекта нет: раскрыть путь к ней в этом же срезе и группировке. Дерево её здесь не покажет
  // (хранилище в «Папках», поток, объект без родителя) — имя правят в поле «Все параметры»: срез человека не меняем
  const renameElsewhere = useEffectEvent(async ({ id, field, inline }: Renaming) => {
    if (rows.some((r) => r.type === "node" && r.node.id === id)) return;
    // Новая папка: путь к ней раскрываем и в другом срезе. При поиске и отборе дерево её не покажет — имя в «Все параметры»
    if (inline && !found) {
      showHidden(id);
      return;
    }
    const from = nav.getState().place.node;
    // Путь сервер даёт и туда, где ветка строку не рисует: ждём саму строку
    const shown = !found && (await reveal.show(id, "slice")) && (await rowAppears(id));
    if (shown || tasks.getState().renaming?.id !== id) return;
    renameInTree(null);
    // Пока консоль ждала строку, человек открыл другой объект: его переход не отменять
    if (nav.getState().place.node !== from) return;
    askFocus(id, renamePath(field));
    nav.getState().go({ ...nav.getState().place, app: "hw", node: id, tab: "gen", form: "all" });
  });
  useEffect(() => {
    if (renaming) void renameElsewhere(renaming);
  }, [renaming]);
  const onRename = (uid: string, field: "name" | "short") => (value: string | null) => {
    // Фокус ушёл из поля вслед за Esc или Enter: ответ уже дан
    if (!tasks.getState().renaming) return;
    renameInTree(null);
    scroll.current?.focus();
    if (value === null) return;
    void readUnit(uid).then((unit) => editUnit(unit, field === "name" ? ["name"] : ["properties", "short"], value));
  };
  function move(to: number) {
    const row = rows[to];
    if (row?.type !== "node") return;
    pick(row);
    list.scrollToIndex(to);
  }
  useTreeKeys({
    rows,
    current,
    at,
    area: scroll,
    move: (to) => {
      take();
      move(to);
    },
    flip,
    fold: foldRow,
    mark: { check, visible },
    slice: tree.slice,
  });

  const dragFrom = useTreeDrag({ rows, tree, rowId, rowHeight: ROW, open: foldRow });
  // Перенесли мышью: первая строка на новом месте — в окне. Ветка дочитывается, поэтому ждём её
  const flash = useDrag((s) => s.flash);
  const flashed = useRef(flash);
  useEffect(() => {
    if (!flash.size || flashed.current === flash) return;
    const to = rows.findIndex((r) => r.type === "node" && flash.has(flashSuffix(r.key)));
    if (to < 0) return;
    flashed.current = flash;
    const { select } = dragStore.getState();
    const { place } = nav.getState();
    // Пока ветка читалась, человек открыл другое: остаёмся там
    if (select && select.from !== place) return;
    list.scrollToIndex(to);
    if (select) go(nodePlace(place, select.uid), { link: true });
  }, [flash, rows, list, go]);

  const renamed = !renaming
    ? null
    : current?.node.id === renaming.id
      ? current
      : rows.find((r) => r.type === "node" && r.node.id === renaming.id);
  return (
    <aside id="aside" aria-label={t("tree.title")}>
      <TreeHead
        tree={tree}
        onCollapse={() => {
          list.scrollToOffset(0);
        }}
        onReveal={
          selected
            ? () => {
                void reveal.show(selected);
              }
            : null
        }
      />
      {note}
      {found && <FoundBar found={found} slice={tree.slice} onStep={pick} onShow={show} />}
      <ContextMenu
        items={menuRow ? menu(menuRow) : empty}
        area={
          <div
            className={checking || marked.size > 1 ? "tree selmode" : "tree"}
            id="tree"
            ref={scroll}
            role="tree"
            aria-label={t("tree.title")}
            aria-busy={!loaded}
            aria-multiselectable="true"
            tabIndex={0}
            {...(current && { "aria-activedescendant": rowId(current.key) })}
            onWheel={take}
            onPointerDown={(e) => {
              take();
              dragFrom(e);
            }}
            onContextMenu={(e) => {
              // Клавиша меню — у открытой строки
              const id =
                e.button !== 2 && current
                  ? rowId(current.key)
                  : e.target instanceof Element
                    ? e.target.closest("[role=treeitem]")?.id
                    : undefined;
              setMenuRow(rows.find((r): r is NodeRow => r.type === "node" && rowId(r.key) === id) ?? null);
            }}
          >
            <div style={{ height: list.getTotalSize() }} role="presentation">
              <div style={{ transform: `translateY(${items[0]?.start ?? 0}px)` }} role="presentation">
                {items.map(({ index, key }) => {
                  const row = rows[index];
                  return row ? (
                    <TreeRow
                      key={key}
                      row={row}
                      id={rowId(row.key)}
                      current={row === current}
                      mark={marks.get(row.key) ?? "off"}
                      onPart={onPart}
                      onMore={onMore}
                      strong={
                        row.level === 0 &&
                        ((row.type === "node" && row.path !== undefined) ||
                          tree.slice === "arch" ||
                          tree.slice === "det")
                      }
                      held={row.type === "more" && following && index < at}
                      renaming={row === renamed && renaming ? renaming.field : null}
                      onRename={row === renamed && renaming ? onRename(renaming.id, renaming.field) : undefined}
                    />
                  ) : null;
                })}
              </div>
            </div>
            {found && <FoundEnd found={found} />}
          </div>
        }
      />
      {menuAt && <MenuAt anchor={menuAt.anchor} items={menu(menuAt.row)} onClose={() => setMenuAt(null)} />}
      <DragChip />
      <Favorites />
      <SelectionBar total={found ? "" : total} onAll={all} />
    </aside>
  );
}

const rowId = (key: string) => `row${key}`;
