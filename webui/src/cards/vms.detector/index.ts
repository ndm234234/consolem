import type { PlanLine, ProfileCard } from "../../core/kinds/card";
import { pointerPath } from "../../core/draft/draft";
import { fieldOf, refusalOf } from "../../form/detectors/pipeline/pipeline";
import { actionItems } from "./actions/request";
import { planLines } from "./planLines";
import { planWords } from "./planWords";
import { ABSENT, NAMES, NESTED, VALUES } from "./planNames";
import { PlanNote } from "./PlanNote";
import { lazyPart } from "../../ui/lazyPart";
import { AlarmKindsValue } from "../../form/AlarmKindsValue";
import { PlanCountries, PlanProcessor, PlanScan, PlanStream } from "./kinds/PlanValues";

const tabs: ProfileCard["tabs"] = () => [{ id: "gen", label: "card.main" }];

export const detectorCard: ProfileCard = {
  for: "vms.detector/1",
  tabs,
  menu: actionItems,
  planOnOff: true,
  // Как в старой: названия строк плана — без группы, свои у условий срабатывания
  planGroups: false,
  planNames: NAMES,
  planValues: {
    alarmKinds: AlarmKindsValue,
    countries: PlanCountries,
    processor: PlanProcessor,
    scanWindow: PlanScan,
    stream: PlanStream,
  },
  planDropped: "det.dropped",
  planAbsent: ABSENT,
  planWords,
  planLines,
  planError: (_, error, { t }) => {
    const at = pointerPath(error.field ?? "");
    const why = at[1] === "pipeline" ? refusalOf(error, t) : null;
    return why === null ? null : { field: t(`pipe.f.${fieldOf(at)}`), why };
  },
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
