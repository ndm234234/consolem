import type { PlanLine, ProfileCard } from "../../core/kinds/card";
import { planLines } from "./planLines";
import { planWords } from "./planWords";
import { PlanNote } from "./PlanNote";
import { lazyPart } from "../../ui/lazyPart";
import { PlanCountries, PlanProcessor, PlanScan } from "./kinds/PlanValues";
import type { MessageKey } from "../../core/i18n/languages";

// Как в старой (DFX_L): строки плана о полях внутри свойств вида — «Живость лица: алгоритм»
const NESTED: Readonly<Record<string, MessageKey>> = {
  "liveness.algorithm": "det.plan.f.liveness.algorithm",
  "liveness.threshold": "det.plan.f.liveness.threshold",
  "faceAttributes.ageGender": "det.plan.f.faceAttributes.ageGender",
  "faceAttributes.algorithm": "det.plan.f.faceAttributes.algorithm",
  "repeatFilter.enabled": "det.plan.f.repeatFilter.enabled",
  "repeatFilter.similarity": "det.plan.f.repeatFilter.similarity",
  "repeatFilter.periodSec": "det.plan.f.repeatFilter.periodSec",
  "scanWindow.width": "det.plan.f.scanWindow.width",
  "scanWindow.height": "det.plan.f.scanWindow.height",
  "scanWindow.stepWidth": "det.plan.f.scanWindow.stepWidth",
  "scanWindow.stepHeight": "det.plan.f.scanWindow.stepHeight",
  "neuralNet.standard": "det.plan.f.neuralNet.standard",
  "neuralNet.file": "det.plan.f.neuralNet.file",
  "neuralNet.processor": "det.plan.processor",
  "neuralFilter.enabled": "det.neuralFilter",
  "neuralFilter.file": "det.nn.filterFile",
  "neuralFilter.processor": "det.plan.f.neuralFilter.processor",
};
const VALUES: Readonly<Record<string, Readonly<Record<string, MessageKey>>>> = {
  "liveness.algorithm": {
    none: "det.k.none",
    photo1: "det.k.liveness.photo1",
    photo2: "det.k.liveness.photo2",
    photo3: "det.k.liveness.photo3",
    complex: "det.k.liveness.complex",
  },
  "faceAttributes.algorithm": { none: "det.k.none", fast: "det.k.attr.fast", accurate: "det.k.attr.accurate" },
};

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
    countries: "det.plan.f.countries",
    scanWindow: "det.plan.f.scanWindow",
    processor: "det.plan.f.processor",
  },
  planValues: { countries: PlanCountries, scanWindow: PlanScan, processor: PlanProcessor },
  planDropped: "det.dropped",
  // Как в старой: «Было» у свойства, которого нет, — значение по описанию профиля
  planAbsent: { recordMask: true, recordTracks: true, showMask: true, showTracks: false, showTrackLifespan: false },
  planWords,
  planLines,
  planFoot: "det.plan.foot",
  PlanNote,
  planText: ([, name, field], _, t) => {
    const at = `${String(name)}.${String(field)}`;
    const key = NESTED[at];
    if (!key) return {};
    const words = VALUES[at];
    if (!words) return { label: { text: t(key) } };
    return {
      label: { text: t(key) },
      values: Object.fromEntries(Object.entries(words).map(([v, k]) => [v, { text: t(k) }])),
    };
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
