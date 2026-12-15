import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { compareArchivePasses, listArchivePasses, listArchivePassHits } from "../../../core/api/gen/contract";
import type { ArchivePass, ArchivePassHit, ArchivePassVerdict } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { CHANGES, lot, split, tallyOf, type Group, type Tally } from "./pair";
import { ensureMarking, KEY, useFrames, useMarking, useSaveMark, useSaving, type Pair, type Verdict } from "./useCheck";

const KIND: Readonly<Record<string, Group>> = { there: "gone", here: "added", both: "kept" };
/** Ссылок на кадры берём столько: очередь длиннее никто за раз не пройдёт */
const AHEAD = 50;

/** Сработка сравнения. Номера сработок у двух прогонов совпадают, поэтому id — свой. */
export interface Item {
  id: string;
  group: Group;
  at: number;
  hit: ArchivePassHit;
  /** Проверка, которая её нашла: у неё же стоит отметка и кадр. Общая — у новой */
  side: "before" | "after";
}
/** Все страницы списка: за неделю сработок больше, чем помещается на одной. */
async function everyPage<P extends { items: unknown[]; nextCursor?: string }>(
  limit: number,
  read: (page: { limit: number; cursor?: string }) => Promise<P>,
) {
  const first = await read({ limit });
  const items: P["items"][number][] = [...first.items];
  let cursor = first.nextCursor;
  while (cursor) {
    const page = await read({ limit, cursor });
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  return { first, items };
}
async function readPair({ before, after }: Pair, limit: number) {
  const [cmp, was, now] = await Promise.all([
    everyPage(limit, (page) => compareArchivePasses(after.id, { with: before.id, ...page })),
    everyPage(limit, (page) => listArchivePassHits(before.id, { counted: true, ...page })),
    everyPage(limit, (page) => listArchivePassHits(after.id, { counted: true, ...page })),
  ]);
  const byId = (list: readonly ArchivePassHit[]) => new Map(list.map((h) => [h.id, h]));
  const [old, fresh] = [byId(was.items), byId(now.items)];
  const items = cmp.items.flatMap((m): Item[] => {
    const side = m.hitId ? "after" : "before";
    const hit = side === "after" ? fresh.get(m.hitId ?? "") : old.get(m.withHitId ?? "");
    const group = KIND[m.kind];
    return hit && group ? [{ id: `${side}/${hit.id}`, group, at: Date.parse(hit.at), hit, side }] : [];
  });
  return { common: cmp.first.common, sec: cmp.first.commonSec, items: items.toSorted((a, b) => a.at - b.at) };
}

/** Сравнение двух проверок и отметки на нём: их читают и строка под кадром, и сам экран. */
export function usePair(pair: Pair | null, enabled = true) {
  const { pageMax } = useSystem().limits;
  const ready = enabled && pair !== null && [pair.before, pair.after].every((p) => p.state !== "running");
  const before = useMarking(ready ? pair.before : null);
  const after = useMarking(ready ? pair.after : null);
  const data = useQuery({
    queryKey: ["passPair", pair?.before.id, pair?.after.id, pair?.before.coveredSec, pair?.after.coveredSec],
    enabled: ready,
    staleTime: Infinity,
    queryFn: () => (pair ? readPair(pair, pageMax) : null),
  });
  const items = data.data?.items ?? [];
  const sides = { before, after };
  const marks = new Map<string, ArchivePassVerdict>();
  for (const x of items) {
    const own = x.group !== "kept" && sides[x.side].marks.get(x.hit.id);
    if (own) marks.set(x.id, own);
  }
  // Очередь — жребием: иначе первые отметки были бы только о начале суток
  const queue = items.filter((x) => x.group !== "kept").toSorted((x, y) => lot(x.hit.at) - lot(y.hit.at));
  const [gone, added] = CHANGES.map((g) =>
    tallyOf(
      queue.filter((x) => x.group === g),
      marks,
    ),
  ) as [Tally, Tally];
  const result = { gone: split(gone), added: split(added) };
  const kept = items.length - gone.found - added.found;
  return {
    items,
    queue,
    marks,
    sides,
    tallies: { gone, added },
    result,
    need: result.gone.need + result.added.need,
    /** Сработок у каждой проверки на общей записи */
    total: { before: kept + gone.found, after: kept + added.found },
    common: data.data?.common ?? [],
    sec: data.data?.sec ?? 0,
    // Отметка старше самой проверки — её поставили на прошлой
    earlier: [...marks.values()].filter(
      (m) => m.carried === true || (pair !== null && Date.parse(m.markedAt) < Date.parse(pair.after.createdAt)),
    ).length,
    loading: pair !== null && (!ready || before.loading || after.loading || data.isPending),
    failed: before.failed || after.failed || data.isError,
    retry: () => {
      before.retry();
      after.retry();
      if (data.isError) void data.refetch();
    },
  };
}
export type Compared = ReturnType<typeof usePair>;

const marksIn = ({ counts: c }: ArchivePass) => (c.yes ?? 0) + (c.no ?? 0) + (c.skip ?? 0);
const crosses = (a: ArchivePass, b: ArchivePass) =>
  Date.parse(a.from) < Date.parse(b.to) && Date.parse(b.from) < Date.parse(a.to);
/** Из скольких разметок выбирать, откуда перенести: у каждой — своё сравнение на сервере */
const SOURCES = 5;

/** Перенести отметки прошлых проверок, когда открыли экран. Сервер переносит из одной разметки и один раз:
 * берём ту, что даст больше. Не вышло — человек отметит сам. */
function useCarry({ before, after }: Pair): boolean {
  const client = useQueryClient();
  const { pageMax } = useSystem().limits;
  const done = useQuery({
    queryKey: ["passCarry", before.id, after.id, before.state, after.state],
    enabled: before.state !== "running" && after.state !== "running",
    // Отметили другую пару и вернулись — переносить уже есть что
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const uid = after.detectorUid;
      if (!uid) return false;
      const all = (await listArchivePasses({ detectorUid: uid, source: "human", limit: 200 })).items.toSorted(
        (a, b) => marksIn(b) - marksIn(a),
      );
      let carried = false;
      for (const pass of [before, after]) {
        if (all.some((h) => h.basedOn === pass.id)) continue;
        // Отметки самой пары видно и без переноса
        const sources = all
          .filter((h) => h.basedOn !== before.id && h.basedOn !== after.id && marksIn(h) > 0 && crosses(h, pass))
          .slice(0, SOURCES);
        const gains = await Promise.all(sources.map((h) => gainOf(pass.id, h.basedOn ?? "", pageMax)));
        const best = sources[gains.indexOf(Math.max(...gains))];
        // Пустую разметку не создаём: она закрыла бы перенос навсегда
        if (!best || Math.max(...gains) === 0) continue;
        await ensureMarking(pass.id, best.id);
        carried = true;
      }
      if (carried) await client.invalidateQueries({ queryKey: [KEY, "human"] });
      return carried;
    },
  });
  return !done.isPending;
}
/** Сколько отметок той проверки подойдёт этой: общие сработки с отметкой. */
async function gainOf(passId: string, from: string, limit: number): Promise<number> {
  try {
    const { items } = await everyPage(limit, (page) =>
      compareArchivePasses(passId, { with: from, kind: "both", ...page }),
    );
    return items.filter((m) => m.withVerdict).length;
  } catch {
    return 0;
  }
}

/** Разметка сравнения: очередь, кадры и сама отметка. */
export function usePairReview(pair: Pair) {
  const compared = usePair(pair, useCarry(pair));
  const { items, queue, marks, sides } = compared;
  const saveMark = useSaveMark();
  const { saving, save } = useSaving();
  const [chosen, choose] = useState<string | null>(null);
  /** Сначала группа, которой не хватает отметок до ответа */
  const nextAfter = (now: ReadonlyMap<string, { verdict: Verdict }>) => {
    const left = queue.filter((x) => !now.has(x.id));
    const short = CHANGES.filter(
      (g) =>
        split(
          tallyOf(
            queue.filter((x) => x.group === g),
            now,
          ),
        ).need > 0,
    ) as readonly Group[];
    return left.find((x) => short.includes(x.group)) ?? left[0];
  };
  const current = items.find((x) => x.id === chosen) ?? nextAfter(marks) ?? queue[0] ?? items[0] ?? null;
  const idsOf = (side: Item["side"]) => {
    const ahead = queue.slice(0, AHEAD).filter((x) => x.side === side);
    return ahead.map((x) => x.hit.id);
  };
  const links = { before: useFrames(pair.before.id, idsOf("before")), after: useFrames(pair.after.id, idsOf("after")) };
  const known = current && links[current.side]?.get(current.hit.id);
  const own = useFrames(current ? pair[current.side].id : "", current && !known ? [current.hit.id] : []);
  return {
    compared,
    current,
    choose,
    link: known ?? (current ? own?.get(current.hit.id) : undefined),
    saving: saving !== null,
    mark: async (verdict: Verdict) => {
      if (!current || current.group === "kept" || saving) return;
      const same = marks.get(current.id)?.verdict === verdict;
      const { markId } = sides[current.side];
      // Открытая остаётся на месте, пока сервер не принял отметку
      choose(current.id);
      const ok = await save(current.id, () =>
        saveMark(pair[current.side].id, markId, current.hit.id, same ? null : verdict),
      );
      const next = nextAfter(new Map<string, { verdict: Verdict }>([...marks, [current.id, { verdict }]]));
      // Пока сервер отвечал, человек мог открыть другую
      if (ok && !same && next) choose((now) => (now === current.id ? next.id : now));
    },
  };
}
export type PairReview = ReturnType<typeof usePairReview>;
