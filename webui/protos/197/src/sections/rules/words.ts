import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useWord } from "../../core/i18n/useWord";
import { listUnits } from "../../core/api/gen/contract";
import type {
  RuleCondition,
  RuleContent,
  RuleStatus,
  RuleStep,
  RuleTarget,
  RuleTrigger,
  RuleWaitEvent,
  Schedule,
  Unit,
} from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useOtherEvent } from "../../form/detectors/useOtherEvent";
import { intervalSec, isAllDay, useSpan } from "../../form/rules/interval";
import { asFields, type FieldSchema } from "../../form/schema";
import type { Slot } from "./areas";
import { actionOptions, eventName, eventOf, eventOptions, kindsWith } from "./catalog";
import { useEventWords } from "./eventWords";
import { markedKinds } from "./kindMarks";
import {
  allSteps,
  branchesOf,
  type BranchKey,
  hasBranches,
  isControl,
  isEmptyTarget,
  isNoLimit,
  isScenario,
  isUnitStep,
  plain,
  stepEvents,
  unitIds,
  yesNo,
  type ControlStep,
} from "./model";
import { useLists, useReference, useRoles } from "./queries";
import { useStepExtras } from "./stepExtras";
import { useStepWords } from "./stepWords";
import { isGroup, useTargetWords } from "./targetWords";

export type Word = ReturnType<typeof useWord>;

/** Подписи полю, которое сервер прислал без подписи. */
export function useNamed() {
  const word = useWord();
  return useCallback(
    (name: string, schema: FieldSchema): FieldSchema => {
      const labels = schema.enum?.map((v): [string, { text: string }] => [
        String(v),
        { text: word(`rules.value.${name}.${v}`, word(`rules.value.${v}`, String(v))) },
      ]);
      return {
        ...schema,
        "x-label": schema["x-label"] ?? { text: word(`rules.param.${name}`, name) },
        ...(labels && { "x-enum-labels": { ...Object.fromEntries(labels), ...schema["x-enum-labels"] } }),
      };
    },
    [word],
  );
}

/** Дни недели словами: «каждый день», «пн–пт», «сб, вс». */
export function useDays() {
  const t = useT();
  const word = useWord();
  return (list: readonly number[]) => {
    const sorted = [...list].sort((a, b) => a - b);
    if (!sorted.length) return "—";
    if (sorted.length === 7) return t("rules.sum.daily");
    return sorted.join() === "1,2,3,4,5"
      ? t("rules.sum.workdays")
      : sorted.map((d) => word(`rules.dow.${d}`, "")).join(", ");
  };
}

/** Ошибка правила словами. */
export function useIssueText() {
  const t = useT();
  const word = useWord();
  // Причина unfit и unchecked приходит готовой фразой, refused — кодом
  return useCallback(
    (code: string) => word(`rules.issue.${code}`, /^[\w.]+$/.test(code) ? t("rules.issue.other", { code }) : code),
    [t, word],
  );
}

/** Причина в статусе правила: известный код (с 0.78.0) — своя подпись, незнакомый — текст reason, как его прислала система. */
export function useStatusText() {
  const word = useWord();
  const issueText = useIssueText();
  return useCallback(
    ({ code, reason }: Pick<RuleStatus, "code" | "reason">) =>
      code ? word(`rules.issue.${code}`, issueText(reason)) : issueText(reason),
    [word, issueText],
  );
}

export interface UnitBrief {
  name: string;
  kind: string;
  parentId: string | null;
  domainId: string | null | undefined;
  /** По ним называют событие детектора */
  properties?: Unit["properties"];
}
/** Имя и вид объектов, которые называют правила. */
export const useUnits = (ids: readonly string[]): ReadonlyMap<string, UnitBrief> => useUnitsRead(ids).found;
interface UnitsRead {
  found: ReadonlyMap<string, UnitBrief>;
  /** Объекты, которых на сервере нет */
  missing: ReadonlySet<string>;
  /** Часть источников не ответила (unavailable): объект не пришёл, но это не значит, что его удалили */
  partial: boolean;
  /** Прочитано по этим id: пока читается новый набор, на экране прежний */
  ready: boolean;
}
/** Объекты по id и те, которых на сервере нет. */
export function useUnitsRead(ids: readonly string[]): UnitsRead {
  const { limits } = useSystem();
  const { data, isLoading, isPlaceholderData } = useQuery({
    queryKey: ["names", "rules", ids],
    enabled: ids.length > 0,
    staleTime: 60_000,
    placeholderData: (was) => was,
    queryFn: async (): Promise<Omit<UnitsRead, "ready">> => {
      const found = new Map<string, UnitBrief>();
      let partial = false;
      const read = async (want: readonly string[]) => {
        for (let i = 0; i < want.length; i += limits.idsMax) {
          const { items, unavailable } = await listUnits({
            ids: want.slice(i, i + limits.idsMax).join(","),
            limit: limits.idsMax,
          });
          partial ||= !!unavailable?.length;
          for (const u of items) {
            const { name, kind, parentId, domainId, properties } = u;
            found.set(u.uid, { name, kind, parentId, domainId, properties });
          }
        }
      };
      // Папку называют с путём: папки выше читаем тоже. Чьё реле, говорит объект, под которым оно стоит (acsRelay.ts)
      let want = ids;
      while (want.length) {
        await read(want);
        const above = [...found.values()].flatMap((u) =>
          (u.kind === "folder" || u.kind === "relay") && u.parentId ? [u.parentId] : [],
        );
        want = [...new Set(above)].filter((id) => !found.has(id) && !want.includes(id));
      }
      return { found, missing: new Set(ids.filter((id) => !found.has(id))), partial };
    },
  });
  return { ...(data ?? NO_UNITS), ready: !isLoading && !isPlaceholderData };
}
const NO_UNITS: Omit<UnitsRead, "ready"> = { found: new Map(), missing: new Set(), partial: false };

/** Правило словами: события, условия, действия. */
export function useRuleWords(
  contents: readonly RuleContent[],
  newSchedules: readonly Pick<Schedule, "id" | "name">[] = [],
) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const span = useSpan();
  const days = useDays();
  const named = useNamed();
  const otherEvent = useOtherEvent();
  const { kinds } = useSystem();
  const { rules, schedules } = useLists();
  const reference = useReference();
  const roles = useRoles();
  const { found: units, missing, partial, ready } = useUnitsRead(unitIds(contents));
  const events = useMemo(() => eventOptions(kinds), [kinds]);
  const actions = useMemo(() => actionOptions(kinds), [kinds]);
  const all = useMemo(() => [...kinds.values()].filter((k) => k.events?.length).map((k) => k.kind), [kinds]);

  // У событий PTZ — с меткой «только поворотные камеры» (kindMarks.ts)
  const eventKinds = (x: Pick<RuleTrigger, "event" | "kinds">) =>
    markedKinds(x.event, eventOf(events, x)?.kinds ?? all);
  const actionKinds = (id: string) => actions.find((a) => a.id === id)?.kinds ?? all;
  const conditionKinds = (kind: string) =>
    kindsWith(kinds, reference?.ruleConditions.find((c) => c.kind === kind)?.implements) ?? all;
  const checkKinds = (what: string) =>
    kindsWith(kinds, reference?.ruleChecks.find((c) => c.what === what)?.implements) ?? all;
  const slots = contents.flatMap((c): Slot[] => [
    ...c.triggers.map((x) => ({ target: x.target, kinds: eventKinds(x) })),
    ...c.conditions.map((x) => ({ target: x.target, kinds: conditionKinds(x.kind) })),
    ...allSteps(c.steps).flatMap((s): Slot[] => {
      if (isUnitStep(s)) return [{ target: s.target, kinds: actionKinds(s.action) }];
      if (!isControl(s)) return [];
      if (s.control === "waitEvent") return stepEvents(s).map((x) => ({ target: x.target, kinds: eventKinds(x) }));
      return s.control === "check" ? [{ target: s.target, kinds: checkKinds(s.what) }] : [];
    }),
  ]);
  const targets = useTargetWords(units, slots);
  const { target } = targets;
  const gone = (uid: string) => !partial && missing.has(uid);
  /** Имя объекта; объекта на сервере нет — так и сказать: идентификатор человеку ничего не говорит */
  const unit = (uid: string) => (gone(uid) ? t("rules.goneShort") : targets.unit(uid));

  const role = (id: string | null | undefined) => roles.find((r) => r.id === id)?.name ?? id ?? "—";
  const rule = (id: string) => rules.find((r) => r.id === id)?.name ?? t("rules.goneRule");
  const schedule = (id: string | undefined) =>
    [...newSchedules, ...schedules].find((s) => s.id === id)?.name ?? t("rules.goneSchedule");
  const sound = (uid: string, path: string) => {
    const files = units.get(uid)?.properties?.["audioFiles"];
    const name = (Array.isArray(files) ? files : []).filter(isRecord).find((f) => f["path"] === path)?.["name"];
    return typeof name === "string" ? name : "";
  };
  const steps = useStepWords({ events, unit, role, rule, sound });
  const { extras, hidden } = useStepExtras({
    unit,
    role,
    schedule,
    valueOf: steps.valueOf,
    endEvents: steps.endEvents,
  });

  /** Вид единственного объекта цели: по нему известны поля команды */
  const targetKind = (x: RuleTarget | null): string | undefined => {
    const only = x?.include.length === 1 ? x.include[0] : undefined;
    return only && !only.area ? units.get(only.uid)?.kind : undefined;
  };
  /** Цель годится и другому событию или команде: область — любому, отдельное устройство — только своему */
  const suits = (x: RuleTarget | null, own: readonly string[]): boolean =>
    !isEmptyTarget(x) &&
    !!x?.include.every((i) =>
      // Области подходят всегда (в них отберётся нужное), кроме хранилища: в нём только тома
      i.area === "archive"
        ? own.includes("volume")
        : i.area !== undefined || own.includes(units.get(i.uid)?.kind ?? own[0] ?? ""),
    );
  const joined = (parts: readonly (string | undefined)[]) => parts.filter(Boolean).join(" · ");

  const eventLabel = (x: Pick<RuleTrigger, "event" | "kinds" | "match">) => {
    // Событие other одного детектора называют его видом
    const detector = x.event === "other" ? units.get(plain(x.match["detector"])) : undefined;
    const own = detector && otherEvent.of({ kind: detector.kind, properties: detector.properties ?? {} });
    if (own) return own;
    const option = eventOf(events, x);
    return option ? eventName(option, text) : `unit/${x.event}`;
  };
  const fields = useEventWords({
    events,
    named,
    unit,
    schedule,
    schedules: schedules.filter((s) => !s.owner).map((s) => s.name),
  });
  const { matched } = fields;
  /** Событие без устройства */
  const event = (x: Pick<RuleTrigger, "event" | "kinds" | "match">): string => joined([eventLabel(x), matched(x)]);
  const trigger = (x: RuleTrigger) => joined([eventLabel(x), target(x.target, eventKinds(x), "when"), matched(x)]);

  const condition = (c: RuleCondition): string => {
    if (c.kind === "time") return t("rules.cond.timeText", { name: schedule(c.scheduleId) });
    // Условие режима устарело: в редакторе его нет, в старых запусках и версиях оно встречается
    if (c.kind === "mode") return t("rules.cond.mode");
    const own = conditionKinds(c.kind);
    const values = { dev: conditionTarget(c.target, own), v: c.value === false ? "no" : "yes" };
    const pl = c.target && isGroup(c.target) ? "yes" : "no";
    return word(`rules.condT.${c.kind}`, joined([c.kind, values.dev]), { ...values, pl });
  };
  const conditionTarget = (x: RuleTarget | null | undefined, own: readonly string[]): string => {
    const noun = targets.noun(own);
    if (!x || isEmptyTarget(x)) return t(`rules.noun.one.${noun}`);
    const [only] = x.include;
    if (targets.isBroken(x) || !only || x.fromEvent) return target(x, own);
    if (!isGroup(x)) return t("rules.condT.one", { what: t(`rules.noun.one.${noun}`), name: unit(only.uid) });
    if (only.area === undefined || x.include.length > 1 || x.exclude.length) return target(x, own);
    return t("rules.condT.allOf", { what: t(`rules.noun.all.${noun}`), area: targets.areaOf(only.area, only.uid) });
  };

  /** Действия, которых в этой системе нет: правило с ними сервер не включит */
  const absent = (c: RuleContent): string[] =>
    allSteps(c.steps).flatMap((s) =>
      isUnitStep(s) && !actions.some((a) => a.id === s.action) ? [t("rules.absent", { name: steps.head(s) })] : [],
    );
  interface Said {
    content?: RuleContent | undefined;
    /** С вопросом оператору и действиями веток */
    full?: boolean;
    /** Устройство одного шага запуска */
    deviceId?: string | null;
    /** Подстановки в тексты */
    fill?: (s: string) => string;
    /** Со всеми параметрами: план, сводка и «История» */
    params?: boolean;
  }
  const step = (s: RuleStep, o: Said = {}): string => {
    if (isControl(s)) return control(s, o);
    const where = isUnitStep(s)
      ? ((o.deviceId && units.get(o.deviceId)?.name) ?? target(s.target, actionKinds(s.action)))
      : "";
    return joined([steps.head(s), where, ...steps.rest(s, o.content, o.fill), ...(o.params ? extras(s, o.fill) : [])]);
  };
  /** Действие без устройства */
  const stepBare = (s: RuleStep, fill?: (text: string) => string, content?: RuleContent): string =>
    isControl(s) ? control(s, fill ? { fill } : {}) : joined([steps.head(s), ...steps.rest(s, content, fill)]);
  /** Чего ждёт шаг: «Движение» или «Вход замкнут» */
  const waited = (s: RuleWaitEvent) =>
    stepEvents(s)
      .map((x) => (x.event ? t("rules.ctl.quoted", { name: trigger(x) }) : t("rules.sum.noEvent")))
      .join(` ${t("rules.sum.or")} `);
  const control = (s: ControlStep, o: Said): string => {
    switch (s.control) {
      case "wait":
        return t("rules.ctl.waitFor", { time: span(s.sec) });
      case "waitEvent":
        return isNoLimit(s)
          ? t("rules.ctl.waitEventNoLimit", { names: waited(s) })
          : t("rules.ctl.waitEventFor", { names: waited(s), time: span(s.sec) });
      case "ask":
        return o.full === false
          ? t("rules.ctl.askRole", { role: role(s.roleId), time: span(s.sec) })
          : t("rules.ctl.askFor", {
              text: o.fill ? o.fill(s.text) : s.text,
              role: role(s.roleId),
              time: span(s.sec),
            });
      case "escalate":
        return t("rules.ctl.escalateText", { roles: s.levels.map((l) => role(l.roleId)).join(" → ") || "—" });
      case "check": {
        const fields = reference?.ruleChecks.find((c) => c.what === s.what)?.fields ?? [];
        const more = fields.flatMap((f) => {
          const v = plain(s.params?.[f.id]);
          if (!v) return [];
          const schema = asFields(f.schema);
          const value = schema["x-ref"] ? unit(v) : v;
          return [t("rules.ctl.checkParam", { label: text(schema["x-label"]) || f.id, value })];
        });
        return joined([
          t("rules.ctl.checkText", { what: word(`rules.check.${s.what}`, s.what), n: s.depthSec ?? 0 }),
          ...more,
        ]);
      }
      case "after":
        return isNoLimit(s) ? t("rules.ctl.afterNoLimit") : t("rules.ctl.afterFor", { time: span(s.sec) });
      case "runWork":
        return s.kind ? t("rules.ctl.runWorkText", { name: unit(s.kind) }) : t("rules.work.notChosen");
      case "loop":
        return t("rules.ctl.loopText", { n: s.maxRounds });
      default:
        return t(`rules.ctl.${s.control}`);
    }
  };
  /** «если да», «отклонена», «в каждом раунде» */
  const branchName = (s: RuleStep, key: BranchKey): string =>
    isControl(s) ? word(`rules.branch.${s.control}.${key}`, key) : key;
  /** Шаг вместе с ветками */
  const stepWithBranches = (s: RuleStep, o: Said): string => {
    if (!hasBranches(s)) {
      const inside = branchesOf(s).map(([key, list]) => {
        const said = list.map((x) => stepWithBranches(x, o)).join(", ") || t("rules.sum.acts", { n: 0 });
        return `${branchName(s, key)}: ${o.full ? said : t("rules.sum.acts", { n: allSteps(list).length })}`;
      });
      return inside.length ? `${step(s, o)} (${inside.join("; ")})` : step(s, o);
    }
    const branches = yesNo(s).map(([b, list]) => {
      const inside = list.map((x) => stepWithBranches(x, o)).join(", ") || t("rules.sum.acts", { n: 0 });
      return o.full
        ? `${t(`rules.branch.${s.control}.${b}`)}: ${inside}`
        : `${t(`rules.br.${s.control}.${b}`)} — ${t("rules.sum.acts", { n: allSteps(list).length })}`;
    });
    return `${step(s, o)} (${branches.join(o.full ? "; " : ", ")})`;
  };

  const runAt = ({ runAt: at }: RuleContent): string => {
    if (!at) return "—";
    const values = { days: days(at.days), time: at.time || "—" };
    const sec = intervalSec(at);
    if (!sec) return t("rules.sum.at", values);
    const repeat = { every: span(sec), rnd: at.randomShift ? "yes" : "no" };
    return isAllDay(at) ? t("rules.sum.every", repeat) : t("rules.sum.atEveryFor", { ...values, ...repeat });
  };
  const summary = (c: RuleContent, full = false): string => {
    const events = c.triggers.map(trigger).join(` ${t(c.whenLogic === "any" ? "rules.sum.or" : "rules.sum.and")} `);
    const when =
      c.start === "event"
        ? t("rules.sum.whenEvent", {
            events: events ? events.charAt(0).toLowerCase() + events.slice(1) : t("rules.sum.noEvent"),
            n: c.triggers.length > 1 && c.whenLogic !== "any" ? c.windowSec : 0,
          })
        : c.start === "schedule"
          ? t("rules.sum.whenTime", { at: runAt(c) })
          : t(isScenario(c) ? "rules.start.work" : "rules.sum.whenHand");
    const conditions = c.conditions.filter((x) => x.kind !== "mode").map(condition);
    const cond = conditions.join(c.condLogic === "any" ? ` ${t("rules.sum.or")} ` : "; ");
    const then =
      c.steps.map((s) => stepWithBranches(s, { content: c, full, params: true })).join(", ") || t("rules.sum.noSteps");
    return `${when}${cond && t("rules.sum.cond", { cond })} → ${then}`;
  };

  return {
    ...targets,
    /** Объекты и области правил прочитаны (или не прочитались) */
    ready: ready && targets.ready,
    units,
    missing,
    /** Объект удалён: сервер ответил целиком, а объекта в ответе нет */
    gone,
    targetKind,
    suits,
    eventKinds,
    actionKinds,
    conditionKinds,
    checkKinds,
    event,
    /** Поля события */
    fields,
    trigger,
    condition,
    step,
    stepBare,
    hidden,
    branchName,
    actionHead: steps.head,
    valueOf: steps.valueOf,
    absent,
    runAt,
    summary,
    role,
    rule,
    hasRule: (id: string) => rules.some((r) => r.id === id),
    schedule,
    events,
    actions,
  };
}
export type RuleWords = ReturnType<typeof useRuleWords>;
