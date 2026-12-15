import { useQuery, useQueryClient } from "@tanstack/react-query";
import { compareArchivePasses, listArchivePasses, listArchivePassHits } from "../../../core/api/gen/contract";
import type {
  ArchivePass,
  ArchivePassFrameLink,
  ArchivePassHit,
  ArchivePassVerdict,
} from "../../../core/api/gen/contract.schemas";
import { GROUPS, lot, pairOutcome, share, type Group, type Tallies } from "./pair";
import {
  ensureMarking,
  KEY,
  SAMPLE,
  useFrames,
  useMarking,
  useSaveMark,
  useSaving,
  type Pair,
  type Review,
  type Verdict,
} from "./useCheck";

const KIND: Readonly<Record<string, Group>> = { there: "gone", here: "added", both: "kept" };

/** Сработка сравнения. Номера сработок у двух прогонов совпадают, поэтому id — свой. */
interface Item {
  group: Group;
  hit: ArchivePassHit;
  /** Номер сработки в каждом прогоне */
  before?: string;
  after?: string;
}
async function readPair({ before, after }: Pair) {
  const [cmp, was, now] = await Promise.all([
    compareArchivePasses(after.id, { with: before.id, limit: 1000 }),
    listArchivePassHits(before.id, { counted: true, limit: 1000 }),
    listArchivePassHits(after.id, { counted: true, limit: 1000 }),
  ]);
  const byId = (list: readonly ArchivePassHit[]) => new Map(list.map((h) => [h.id, h]));
  const [old, fresh] = [byId(was.items), byId(now.items)];
  const all = cmp.items.flatMap((m) => {
    const hit = (m.hitId && fresh.get(m.hitId)) || (m.withHitId && old.get(m.withHitId));
    const group = KIND[m.kind];
    if (!hit || !group) return [];
    const item: Item = {
      group,
      hit: { ...hit, id: `${group}/${hit.id}` },
      ...(m.withHitId && { before: m.withHitId }),
      ...(m.hitId && { after: m.hitId }),
    };
    return [{ item, marked: m.verdict !== undefined || m.withVerdict !== undefined }];
  });
  const found = { gone: cmp.counts.there, added: cmp.counts.here, kept: cmp.counts.both };
  const size = share(found, SAMPLE);
  // Отмеченное остаётся в выборке, недостающее добирает жребий: он от момента, у похожих прогонов выборка похожая
  const items = GROUPS.flatMap((g) => {
    const own = all.filter((x) => x.item.group === g);
    const marked = own.filter((x) => x.marked);
    const rest = own
      .filter((x) => !x.marked)
      .toSorted((a, b) => lot(a.item.hit.at) - lot(b.item.hit.at))
      .slice(0, Math.max(0, size[g] - marked.length));
    return [...marked, ...rest].map((x) => x.item).toSorted((a, b) => (a.hit.at < b.hit.at ? -1 : 1));
  });
  return { found, sec: cmp.commonSec, items };
}

/** Сравнение двух проверок и отметки на нём: их читают и строка под кадром, и сам экран. */
export function usePair(pair: Pair | null, enabled = true) {
  const ready = enabled && pair !== null && [pair.before, pair.after].every((p) => p.state !== "running");
  const was = useMarking(ready ? pair.before : null);
  const now = useMarking(ready ? pair.after : null);
  const data = useQuery({
    queryKey: [
      "passPair",
      pair?.before.id,
      pair?.after.id,
      pair?.before.coveredSec,
      pair?.after.coveredSec,
      // Перенос отметок меняет, что уже отмечено
      was.human?.carryFrom,
      now.human?.carryFrom,
    ],
    enabled: ready && !was.loading && !now.loading,
    // Выборка не меняется, пока человек размечает
    staleTime: Infinity,
    // Перенос дочитал отметки — экран не моргает; у другой пары чужих чисел не показываем
    placeholderData: (old, q) =>
      q?.queryKey[1] === pair?.before.id && q?.queryKey[2] === pair?.after.id ? old : undefined,
    queryFn: () => (pair ? readPair(pair) : null),
  });
  const items = data.data?.items ?? [];
  // Отметка на общей сработке — одна, у какой бы проверки она ни стояла
  const markOf = (x: Item) => (x.before && was.marks.get(x.before)) || (x.after && now.marks.get(x.after)) || undefined;
  const marks = new Map(items.flatMap((x) => (markOf(x) ? [[x.hit.id, markOf(x) as ArchivePassVerdict]] : [])));
  const tallies = Object.fromEntries(
    GROUPS.map((g) => {
      const own = items.filter((x) => x.group === g);
      const n = (v: Verdict) => own.filter((x) => marks.get(x.hit.id)?.verdict === v).length;
      return [g, { found: data.data?.found[g] ?? 0, sample: own.length, yes: n("yes"), no: n("no"), skip: n("skip") }];
    }),
  ) as unknown as Tallies;
  const sec = data.data?.sec ?? 0;
  return {
    items,
    marks,
    tallies,
    sec,
    ...pairOutcome(tallies, sec),
    /** Все сработки в сутки: их видно и без отметок */
    perDay: {
      was: sec ? ((tallies.kept.found + tallies.gone.found) / sec) * 86_400 : 0,
      now: sec ? ((tallies.kept.found + tallies.added.found) / sec) * 86_400 : 0,
    },
    was,
    now,
    // Отметка старше самой проверки — её поставили на прошлой
    carried: items.filter((x) => {
      const own = markOf(x);
      return own !== undefined && pair !== null && Date.parse(own.markedAt) < Date.parse(pair.after.createdAt);
    }).length,
    loading: pair !== null && (!ready || was.loading || now.loading || data.isPending),
    failed: was.failed || now.failed || data.isError,
    retry: () => {
      was.retry();
      now.retry();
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

/** Разметка сравнения: те же кадры и ответы, что у одной проверки, и группа сработки. */
export function usePairReview(pair: Pair) {
  const carried = useCarry(pair);
  const compared = usePair(pair, carried);
  const { items, marks, was, now } = compared;
  const saveMark = useSaveMark();
  const { saving, save } = useSaving();
  const byId = new Map(items.map((x) => [x.hit.id, x]));
  const old = useFrames(
    pair.before.id,
    items.flatMap((x) => (!x.after && x.before ? [x.before] : [])),
  );
  const fresh = useFrames(
    pair.after.id,
    items.flatMap((x) => (x.after ? [x.after] : [])),
  );
  const links = new Map<string, ArchivePassFrameLink>();
  for (const x of items) {
    const link = x.after ? fresh?.get(x.after) : x.before && old?.get(x.before);
    if (link) links.set(x.hit.id, link);
  }
  const sum = (v: Verdict) => GROUPS.reduce((n, g) => n + compared.tallies[g][v], 0);
  const review: Review = {
    hits: items.map((x) => x.hit),
    rejected: [],
    marks,
    counts: { yes: sum("yes"), no: sum("no"), skip: sum("skip") },
    frames: links,
    loading: compared.loading,
    failed: compared.failed,
    retry: compared.retry,
    saving,
    mark: (id, verdict) =>
      save(id, async () => {
        const x = byId.get(id);
        if (!x) return;
        const next = marks.get(id)?.verdict === verdict ? null : verdict;
        const sides = [
          { passId: pair.before.id, hitId: x.before, own: was },
          { passId: pair.after.id, hitId: x.after, own: now },
        ].flatMap(({ hitId, ...s }) => (hitId ? [{ ...s, hitId }] : []));
        // Отметка уже стоит — меняем её там же; новая — у прежней проверки: её увидит и следующее сравнение
        const marked = sides.filter((s) => s.own.marks.has(s.hitId));
        for (const s of marked.length ? marked : sides.slice(0, 1))
          await saveMark(s.passId, s.own.markId, s.hitId, next);
      }),
  };
  return { review, compared, groupOf: (id: string) => byId.get(id)?.group };
}
