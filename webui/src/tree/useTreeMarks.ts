import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getTreePaths } from "../core/api/gen/contract";
import { useProblemText } from "../core/i18n/useProblemText";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { nav } from "../core/nav/nav";
import { toast } from "../ui/toasts";
import { useFolderPlan } from "./folderMoves";
import { pickable, readInside, rowMark } from "./inside";
import { plannedBranch, useMoved } from "./movedUnits";
import type { NodeRow, Row, TreeShape } from "./rows";
import { canPick, markOf, rowsBetween, type Mark } from "./marks";
import { dropReading, endReading, selection, startReading, useMark, useSelection } from "./selection";
import type { useFound } from "./useFound";

/** Отметки строк дерева. */
export function useTreeMarks(
  rows: readonly Row[],
  tree: TreeShape,
  slice: string,
  current: NodeRow | null,
  found: ReturnType<typeof useFound>,
) {
  const mark = useMark();
  const problemText = useProblemText();
  const system = useSystem();
  const { selectMax } = system.limits;
  const moved = useMoved();
  const folders = useFolderPlan()?.moves;
  const read = plannedBranch(moved, folders ?? []);
  const shape = useMarkShape(tree, slice);
  // Срез «Детекторы» отмечает только их
  const picks = (row: Row): row is NodeRow => canPick(row) && (slice !== "det" || !shape.holds(row.node));
  /** Домен, сервер, папку, хранилище настраивают по одному: открытые — место, откуда начали */
  const solo = ({ node }: NodeRow) => SOLO.some((profile) => isOf(system, node.kind, profile));
  const ids = useSelection((s) => s.ids);
  const inside = useSelection((s) => s.inside);
  const reading = useSelection((s) => s.reading);
  const checking = useSelection((s) => s.checking);
  // Один объект без галочек — просто открыт
  const shown = checking ? ids.size > 0 : ids.size > 1;
  const above = useAbove(shape.root.layout, shown ? ids : NOTHING);
  const here = () => ({ shownAt: nav.getState().place });

  const marks = useMemo(() => {
    const out = new Map<string, Mark>();
    if (shown)
      for (const row of rows) if (row.type === "node") out.set(row.key, rowMark(rows, row, shape, ids, inside, above));
    if (reading.size)
      for (const row of rows) {
        const next = row.type === "node" && reading.get(row.node.id);
        if (next) out.set(row.key, next.on ? "on" : "off");
      }
    return out;
  }, [rows, shape, ids, inside, above, shown, reading]);

  /** Галочка: устройство само, у папки, сервера и группы — содержимое. */
  const check = async (row: NodeRow) => {
    const { id } = row.node;
    const now = selection.getState();
    // Открытый объект отмечен вместе с первой галочкой
    const opened = current && current.node.id !== id && current.node.id !== now.left ? current : null;
    const first = !now.ids.size && opened && picks(opened) && !solo(opened) ? [opened.node.id] : [];
    if (!shape.holds(row.node)) {
      nav.getState().go({ ...nav.getState().place, node: id });
      mark([...first, id], !now.ids.has(id), { anchor: row.key, checking: true, ...here() });
      return;
    }
    const put = (own: readonly string[], stay: boolean, on?: boolean) => {
      const { ids: marked, inside: were } = selection.getState();
      const all = picks(row) ? [id, ...own] : own;
      const next = on ?? markOf(all, marked) !== "on";
      const target = picks(row) ? id : own[0];
      if (stay && next && target !== undefined) nav.getState().go({ ...nav.getState().place, node: target });
      // Пока консоль читала, отметили ещё что-то: открытый объект отметило уже то нажатие
      mark(next && !marked.size ? [...first, ...all] : all, next, {
        anchor: row.key,
        checking: true,
        inside: new Map(were).set(id, own),
        ...(stay && here()),
      });
    };
    // Второе нажатие до ответа отменяет первое
    if (now.reading.has(id)) {
      dropReading(id);
      return;
    }
    // Содержимое, прочитанное до переноса в плане, устарело: в узле уже другие объекты
    const kept = now.inside.get(id);
    const isFresh = kept && readAt.get(kept)?.every((x, i) => x === [moved, folders][i]);
    const known = found ? pickable(rows, row, shape) : isFresh ? kept : undefined;
    if (known) {
      put(known, true);
      return;
    }
    const on = (marks.get(row.key) ?? "off") !== "on";
    const one = startReading(id, on);
    try {
      const own = await readInside(shape, row.node, row.sections ?? [], selectMax, read);
      readAt.set(own, [moved, folders]);
      // Ушли в другой раздел или к другому объекту: отметки ставим, а оттуда не уводим
      const stay = selection.getState().shownAt === nav.getState().place;
      if (endReading(id, one)) put(own, stay, on);
    } catch (e) {
      if (selection.getState().reading.get(id) !== one) return;
      dropReading(id);
      toast(problemText(e));
    }
  };
  return {
    marks,
    check,
    /** Ctrl+щелчок: сам объект */
    toggle: (row: NodeRow) => {
      if (!picks(row)) return;
      const { id } = row.node;
      const { ids: now, left } = selection.getState();
      // Открытый объект — первый в выборке; папка и сервер — только вместе с такими же
      const taken = current && picks(current) && (!solo(current) || (solo(row) && current.node.id !== left));
      const first = taken ? [current.node.id] : [];
      const on = !now.has(id);
      const uids = on && !now.size ? [...first, id] : [id];
      nav.getState().go({ ...nav.getState().place, node: id });
      mark(uids, on, { anchor: row.key, checking: checking || new Set([...now, ...uids]).size > 1, ...here() });
    },
    range: (row: NodeRow, current: string | null) => {
      const anchor = selection.getState().anchor ?? current ?? row.key;
      const picked = rowsBetween(rows, anchor, row)
        .filter(picks)
        .map((r) => r.node.id);
      mark(picked, true, { fresh: true, anchor, checking: picked.length > 1, ...here() });
    },
    /** Ctrl+A: строки на экране */
    visible: () => {
      const ids = rows.filter(picks).map((r) => r.node.id);
      const [first] = ids;
      if (first === undefined) return;
      nav.getState().go({ ...nav.getState().place, node: first });
      mark(ids, true, { checking: true, ...here() });
    },
    /** Всё в дереве; идёт поиск — всё найденное. */
    all: async () => {
      try {
        mark(
          found
            ? await readFound(found, selectMax)
            : await readInside(shape, null, [{ ref: shape.root }], selectMax, read),
          true,
          here(),
        );
      } catch (e) {
        toast(problemText(e));
      }
    },
  };
}

const SOLO = ["core.domain/1", "vms.server/1", "core.folder/1", "vms.archive/1", "vms.volume/1"];

/** Что берёт галочка: в срезе «Детекторы» — детекторы, у сервера — без его служб. */
function useMarkShape(shape: TreeShape, slice: string): TreeShape {
  const system = useSystem();
  return useMemo(() => {
    const is = (kind: string, profile: string) => isOf(system, kind, profile);
    const service = (kind: string) =>
      !is(kind, "vms.camera/1") && system.kinds.get(kind)?.["x-ui-category"]?.some((c) => c.view === "sys") === true;
    if (slice === "det")
      return {
        ...shape,
        holds: ({ kind }) => !is(kind, "vms.detector/1"),
        takes: ({ kind }) => is(kind, "vms.detector/1"),
      };
    return {
      ...shape,
      takes: (node, parent) => shape.takes(node, parent) && !(is(parent.kind, "vms.server/1") && service(node.kind)),
    };
  }, [shape, slice, system]);
}

const NOTHING: ReadonlySet<string> = new Set();
/** При каких переносах плана прочитано содержимое узла. */
const readAt = new WeakMap<readonly string[], readonly unknown[]>();
/** Узлы раскладки, под которыми стоят объекты. */
function useAbove(layout: string, ids: ReadonlySet<string>): ReadonlySet<string> {
  const { can, limits } = useSystem();
  const plan = useFolderPlan();
  const uids = [...ids];
  const { data } = useQuery({
    queryKey: ["path", "above", layout, uids],
    enabled: uids.length > 0 && can("getTreePaths"),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const parts = Array.from({ length: Math.ceil(uids.length / limits.idsMax) }, (_, i) =>
        uids.slice(i * limits.idsMax, (i + 1) * limits.idsMax),
      );
      const pages = await Promise.all(parts.map((part) => getTreePaths({ layout, ids: part.join(",") })));
      // Не голым списком: его список наблюдения (namedIn) принял бы за имена объектов
      return { chains: pages.flatMap((p) => p.items.flatMap(({ chains }) => chains)) };
    },
  });
  const above = useMemo(
    () => new Set(data?.chains.flatMap((chain) => (plan?.rechain(chain) ?? chain).slice(0, -1).map((s) => s.id))),
    [data, plan],
  );
  return ids.size ? above : NOTHING;
}

async function readFound({ found }: NonNullable<ReturnType<typeof useFound>>, max: number): Promise<string[]> {
  const idsOf = (data: typeof found.data) => data?.pages.flatMap((p) => p.nodes.map((n) => n.id)) ?? [];
  let uids = idsOf(found.data);
  let more = found.hasNextPage;
  while (more && uids.length <= max) {
    const next = await found.fetchNextPage();
    uids = idsOf(next.data);
    more = next.hasNextPage && !next.isError;
  }
  return uids;
}
