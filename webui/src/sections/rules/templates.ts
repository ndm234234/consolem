import type { NewStart } from "../../core/nav/rulesPage";
import { useMemo } from "react";
import type { Reference, RuleContent, RuleStep, RuleTrigger, UnitKind } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useQuery } from "@tanstack/react-query";
import { referenceQuery } from "../../core/kinds/queries";
import { actionOptions, eventOf, eventOptions, kindsWith, newTrigger, recordWhile } from "./catalog";
import { paramsFit } from "../../form/rules/fit";
import { FROM_EVENT, NO_TARGET, allSteps, isControl, isUnitStep, type UnitStep } from "./model";
import { stepEvents } from "./waits";
import { useLists } from "./queries";

const IDS = [
  "mrec",
  "door",
  "night",
  "line",
  "plate",
  "face",
  "aclose",
  "aconf",
  "ptzml",
  "schrec",
  "lost",
  "off",
  "tamp",
  "vol",
  "volal",
  "srv",
  "rgap",
  "revt",
  "norec",
  "rsch",
  "test",
  "gate",
  "rheld",
  "rarch",
] as const;
type Id = (typeof IDS)[number];
const GROUPS: Record<Group, readonly Id[]> = {
  guard: ["mrec", "door", "night", "line", "plate", "face", "aclose", "aconf", "ptzml", "schrec"],
  state: ["lost", "off", "tamp", "vol", "volal", "srv"],
  replica: ["rgap", "revt"],
  copies: ["rheld", "rarch"],
};
type Group = "guard" | "state" | "replica" | "copies";
const groupOf = (id: Id): Group | null =>
  (["guard", "state", "replica", "copies"] as const).find((g) => GROUPS[g].includes(id)) ?? null;

export interface Template {
  id: Id;
  group: Group | null;
  name: string;
  sub: string;
  start: NewStart;
  content: Partial<RuleContent>;
}
type Mail = "aconf" | "ptzml" | "off" | "tamp" | "vol" | "srv" | "norec";
const DAILY = [1, 2, 3, 4, 5, 6, 7];

type Make = (tools: {
  on: (event: string, match?: Record<string, unknown>) => RuleTrigger;
  mail: (key: Mail, shot?: boolean) => RuleStep;
  night: RuleContent["conditions"];
  /** Запись пока идёт событие и afterSec после — или на минуты, если система записи «по событию» не объявила */
  rec: (afterSec: number) => Record<string, unknown>;
}) => Partial<RuleContent>;
const act = (action: string, params: Record<string, unknown> = {}, fromEvent = false): UnitStep => ({
  type: "unitAction",
  action,
  target: fromEvent ? FROM_EVENT : null,
  params,
});
const pulse = (pulseMs: number) => act("output", { state: true, pulseMs });

// Устройства пустые: их выбирают в карточке, где видно, что подходит
const MAKE: Record<Id, Make> = {
  mrec: ({ on, rec }) => ({ triggers: [on("motion")], steps: [act("record", rec(10), true)] }),
  door: ({ on, night }) => ({
    triggers: [on("io.input", { value: "active" })],
    conditions: night,
    steps: [pulse(5000)],
  }),
  night: ({ on, night }) => ({
    triggers: [on("motion")],
    conditions: night,
    steps: [act("record", { duration: "min", minutes: 10 }, true), pulse(1000)],
  }),
  line: ({ on }) => ({
    triggers: [on("linecross")],
    steps: [act("alarm", { priority: "high" }, true), act("wall", {}, true)],
  }),
  plate: ({ on }) => ({ triggers: [on("plate.list", { presence: "yes" })], steps: [pulse(3000)] }),
  face: ({ on }) => ({
    triggers: [on("face.list", { presence: "yes" })],
    steps: [act("alarm", { priority: "high" }, true)],
  }),
  aclose: ({ on }) => ({ triggers: [on("alarm.closed")], steps: [act("preset", {}, true)] }),
  aconf: ({ on, mail }) => ({ triggers: [on("alarm.confirmed")], steps: [mail("aconf", true)] }),
  ptzml: ({ on, mail }) => ({ triggers: [on("ptz.moved")], steps: [mail("ptzml")] }),
  schrec: ({ on }) => ({
    triggers: [on("sched.edge", { edge: "start" })],
    steps: [act("record", { duration: "min", minutes: 15 })],
  }),
  lost: ({ on }) => ({ triggers: [on("silent")], steps: [act("record", { duration: "min", minutes: 15 })] }),
  off: ({ on, mail }) => ({
    triggers: [on("device.lost")],
    steps: [
      {
        control: "waitEvent",
        event: { ...on("device.restored"), target: FROM_EVENT },
        sec: 300,
        yes: [],
        no: [mail("off")],
      },
    ],
  }),
  tamp: ({ on, mail }) => ({ triggers: [on("tamper")], steps: [mail("tamp", true)] }),
  vol: ({ on, mail }) => ({ triggers: [on("volume.error")], steps: [mail("vol")] }),
  // Тревога в консоли бывает только от камеры: камеру выбирают (решение владельца g2, 2026-12-10, как в старой)
  volal: ({ on }) => ({ triggers: [on("volume.error")], steps: [act("alarm", { priority: "high" })] }),
  srv: ({ on, mail }) => ({ triggers: [on("server.down")], steps: [mail("srv")] }),
  norec: ({ mail }) => ({
    runAt: { days: DAILY, time: "10:00", everyMin: 60 },
    steps: [
      {
        control: "check",
        what: "record",
        target: null,
        depthSec: 3600,
        yes: [{ control: "abort" }],
        no: [mail("norec")],
      },
    ],
  }),
  rgap: ({ on }) => ({ triggers: [on("device.restored")], steps: [act("replicate", { period: "offline" }, true)] }),
  revt: ({ on }) => ({
    triggers: [on("motion")],
    steps: [act("replicate", { period: "event", beforeSec: 10, afterSec: 30 }, true)],
  }),
  rsch: () => ({
    runAt: { days: DAILY, time: "01:00", everyMin: 1440 },
    steps: [act("replicate", { period: "whole" })],
  }),
  test: () => ({ runAt: { days: [1], time: "10:00" }, steps: [pulse(1000)] }),
  gate: () => ({ start: "manual", operatorMenu: true, steps: [pulse(3000)] }),
  rheld: () => ({
    runAt: { days: DAILY, time: "00:00", everyMin: 10, randomShift: true },
    steps: [act("replicateFrom", { heldOnly: true, depthSec: 600 })],
  }),
  rarch: () => ({ runAt: { days: DAILY, time: "02:00" }, steps: [act("replicateFrom")] }),
};

/** С какого времени начинают правило по расписанию */
export const MONDAY = { days: [1], time: "10:00" };
/** Объект (или несколько через запятую) встаёт в события правила и в шаги, которые забирают записи. */
export const forUnit = (c: RuleContent, uid: string | undefined): RuleContent =>
  uid
    ? {
        ...c,
        triggers: c.triggers.map((x) => ({ ...x, target: x.target ?? onlyUnit(uid) })),
        steps: c.steps.map((s): RuleStep => {
          if (!isUnitStep(s)) return s;
          if (s.action === "replicateFrom") return { ...s, params: { ...s.params, sourceId: uid } };
          return s.action === "replicate" ? { ...s, target: s.target ?? onlyUnit(uid) } : s;
        }),
      }
    : c;
/** Пункт шаблона репликации со встроенного хранилища и камеры этого хранилища: событие у шаблона по событию, иначе шаг. Как в старой. */
export function edgeSeed(source: Partial<RuleContent> | undefined, uids: string): Partial<RuleContent> {
  const target = onlyUnit(uids);
  const [trigger] = source?.triggers ?? [];
  if (trigger) return { triggers: [{ ...trigger, target }] };
  const step = source?.steps?.find((s) => isUnitStep(s) && s.action === "replicate");
  return step && isUnitStep(step) ? { steps: [{ ...step, target }] } : {};
}
/** Шаблоны, которые забирают записи хранилища: из его карточки они приходят с источником. */
export const COPIES: readonly string[] = GROUPS.copies;
/** Шаг шаблона-источника в другом правиле: в свой шаг того же действия, а нет такого — последним, как в старой. */
export function withSource(c: RuleContent, source: Partial<RuleContent> | undefined, uid: string): RuleContent {
  const step = source?.steps?.find((s) => isUnitStep(s) && s.action === "replicateFrom");
  if (!step || !isUnitStep(step)) return c;
  const params = { ...step.params, sourceId: uid };
  const own = (s: RuleStep) => isUnitStep(s) && s.action === "replicateFrom";
  return {
    ...c,
    steps: c.steps.some(own)
      ? c.steps.map((s) => (isUnitStep(s) && own(s) ? { ...s, params: { ...s.params, ...params } } : s))
      : [...c.steps, { ...step, params }],
  };
}
const onlyUnit = (uids: string) => ({ ...NO_TARGET, include: uids.split(",").map((uid) => ({ uid })) });

/** Событие или действие объекта из его карточки: запись камеры, её движение или событие детектора, сигнал входа, включение выхода. */
export function startWith(
  from: string,
  kinds: ReadonlyMap<string, UnitKind>,
  uid: string,
  start: NewStart = "event",
  match: Record<string, string> = {},
): Partial<RuleContent> {
  const target = onlyUnit(uid);
  // Без события писать «пока идёт событие» нечего: запись на 10 минут
  if (from === "record")
    return {
      steps: [
        {
          ...act("record", {
            ...(start === "event" ? recordWhile(kinds, 10) : { duration: "min", minutes: 10 }),
            // Пришли от хранилища камеры: правило пишет в него
            ...(match["archive"] && { archive: match["archive"] }),
          }),
          target,
        },
      ],
    };
  // Реле системы СКУД: команду выбирают из его собственных
  if (from === "unit") return { steps: [{ ...act("unit"), target }] };
  if (from === "output") return { steps: [{ ...pulse(1000), target }] };
  if (from === "io.input") {
    const input = eventOf(eventOptions(kinds), { event: from });
    return input ? { triggers: [{ ...newTrigger(input), target, match: { value: "active" } }] } : {};
  }
  // Событие камеры: движение или событие детектора с уточнением
  const options = eventOptions(kinds);
  const event = eventOf(options, { event: from }) ?? eventOf(options, { event: "motion" });
  return event ? { triggers: [{ ...newTrigger(event), target, match: { ...match } }] } : {};
}

/** Шаблоны нового правила: только те, чьи события и команды система объявила. */
export function useTemplates(): Template[] {
  const t = useT();
  const { kinds } = useSystem();
  const { schedules } = useLists();
  const { data: reference } = useQuery(referenceQuery);
  return useMemo(() => {
    const events = eventOptions(kinds);
    const on = (event: string, match: Record<string, unknown> = {}): RuleTrigger => ({
      source: "unit",
      kinds: eventOf(events, { event })?.kinds ?? [],
      event,
      target: null,
      match,
    });
    const mail = (key: Mail, shot = false): RuleStep => ({
      source: "ntf",
      action: "email",
      to: "",
      subject: t(`rules.tpl.${key}.subject`),
      ...(shot && { attach: "snapshot" as const }),
    });
    const dark = schedules.find((s) => !s.builtin && !s.owner && s.name === t("rules.tpl.nightSchedule"));
    const night = [{ kind: "time", scheduleId: dark?.id ?? "" }];
    return IDS.map((id): Template => {
      const content = MAKE[id]({ on, mail, night, rec: (afterSec) => recordWhile(kinds, afterSec) });
      const start = content.start === "manual" ? "manual" : content.runAt ? "schedule" : "event";
      return {
        id,
        group: groupOf(id),
        name: t(`rules.tpl.${id}`),
        sub: t(`rules.tpl.${id}.sub`),
        start,
        content: { ...content, ...(start === "manual" && { runMode: "manual" as const }) },
      };
    }).filter((tpl) => reference && declared(tpl.content, kinds, reference));
  }, [kinds, reference, schedules, t]);
}

function declared(c: Partial<RuleContent>, kinds: ReadonlyMap<string, UnitKind>, ref: Reference): boolean {
  const list = [...kinds.values()];
  const hasEvent = (x: RuleTrigger) =>
    list.some((k) => k.events?.some((e) => e.id === x.event && e.rule !== false)) &&
    (!x.target?.fromEvent || ref.ruleTargets.fromEvent);
  const hasStep = (s: RuleStep): boolean => {
    if (isUnitStep(s))
      return paramsFit(kinds, s.action, s.params) && (!s.target?.fromEvent || ref.ruleTargets.fromEvent);
    if (!isControl(s)) return ref.ruleActions.some((a) => a.source === s.source && a.action === s.action);
    if (!ref.ruleControls.some((x) => x.control === s.control)) return false;
    if (s.control === "waitEvent") return stepEvents(s).every(hasEvent);
    if (s.control === "check")
      return ref.ruleChecks.some((x) => x.what === s.what && kindsWith(kinds, x.implements)?.length !== 0);
    return true;
  };
  return (
    (c.triggers ?? []).every(hasEvent) &&
    allSteps(c.steps ?? []).every(hasStep) &&
    (c.conditions ?? []).every((x) => ref.ruleConditions.some((y) => y.kind === x.kind)) &&
    (!c.runAt?.everyMin || ref.ruleFeatures?.includes("every") === true) &&
    (!c.runAt?.everySec || ref.ruleFeatures?.includes("everySec") === true)
  );
}

/** Что консоль сделала с событием или действием объекта: подставила объект в пункт шаблона или добавила пункт. */
/** n — номер пункта, с 1; put — объект встал в пункт шаблона */
export type SeedNote = { n: number; put: boolean } & (
  { what: "event"; item: RuleTrigger } | { what: "action"; item: RuleStep }
);

/**
 * Событие или действие объекта — в правило из шаблона: объект встаёт в первый пункт без объекта,
 * который подходит тем же видам; такого нет — пункт добавляется в конец. Событие — только правилу по событию.
 */
export function seedInto(
  c: RuleContent,
  seed: Partial<RuleContent>,
  kinds: ReadonlyMap<string, UnitKind>,
): { content: RuleContent; notes: SeedNote[] } {
  const events = eventOptions(kinds);
  const actions = actionOptions(kinds);
  const meets = (a: readonly string[] = [], b: readonly string[] = []) => a.some((k) => b.includes(k));
  const notes: SeedNote[] = [];
  const triggers = [...c.triggers];
  if (c.start === "event")
    for (const x of seed.triggers ?? []) {
      const own = eventOf(events, x)?.kinds;
      const i = triggers.findIndex((y) => !y.target && meets(eventOf(events, y)?.kinds, own));
      const found = triggers[i];
      if (found) triggers[i] = { ...found, target: x.target };
      else triggers.push(x);
      notes.push({ what: "event", n: found ? i + 1 : triggers.length, put: !!found, item: x });
    }
  const steps = [...c.steps];
  const kindsOf = (id: string) => actions.find((a) => a.id === id)?.kinds;
  for (const s of seed.steps ?? []) {
    if (!isUnitStep(s)) continue;
    // Команда СКУД и «Управлять реле» берут реле одного вида, но разные: место занимает только то же действие
    const same = (id: string) =>
      id === s.action || (id !== "unit" && s.action !== "unit" && meets(kindsOf(id), kindsOf(s.action)));
    const i = steps.findIndex((y) => isUnitStep(y) && !y.target && same(y.action));
    const found = steps[i];
    // Хранилище, от которого пришли, остаётся и в пункте шаблона
    const archive = s.action === "record" ? s.params["archive"] : undefined;
    if (found && isUnitStep(found))
      steps[i] = {
        ...found,
        target: s.target,
        ...(found.action === "record" && archive !== undefined && { params: { ...found.params, archive } }),
      };
    else steps.push(s);
    notes.push({ what: "action", n: found ? i + 1 : steps.length, put: !!found, item: s });
  }
  // Два события и больше — в пределах 30 с друг от друга, как в старой
  const within = triggers.length > 1 && !c.windowSec && { windowSec: 30 };
  return { content: { ...c, triggers, steps, ...within }, notes };
}
