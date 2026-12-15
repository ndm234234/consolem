import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  continueArchiveScan,
  createArchivePass,
  createArchivePassFrameLinks,
  createArchiveScan,
  deleteArchivePassVerdict,
  deleteArchiveScan,
  listArchivePasses,
  listArchivePassHits,
  listArchivePassVerdicts,
  putArchivePassVerdict,
} from "../../../core/api/gen/contract";
import type { ArchivePass, ArchivePassVerdictPut, Unit } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { isRecord, same, withValue } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useStreamMessages } from "../../../core/units/Live";
import type { Settings } from "../../../form/detectors/family";
import { asFields } from "../../../form/schema";
import { toast } from "../../../ui/toasts";

/** Сколько сработок размечают и на какой прогон останавливается (решение владельца 2026-12-15) */
export const SAMPLE = 50;
export const LIMIT = 500;
const KEY = "archivePasses";
export type Verdict = ArchivePassVerdictPut["verdict"];
type Values = Record<string, unknown>;

/** Без снятых полей: в черновике они null, а в полном снимке их просто нет. */
function bare(v: unknown): unknown {
  if (!isRecord(v)) return v;
  return Object.fromEntries(
    Object.entries(v).flatMap(([k, x]) => (x === undefined || x === null ? [] : [[k, bare(x)]])),
  );
}
/** Снимок настроек для прогона: объект со всеми правками черновика, в том числе вложенными (neuralNet.standard).
 * Только свойства вида: чужое — 422. */
function useSnapshot(unit: Unit): Values {
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const full = (draft?.edits ?? []).reduce((u, e) => withValue(u, e.path, e.value), unit);
  const own = asFields(system.kinds.get(unit.kind)?.schema).properties ?? {};
  return Object.fromEntries(Object.entries(bare(full.properties) as Values).filter(([name]) => name in own));
}

/** Хранилища с записью камеры: основное первым. */
function archivesOf(camera: Unit | null): string[] {
  const { archiveId, extraArchives } = camera?.properties ?? {};
  const extra = Array.isArray(extraArchives)
    ? (extraArchives as { archiveId?: unknown }[]).map((a) => a.archiveId)
    : [];
  return [...new Set([archiveId, ...extra])].filter((id): id is string => typeof id === "string");
}

export type Refusal = "builtin" | "noArchive" | "otherCluster" | null;

/** Проверка детектора на архиве: прогоны этого детектора и запуск нового. */
export function useCheck(unit: Unit, camera: Unit | null, settings: Settings) {
  const { can } = useSystem();
  const client = useQueryClient();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const offered = can("createArchiveScan") && can("listArchivePasses") && can("listArchivePassHits");
  const snapshot = useSnapshot(unit);
  const list = useQuery({
    queryKey: [KEY, "of", unit.uid],
    enabled: offered,
    queryFn: async () => (await listArchivePasses({ detectorUid: unit.uid, source: "scan", limit: 20 })).items,
    // Ход прогона растёт на сервере: события потока о нём не обещаны
    refetchInterval: (q) => (q.state.data?.some((p) => p.state === "running") ? 1000 : false),
  });
  const refresh = () => client.invalidateQueries({ queryKey: [KEY] });
  useStreamMessages((m) => {
    if (m.kind?.startsWith("archivePass") || m.type === "stream.reset") void refresh();
  });
  const passes = list.data ?? [];
  const pass = passes.find((p) => p.id === chosen) ?? passes[0] ?? null;
  const act = async <T>(work: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    try {
      const done = await work();
      await refresh();
      return done;
    } catch (e) {
      toast(problemText(e));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const archives = archivesOf(camera);
  const refusal: Refusal = settings.builtin
    ? "builtin"
    : camera?.status?.observed?.["archiveJobs"] === false
      ? "otherCluster"
      : archives.length
        ? null
        : "noArchive";
  const before = pass?.detector?.settings;
  return {
    offered,
    refusal,
    archives,
    busy,
    loading: list.isPending,
    failed: list.isError,
    retry: () => void list.refetch(),
    passes,
    pass,
    choose: setChosen,
    /** Настройки в окне уже не те, с которыми шёл прогон */
    outdated: before !== undefined && !sameSettings(before as Values, snapshot),
    start: async (archiveId: string, from: number, to: number) => {
      if (!camera) return false;
      const scan = await act(() =>
        createArchiveScan({
          deviceId: camera.uid,
          archiveId,
          detectorKind: String(snapshot["detectorKind"]),
          from: iso(from),
          to: iso(to),
          alarms: [],
          localOnly: true,
          maxEvents: LIMIT,
          recordRejected: true,
          settings: snapshot,
          detectorUid: unit.uid,
        }),
      );
      if (scan?.passId) setChosen(scan.passId);
      return scan !== null;
    },
    stop: (p: ArchivePass) => void act(() => deleteArchiveScan(p.scanId ?? "")),
    goOn: (p: ArchivePass) => void act(() => continueArchiveScan(p.scanId ?? "")),
  };
}
export type Check = ReturnType<typeof useCheck>;

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
// Показ и имя на сработки не влияют: их правка прогон не старит (список — settings в контракте)
export const LOOKS: ReadonlySet<string> = new Set([
  "enabled",
  "showMask",
  "showTracks",
  "showTrackLifespan",
  "recordMask",
  "recordTracks",
]);
export function sameSettings(a: Values, b: Values): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (k) => LOOKS.has(k) || same(bare(a[k]), bare(b[k])),
  );
}

/** Разметка прогона, которую сделали люди: одна на прогон. */
export const useHuman = (passId: string | undefined) =>
  useQuery({
    queryKey: [KEY, "human", passId],
    enabled: passId !== undefined,
    queryFn: async () => (await listArchivePasses({ basedOn: passId ?? "", source: "human" })).items[0] ?? null,
  });

/** Выборка прогона и отметки людей: одна разметка на прогон, общая. */
export function useReview(pass: ArchivePass) {
  const client = useQueryClient();
  const problemText = useProblemText();
  const { can } = useSystem();
  const [saving, setSaving] = useState<string | null>(null);
  const ready = pass.state !== "running";
  const hits = useQuery({
    queryKey: ["passHits", pass.id, pass.coveredSec],
    enabled: ready,
    queryFn: async () => (await listArchivePassHits(pass.id, { sample: SAMPLE })).items,
  });
  const rejected = useQuery({
    queryKey: ["passRejected", pass.id, pass.coveredSec],
    enabled: ready && (pass.counts.rejected ?? 0) > 0,
    queryFn: async () => (await listArchivePassHits(pass.id, { counted: false, limit: SAMPLE })).items,
  });
  const human = useHuman(pass.id);
  const markId = human.data?.id;
  const verdictsOf = (id: string) => ({
    queryKey: [KEY, "verdicts", id],
    queryFn: async () => (await listArchivePassVerdicts(id, { limit: 1000 })).items,
  });
  const verdicts = useQuery({ ...verdictsOf(markId ?? ""), enabled: markId !== undefined });
  const all = [...(hits.data ?? []), ...(rejected.data ?? [])];
  const frames = useQuery({
    queryKey: ["passFrames", pass.id, all.map((h) => h.id).join()],
    enabled: all.length > 0 && can("createArchivePassFrameLinks"),
    // Ссылка живёт limits.linkTtlSec: берём заново раньше срока
    refetchInterval: 240_000,
    queryFn: async () => {
      const ids = all.map((h) => h.id);
      const pages = [ids.slice(0, 100), ids.slice(100)].filter((p) => p.length);
      const read = await Promise.all(pages.map((hitIds) => createArchivePassFrameLinks(pass.id, { hitIds })));
      return new Map(read.flatMap((r) => r.items).map((f) => [f.hitId, f]));
    },
  });
  /** Разметка прогона: первая отметка её создаёт; создал другой инженер — берём его */
  const ensure = async (): Promise<string> => {
    if (markId) return markId;
    try {
      return (await createArchivePass({ basedOn: pass.id })).id;
    } catch (e) {
      const id = e instanceof ApiError && e.problem?.field === "basedOn" ? e.problem.params?.["id"] : null;
      if (typeof id === "string") return id;
      throw e;
    }
  };
  const marks = new Map((verdicts.data ?? []).map((v) => [v.hitId, v]));
  return {
    hits: hits.data ?? [],
    rejected: rejected.data ?? [],
    frames: frames.data,
    loading: ready && (hits.isPending || human.isPending || (markId !== undefined && verdicts.isPending)),
    failed: hits.isError || human.isError || verdicts.isError,
    retry: () => {
      for (const q of [hits, human, verdicts]) if (q.isError) void q.refetch();
    },
    counts: { yes: human.data?.counts.yes ?? 0, no: human.data?.counts.no ?? 0, skip: human.data?.counts.skip ?? 0 },
    marks,
    saving,
    /** Та же отметка второй раз — снять. true — сервер принял */
    mark: async (hitId: string, verdict: Verdict): Promise<boolean> => {
      setSaving(hitId);
      try {
        const id = await ensure();
        if (marks.get(hitId)?.verdict === verdict) await deleteArchivePassVerdict(id, hitId);
        else await putArchivePassVerdict(id, hitId, { verdict });
        // Первая отметка создаёт разметку: её список читаем до показа, иначе блок моргнёт и потеряет фокус
        await client.fetchQuery(verdictsOf(id));
        await client.invalidateQueries({ queryKey: [KEY] });
        return true;
      } catch (e) {
        toast(problemText(e));
        return false;
      } finally {
        setSaving(null);
      }
    },
  };
}
export type Review = ReturnType<typeof useReview>;
