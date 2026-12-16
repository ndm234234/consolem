import type {
  Rule,
  RuleAction,
  RuleCondition,
  RuleCreate,
  RuleStep,
  RuleTarget,
  RuleTrigger,
  RuleWrite,
  UnitKind,
} from "../../core/api/gen/contract.schemas";
import { deleteObjects, getRule } from "../../core/api/gen/contract";
import { ApiError } from "../../core/api/problem";
import { usesOf } from "../rules/uses";
import { reaches, type Places } from "../storage/rules";
import type { DetectorEvent } from "./events";
import { writeOf } from "./wizard/rules";
import { uuid } from "../../core/uuid";

// ── Правило детектора (прототип 153, пункт D9) ──
// Правило детектора — обычное правило по событию: событие одно, в нём match.detector — этот детектор.
// Признак выводит консоль, сервер его не хранит. Первое такое правило по order — правило блока карточки детектора.

const detectorOf = (x: RuleTrigger): unknown => (x.match as Record<string, unknown>)["detector"];

export const isDetRule = (r: Rule) =>
  r.start === "event" && r.triggers.length === 1 && !!r.triggers[0]?.match["detector"];

/** Правила детектора по порядку. */
export const detRulesOf = (rules: readonly Rule[], uid: string) =>
  rules.filter((r) => isDetRule(r) && r.triggers[0]?.match["detector"] === uid).toSorted((a, b) => a.order - b.order);

/** Своё правило детектора: первое по порядку. */
export const ownRuleOf = (rules: readonly Rule[], uid: string): Rule | null => detRulesOf(rules, uid)[0] ?? null;

/** Событие правила — то же, что поднимает детектор: вид и уточнение без match.detector. */
const sameKind = (e: DetectorEvent, x: RuleTrigger) => {
  const rest = Object.entries(x.match).filter(([k]) => k !== "detector");
  return e.event === x.event && rest.length === Object.keys(e.match).length && rest.every(([k, v]) => e.match[k] === v);
};

export interface DetPlace {
  uid: string;
  kind: UnitKind | undefined;
  places: Places;
}
export interface DetRuleLists {
  own: Rule | null;
  /** Другие правила с детектором: прямо (det) или его видом на этой камере (kind) */
  det: { rule: Rule; tag: "det" | "kind" }[];
  /** Остальные правила камеры */
  cam: Rule[];
}
/** Правила вкладки «Автоматизация» детектора: своё, правила с ним и по его виду, правила камеры. */
export function detRuleLists(
  rules: readonly Rule[],
  det: DetPlace,
  cam: DetPlace | null,
  events: readonly DetectorEvent[],
): DetRuleLists {
  const own = ownRuleOf(rules, det.uid);
  const mine = (x: RuleTrigger) => {
    const d = detectorOf(x);
    if (d) return d === det.uid;
    return cam !== null && events.some((e) => sameKind(e, x)) && reaches(x.target, cam.uid, cam.places);
  };
  // Шаг по камере, папке или серверу — правило камеры, хотя команда («Выключить») есть и у детектора: детектор называют сам
  const places: Places = cam ? new Set([det.uid]) : det.places;
  const withDet = rules.filter(
    (r) => r.triggers.some(mine) || (det.kind !== undefined && usesOf(r, det.kind, det.uid, places).length > 0),
  );
  // Правило ловит событие любого детектора этого вида: его удаление детектора не изменит
  const kindOnly = (r: Rule) =>
    !r.triggers.some((x) => detectorOf(x) === det.uid) &&
    r.triggers.some((x) => !detectorOf(x) && events.some((e) => e.event === x.event));
  const seen = new Set(withDet.map((r) => r.id));
  const others = withDet.filter((r) => r !== own);
  return {
    own,
    // Порядок меток: этот детектор, вид
    det: [
      ...others.filter((r) => !kindOnly(r)).map((rule) => ({ rule, tag: "det" as const })),
      ...others.filter(kindOnly).map((rule) => ({ rule, tag: "kind" as const })),
    ],
    cam:
      cam?.kind === undefined
        ? []
        : rules.filter((r) => !seen.has(r.id) && usesOf(r, cam.kind as UnitKind, cam.uid, cam.places).length > 0),
  };
}

// ── Блок «Правило детектора»: модель ──
export interface DetRuleModel {
  rec: boolean;
  /** Минуты записи числом или event — пока идёт событие */
  len: string;
  archive: string;
  alarm: boolean;
  schedule: string;
  armed: boolean;
  on: boolean;
}
type UnitStep = Extract<RuleAction, { type: "unitAction" }>;
const isUnitStep = (s: RuleStep): s is UnitStep => "type" in s && s.type === "unitAction";
const onCam = (target: RuleTarget | null | undefined, cam: string) =>
  !!target && (target.fromEvent || target.include.some((i) => i.uid === cam && i.area === undefined));

/** Части правила, которые правит блок; -1 — нет. Запись «до события» блок не правит: её правят в «Автоматизации». */
export function partsOf(rule: Rule | null, cam: string) {
  if (!rule) return { rec: -1, alarm: -1, time: -1, armed: -1 };
  const own = (s: RuleStep, action: string) => isUnitStep(s) && s.action === action && onCam(s.target, cam);
  return {
    rec: rule.steps.findIndex(
      (s) => own(s, "record") && [undefined, "min", "event"].includes((s as UnitStep).params["duration"] as string),
    ),
    alarm: rule.steps.findIndex((s) => own(s, "alarm")),
    time: rule.conditions.findIndex((c) => c.kind === "time"),
    armed: rule.conditions.findIndex(
      (c) => c.kind === "armed" && c.value !== false && c.target?.include.some((i) => i.uid === cam) === true,
    ),
  };
}

export const MINUTES = [5, 10, 30, 60];
/** Минуты в списке: обычные и те, что уже стоят. */
export const minutesOf = (len: string) =>
  [...new Set([...MINUTES, ...(len === "event" ? [] : [Number(len)])])].sort((a, b) => a - b);

/** Модель блока по правилу сервера. evOk — запись «пока идёт событие» возможна. */
export function savedModel(rule: Rule | null, cam: string, evOk: boolean): DetRuleModel {
  const p = partsOf(rule, cam);
  const rec = rule && p.rec >= 0 ? (rule.steps[p.rec] as UnitStep) : null;
  const params = rec?.params ?? {};
  const time = rule && p.time >= 0 ? rule.conditions[p.time] : undefined;
  return {
    rec: !!rec,
    len: rec
      ? params["duration"] === "event"
        ? "event"
        : String((params["minutes"] as number | undefined) ?? MINUTES[0])
      : evOk
        ? "event"
        : "10",
    archive: typeof params["archive"] === "string" ? params["archive"] : "",
    alarm: p.alarm >= 0,
    schedule: time?.scheduleId ?? "",
    armed: p.armed >= 0,
    on: rule ? rule.enabled : true,
  };
}
/** Сравнение без полей, которых блок не показывает: длины и архива без записи. */
export const modelKey = (m: DetRuleModel) =>
  JSON.stringify([m.rec, m.rec ? m.len : "", m.rec ? m.archive : "", m.alarm, m.schedule, m.armed, m.on]);

/** Правило станет без действий: сняли запись и тревогу, других шагов нет. */
export function isEmptied(rule: Rule, cam: string, m: DetRuleModel) {
  const p = partsOf(rule, cam);
  return !m.rec && !m.alarm && rule.steps.every((_, i) => i === p.rec || i === p.alarm);
}

const at = (uid: string): RuleTarget => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
const fromEvent: RuleTarget = { include: [], exclude: [], gone: [], fromEvent: true };

export interface NewDetRule {
  name: string;
  owner: string;
  detector: string;
  camera: string;
  cameraKind: string;
  event: DetectorEvent;
  /** У команды record есть поле duration */
  withDuration: boolean;
}
/** Правило после «Применить»: правило сервера (или новое) с частями блока. Остальное — как было. */
export function nextRule(base: Rule | null, m: DetRuleModel, made: NewDetRule): RuleWrite | RuleCreate {
  const p = partsOf(base, made.camera);
  const rule: RuleWrite | RuleCreate = base
    ? writeOf(base)
    : {
        name: made.name,
        owner: made.owner,
        enabled: true,
        logOnly: false,
        logOnlySince: null,
        start: "event",
        runMode: "always",
        operatorMenu: false,
        ratePerMinute: 6,
        windowSec: 0,
        runAt: null,
        repeat: "skip",
        triggers: [
          {
            source: "unit",
            kinds: [made.cameraKind],
            event: made.event.event,
            target: at(made.camera),
            match: { ...made.event.match, detector: made.detector },
          },
        ],
        conditions: [],
        steps: [],
        purpose: "",
        serverId: null,
        runAsRoleId: null,
        allowChain: true,
      };
  const was = base?.steps ?? [];
  let rec: UnitStep | null = null;
  if (m.rec) {
    const old = p.rec >= 0 ? (was[p.rec] as UnitStep) : null;
    const params: Record<string, unknown> = { ...old?.params };
    if (m.len === "event") {
      params["duration"] = "event";
      params["afterSec"] ??= 0;
      delete params["minutes"];
    } else {
      params["minutes"] = Number(m.len);
      delete params["afterSec"];
      if (made.withDuration) params["duration"] = "min";
      else delete params["duration"];
    }
    if (m.archive) params["archive"] = m.archive;
    else delete params["archive"];
    rec = { ...(old ?? { type: "unitAction", action: "record", target: fromEvent }), params };
  }
  const alarm: UnitStep | null = m.alarm
    ? p.alarm >= 0
      ? (was[p.alarm] as UnitStep)
      : { type: "unitAction", action: "alarm", target: fromEvent, params: { priority: "normal", text: "" } }
    : null;
  // Новая запись — первым шагом, новая тревога — сразу за записью
  const steps: RuleStep[] = was.flatMap((s, i) =>
    i === p.rec ? (rec ? [rec] : []) : i === p.alarm ? (alarm ? [alarm] : []) : [s],
  );
  if (rec && p.rec < 0) steps.unshift(rec);
  if (alarm && p.alarm < 0) steps.splice(rec ? steps.indexOf(rec) + 1 : 0, 0, alarm);
  const conditions: RuleCondition[] = (base?.conditions ?? []).flatMap((c, i) =>
    i === p.armed ? (m.armed ? [c] : []) : i === p.time ? (m.schedule ? [{ ...c, scheduleId: m.schedule }] : []) : [c],
  );
  if (m.schedule && p.time < 0) conditions.push({ kind: "time", scheduleId: m.schedule });
  if (m.armed && p.armed < 0) conditions.push({ kind: "armed", target: at(made.camera), value: true });
  return { ...rule, steps, conditions, enabled: m.on };
}

/** Что поменял блок: для строки плана «Изменить правило «…»: запись, охрана». */
export function changedParts(s: DetRuleModel, x: DetRuleModel) {
  return {
    record: s.rec !== x.rec || (x.rec && (s.len !== x.len || s.archive !== x.archive)),
    alarm: s.alarm !== x.alarm,
    schedule: s.schedule !== x.schedule,
    armed: s.armed !== x.armed,
    state: s.on !== x.on,
  };
}

// ── Правило детектора: запросы ──
/** Удалить правило: у /rules/{ruleId} нет DELETE, как и в старой — POST /objects/delete. */
export async function dropRule(id: string, version: string) {
  const res = await deleteObjects({ idempotencyKey: uuid(), items: [{ id, version }] });
  const [failed] = res.failed;
  if (failed) throw new ApiError(409, { code: failed.code, message: "" });
}
/** Детектор удалён: сервер убрал match.detector из его правила, правило осталось без своего события. Консоль удаляет
 * правило следом; версия правила уже новая, поэтому сначала GET. Ответ — сколько правил удалено. */
export async function dropGoneRules(ids: readonly string[]): Promise<number> {
  let n = 0;
  for (const id of ids) {
    try {
      const now = await getRule(id);
      await dropRule(id, now.version);
      n++;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) n++;
      else throw e;
    }
  }
  return n;
}
