import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { compareArchivePasses, listArchivePasses, listArchivePassHits } from "../../../core/api/gen/contract";
import type { ArchivePass, ArchivePassHit, ArchivePassVerdict } from "../../../core/api/gen/contract.schemas";
import { ENOUGH } from "./forecast";
import { CHANGES, lot, split, type Group, type Tally } from "./pair";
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
  read: (page: { limit: number; cursor?: string }) => Promise<P>,
) {
  const first = await read({ limit: 1000 });
  const items: P["items"][number][] = [...first.items];
  let cursor = first.nextCursor;
  while (cursor) {
    const page = await read({ limit: 1000, cursor });
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  return { first, items };
}
async function readPair({ before, after }: Pair) {
  const [cmp, was, now] = await Promise.all([
    everyPage((page) => compareArchivePasses(after.id, { with: before.id, ...page })),
    everyPage((page) => listArchivePassHits(before.id, { counted: true, ...page })),
    everyPage((page) => listArchivePassHits(after.id, { counted: true, ...page })),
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
  const ready = enabled && pair !== null && [pair.before, pair.after].every((p) => p.state !== "running");
  const before = useMarking(ready ? pair.before : null);
  const after = useMarking(ready ? pair.after : null);
  const data = useQuery({
    queryKey: ["passPair", pair?.before.id, pair?.after.id, pair?.before.coveredSec, pair?.after.coveredSec],
    enabled: ready,
    staleTime: Infinity,
    queryFn: () => (pair ? readPair(pair) : null),
  });
  const items = data.data?.items ?? [];
  const sides = { before, after };
  const marks = new Map<string, ArchivePassVerdict>();
  for (const x of items) {
    const own = x.group !== "kept" && sides[x.side].marks.get(x.hit.id);
    if (own) marks.set(x.id, own);
  }
  const tallyOf = (g: Group): Tally => {
    const own = items.filter((x) => x.group === g);
    const n = (v: Verdict) => own.filter((x) => marks.get(x.id)?.verdict === v).length;
    return { found: own.length, yes: n("yes"), no: n("no"), skip: n("skip") };
  };
  const [gone, added] = CHANGES.map(tallyOf) as [Tally, Tally];
  const result = { gone: split(gone), added: split(added) };
  const kept = items.length - gone.found - added.found;
  return {
    items,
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
      (m) => pair !== null && Date.parse(m.markedAt) < Date.parse(pair.after.createdAt),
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

/** Перенести отметки прошлой проверки: один раз, когда экран открыли. Не вышло — человек отметит сам. */
function useCarry({ before, after }: Pair): boolean {
  const client = useQueryClient();
  const done = useQuery({
    queryKey: ["passCarry", before.id, after.id, before.state, after.state],
    enabled: before.state !== "running" && after.state !== "running",
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const uid = after.detectorUid;
      if (!uid) return false;
      const all = (await listArchivePasses({ detectorUid: uid, source: "human", limit: 200 })).items.toSorted(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
      const crosses = (p: ArchivePass, x: ArchivePass) => p.from < x.to && x.from < p.to;
      let carried = false;
      for (const pass of [before, after]) {
        if (all.some((h) => h.basedOn === pass.id)) continue;
        // Отметки самой пары видно и без переноса
        const from = all.find((h) => h.basedOn !== before.id && h.basedOn !== after.id && crosses(h, pass));
        if (!from) continue;
        await ensureMarking(pass.id, from.id);
        carried = true;
      }
      if (carried) await client.invalidateQueries({ queryKey: [KEY, "human"] });
      return carried;
    },
  });
  return !done.isPending;
}

/** Разметка сравнения: очередь, кадры и сама отметка. */
export function usePairReview(pair: Pair) {
  const compared = usePair(pair, useCarry(pair));
  const { items, marks, sides } = compared;
  const saveMark = useSaveMark();
  const { saving, save } = useSaving();
  const [chosen, choose] = useState<string | null>(null);
  // Очередь — жребием: иначе первые отметки были бы только о начале суток
  const queue = items.filter((x) => x.group !== "kept").toSorted((a, b) => lot(a.hit.at) - lot(b.hit.at));
  /** Сначала группа, которой не хватает отметок до ответа */
  const nextAfter = (now: ReadonlyMap<string, { verdict: Verdict }>) => {
    const left = queue.filter((x) => !now.has(x.id));
    const judged = (g: Group) =>
      queue.filter((x) => x.group === g && ["yes", "no"].includes(now.get(x.id)?.verdict ?? "")).length;
    return left.find((x) => judged(x.group) < ENOUGH) ?? left[0];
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
      if (ok && !same && next) choose(next.id);
    },
  };
}
export type PairReview = ReturnType<typeof usePairReview>;
