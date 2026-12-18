import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { isOf } from "../../../core/kinds/abilities";
import { useCardRequest } from "../../../core/kinds/cardRequest";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { modelOf } from "../../../core/units/modelOf";
import { unitQuery } from "../../../core/units/queries";
import { CopyPlan, type CopyRow } from "./CopyPlan";
import { CopyGroups } from "./CopyGroups";
import { Recipients, useCandidates } from "./Recipients";
import { useFolderNames, useOwners } from "./useOwners";
import { CopyWizard, type CopyAt } from "../../../form/CopyWizard";
import type { Facet, Filter } from "../../../form/Facets";
import { Button } from "../../../ui/Button";
import { asFields } from "../../../form/schema";
import { toast } from "../../../ui/toasts";
import { useChildList } from "../useChildren";
import {
  changeOf,
  getsAny,
  isDenied,
  isForeign,
  isOwnSource,
  missedBy,
  recordGap,
  type Choice,
  type Group,
  type Missed,
} from "./copy";
import { CopyDetectors } from "./CopyDetectors";
import { useCopyGroups } from "./useCopyGroups";
import { useCopySteps } from "./useCopySteps";
import { useDetectorCopy, type DetectorPart } from "./useDetectorCopy";
import { edgeOwners, edgesQuery, useHasEdge } from "../../../form/storage/useHasEdge";
import { useAskedFree, useQueueFree } from "../../../form/useQueueFree";

const NONE: readonly Group[] = [];
/** Кнопка в шапке камеры. groups — что отмечено сразу. */
export function CopyButton({ unit, groups = NONE }: { unit: Unit; groups?: readonly Group[] }) {
  const t = useT();
  const { can } = useSystem();
  const [open, setOpen] = useState(false);
  const { asked: wanted, done } = useCardRequest(unit.uid, "copy");
  // Идёт операция — окно не открывается, как в старой (openCopyDialog)
  const free = useQueueFree();
  const asked = useAskedFree(wanted, done);
  if (!can("createOperation") || !can("listUnits")) return null;
  return (
    <>
      <Button small title={t("copy.hint")} onClick={() => free() && setOpen(true)}>
        {t("copy.open")}…
      </Button>
      {(open || asked) && (
        <CopyDialog
          source={unit}
          first={groups}
          onClose={() => {
            setOpen(false);
            done();
          }}
        />
      )}
    </>
  );
}

interface DialogProps {
  source: Unit;
  first: readonly Group[];
  onClose: () => void;
}
/** «Применить к другим»: настроил одну камеру — повторил на остальных. */
function CopyDialog({ source, first, onClose }: DialogProps) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const folderName = useFolderNames();
  const [groups, setGroups] = useState<ReadonlySet<Group>>(new Set(first));
  const [detectors, setDetectors] = useState<Unit[]>([]);
  const [picked, setPicked] = useState<ReadonlyMap<string, Unit>>(new Map());
  const [chosen, setChosen] = useState<Filter | null>(null);
  const [at, setAt] = useState<CopyAt>("what");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<CopyRow[] | null>(null);
  const children = useChildList(source.uid).filter((c) => isOf(system, c.kind, "vms.detector/1"));
  const own = system.allows("DETECTORS_SETUP") ? children : [];
  const candidates = useCandidates(source, { implements: "vms.camera/1" });
  const owners = useOwners([source, ...candidates.list]);
  const { archiveId } = source.properties;
  const main = typeof archiveId === "string" ? archiveId : "";
  const archive = useQuery({ ...unitQuery(main), enabled: main !== "" }).data;
  // Репликация со встроенного хранилища — только камерам, у которых оно есть. Ещё не прочитали — никого не скрываем:
  // план спросит сервер сам
  const { recordMode, replicaFrom } = source.properties;
  const byEdge = groups.has("record") && recordMode === "replica" && !replicaFrom;
  const client = useQueryClient();
  const hasEdge = useHasEdge(byEdge) ?? (() => true);
  const knows: Choice["knows"] = (u, name) => name in (asFields(system.kinds.get(u.kind)?.schema).properties ?? {});
  const choice: Choice = { source, archive, groups, detectors, hasEdge, knows };
  const missText = (m: Missed, to: Unit, of = choice) => {
    if (m !== "detectors" && isDenied(to, m)) return t(`rights.copy.${m}`);
    if (m === "archive" && !isForeign(of, to) && isOwnSource(of, to)) return t("copy.missed.archive.source");
    const gap = m === "record" ? recordGap(of, to) : undefined;
    return gap === "edge" || gap === "source" ? t(`copy.missed.record.${gap}`) : t(`copy.missed.${m}`);
  };
  const server = (u: Unit) => owners.serverOf(u)?.name ?? t("copy.noServer");
  const what = useCopyGroups(source, archive, server(source));
  const stepsOf = useCopySteps(source);
  const planDetectors = useDetectorCopy(source, owners.serverOf);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const canGet = (u: Unit) => getsAny(choice, u);
  const targets = [...picked.values()].filter(canGet);
  const title = t("copy.title", { name: source.name });
  const facets: Facet[] = [
    { id: "model", label: t("copy.facet.model"), of: modelOf, text: (v) => v },
    { id: "server", label: t("copy.facet.server"), of: server, text: (v) => v },
    { id: "nvr", label: t("copy.facet.nvr"), of: (u) => owners.deviceOf(u)?.name ?? "", text: (v) => v },
    { id: "folder", label: t("copy.facet.folder"), of: (u) => u.folders ?? [], text: (v) => folderName(v) || v },
  ];
  // Сначала — камеры той же модели, если они есть и есть другие
  const model = modelOf(source);
  const able = candidates.known.filter(canGet);
  const alike = model !== "" && [true, false].every((same) => able.some((u) => (modelOf(u) === model) === same));
  const filter = chosen ?? (alike ? { model } : {});
  const toWhom = () => {
    setPlan(null);
    setAt("whom");
  };

  const prepare = async () => {
    setBusy(true);
    try {
      const sure = byEdge ? { ...choice, hasEdge: edgeOwners(await client.query(edgesQuery)) } : choice;
      // Настройки детекторов, камеры и серверы получателей — с сервера. Окно закрыли — плана нет
      const parts = detectors.length
        ? await planDetectors(detectors, targets, () => open.current)
        : new Map<string, DetectorPart>();
      if (!open.current) return;
      const rows = targets.map((to): CopyRow => {
        const { items, missed } = changeOf(sure, to);
        const part = parts.get(to.uid);
        return {
          to,
          items: [...items, ...(part?.items ?? [])],
          gets: [...stepsOf(items, to.folders ?? []), ...(part?.steps ?? [])],
          // Встроенные детекторы называют шаги детекторов
          misses: missed
            .filter((m) => m !== "detectors" || !part)
            .map((m) => ({
              step: m === "detectors" ? t("copy.detectors") : (what.find((g) => g.id === m)?.label ?? m),
              why: missText(m, to, sure),
            })),
        };
      });
      // Шаг с пропуском — тоже план: он называет причину, применять может быть нечего (как в старой)
      if (rows.some((r) => r.gets.length)) setPlan(rows);
      else toast(t(rows.some((r) => r.misses.length) ? "copy.unfit" : "copy.same"));
    } catch (e) {
      if (open.current) toast(problemText(e));
    } finally {
      if (open.current) setBusy(false);
    }
  };
  return (
    <CopyWizard
      title={title}
      at={at}
      onAt={setAt}
      chosen={[
        ...what.filter((g) => groups.has(g.id)).map((g) => g.label),
        ...(detectors.length ? [t("det.act.count", { n: detectors.length })] : []),
      ]}
      count={targets.length}
      wide={own.length > 0}
      busy={busy}
      status={detectors.length ? t("copy.det.reading") : undefined}
      warn={warning(choice, targets, t)}
      onPlan={() => void prepare()}
      onUnplan={() => setPlan(null)}
      onClose={onClose}
      what={
        <>
          <CopyGroups
            title={own.length ? t("det.act.settings") : undefined}
            groups={what}
            note={`${t("copy.source", { source: `${model || "—"}, ${server(source)}` })} ${what.some((g) => g.id === "archive") ? t("copy.archiveNote") : ""}`}
            value={groups}
            onChange={setGroups}
          />
          {own.length > 0 && <CopyDetectors camera={source} all={own} value={detectors} onChange={setDetectors} />}
        </>
      }
      whom={
        <Recipients
          candidates={candidates}
          owners={owners}
          canGet={canGet}
          facets={facets}
          filter={filter}
          onFilter={setChosen}
          why={chosen ? undefined : "copy.wz.alike"}
          placeholder={t("copy.search")}
          meta={(u) => [server(u), modelOf(u) || "—", typeof u.properties["ip"] === "string" ? u.properties["ip"] : ""]}
          note={(u) => {
            const missed = missedBy(choice, u);
            return missed.length ? t("copy.missed", { list: missed.map((m) => missText(m, u)).join(", ") }) : "";
          }}
          value={picked}
          onChange={setPicked}
        />
      }
      plan={plan && <CopyPlan title={title} rows={plan} server={server} onBack={toWhom} onClose={onClose} />}
    />
  );
}

/** Чего не получат отмеченные камеры. */
function warning(choice: Choice, targets: readonly Unit[], t: ReturnType<typeof useT>): string {
  // Нехватку прав называет строка камеры
  const missed = targets.map((u) => missedBy(choice, u).filter((m) => m === "detectors" || !isDenied(u, m)));
  const other = missed.filter((m) => m.includes("video") || m.includes("detectors")).length;
  const far = targets.filter((u, i) => missed[i]?.includes("archive") && isForeign(choice, u)).length;
  const builtin = choice.detectors.filter((d) => d.properties["builtin"] === true).length;
  const lost = [
    choice.groups.has("video") && t("copy.missed.video"),
    builtin > 0 && t("copy.warnBuiltin", { n: builtin }),
  ];
  const [a = "", b] = lost.filter((x) => x !== false);
  return [
    other > 0 && t("copy.warnModel", { n: other, what: b ? t("copy.and", { a, b }) : a }),
    far > 0 && t("copy.warnArchive", { n: far }),
  ]
    .filter(Boolean)
    .join("; ");
}
