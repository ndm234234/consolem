import type { PlanLine, ProfileCard } from "../../core/kinds/card";
import { planLines } from "./planLines";
import { planWords } from "./planWords";
import { PlanNote } from "./PlanNote";
import { lazyPart } from "../../ui/lazyPart";

const tabs: ProfileCard["tabs"] = () => [{ id: "gen", label: "card.main" }];

export const detectorCard: ProfileCard = {
  for: "vms.detector/1",
  tabs,
  planOnOff: true,
  // Как в старой: названия строк плана — без группы, свои у условий срабатывания
  planGroups: false,
  planNames: {
    detectorKind: "det.type",
    showTrackLifespan: "det.arc.lifespanLabel",
    minDurationSec: "det.plan.minDuration",
    confidence: "det.confidence",
    crowdMin: "det.crowdMin",
    crowdHoldSec: "det.plan.crowdHold",
    stillSec: "det.plan.still",
  },
  planDropped: "det.dropped",
  // Как в старой: «Было» у свойства, которого нет, — значение по описанию профиля
  planAbsent: { recordMask: true, recordTracks: true, showMask: true, showTracks: false, showTrackLifespan: false },
  planWords,
  planLines,
  planFoot: "det.plan.foot",
  PlanNote,
  planText: ([, name, field], _, t) => {
    if (name !== "neuralFilter" && name !== "neuralNet") return {};
    if (field === "processor") return { label: { text: t("det.plan.processor") } };
    if (name === "neuralNet") return {};
    if (field === "enabled") return { label: { text: t("det.neuralFilter") } };
    return field === "file" ? { label: { text: t("det.nn.filterFile") } } : {};
  },
  Card: lazyPart(async () => (await import("./DetectorCard")).DetectorCard),
  AllCard: lazyPart(async () => (await import("./DetectorAll")).DetectorAllCard),
};

type Lines = NonNullable<ProfileCard["planLines"]>;

/** Как в старой: правки поддетектора — одной строкой «Поддетектор «имя»»: вкл/выкл или «другие настройки». */
const subdetectorLines: Lines = (unit, rows, t) => {
  const [first] = rows;
  if (!first) return new Map();
  const named = rows.find((r) => r.path[0] === "name")?.to;
  const on = rows.find((r) => r.path[0] === "properties" && r.path[1] === "enabled");
  const line = {
    label: t("det.sub.plan", { name: typeof named === "string" ? named : unit.name }),
    from: t(unit.properties["enabled"] === false ? "plan.off" : "plan.on"),
    to: on ? t(on.to === false ? "plan.off" : "plan.on") : t("det.sub.planOther"),
    whole: true as const,
  };
  const lines = new Map<string, PlanLine[]>(rows.map((r) => [r.path[1] ?? "", []]));
  return lines.set(first.path[1] ?? "", [line]);
};

/** Поддетектор открывает окно своего детектора. */
export const subdetectorCard: ProfileCard = {
  for: "vms.subdetector/1",
  tabs,
  planLines: subdetectorLines,
  planDropped: "det.dropped",
  Card: lazyPart(async () => (await import("./DetectorCard")).SubdetectorCard),
};
