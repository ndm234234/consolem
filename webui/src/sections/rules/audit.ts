import type { Rule, RuleContent, RuleTrigger } from "../../core/api/gen/contract.schemas";
import { allSteps, isMuted, isSystemStep, isUnitStep, type UnitStep } from "./model";

export const GROUPS = ["err", "loop", "down", "idle", "watch", "mute", "same"] as const;
export type Group = (typeof GROUPS)[number];
export interface Finding {
  group: Group;
  /** Слова: rules.find.<code>.what и .todo */
  code:
    | "err"
    | "relayLoop"
    | "offLoop"
    | "chainLoop"
    | "downOne"
    | "downAll"
    | "downSome"
    | "idle"
    | "watch"
    | "mute"
    | "same";
  rule: Rule;
  /** Другие правила находки */
  others: Rule[];
  values: Record<string, string | number>;
}
export type Down = "offline" | "ruleOff" | "off";
/** Что проверка знает об устройствах. */
export interface Plant {
  /** Ошибки правила */
  issues: (r: Rule) => readonly string[];
  /** Устройства действия; области раскрыты */
  ofStep: (s: UnitStep) => readonly string[];
  ofTrigger: (t: RuleTrigger) => readonly string[];
  name: (uid: string) => string;
  /** Устройство, на котором стоит вход или реле */
  host: (uid: string) => string;
  /** Почему действие не выполнится; у выключения «выключено» — не помеха */
  down: (uid: string, off: boolean) => { why: Down; text: string } | null;
  step: (s: UnitStep) => string;
}
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CHAIN = 5;

/** Замечания по всем правилам. */
export function findings(rules: readonly Rule[], fired: (id: string) => boolean, now: number, plant: Plant): Finding[] {
  const add = (
    group: Group,
    code: Finding["code"],
    rule: Rule,
    values: Finding["values"] = {},
    others: Rule[] = [],
  ): Finding => ({ group, code, rule, values, others });
  const days = (r: Rule) => (r.logOnlySince ? Math.floor((now - Date.parse(r.logOnlySince)) / DAY) : 0);
  // Правило моложе 30 дней в «Не запускались» не идёт: у нового правила запусков ещё нет (68cef2e5). Нет даты — идёт
  const old30 = (r: Rule) => {
    const at = Date.parse(r.createdAt);
    return Number.isNaN(at) || now - at >= 30 * DAY;
  };
  const muted = (r: Rule) => isMuted(r, now) && !!r.mute?.since && now - Date.parse(r.mute.since) >= DAY;
  return [
    ...rules.flatMap((r) => plant.issues(r).map((reason) => add("err", "err", r, { reason }))),
    ...rules.flatMap((r) => deviceLoops(r, rules, plant).map(([code, v, o]) => add("loop", code, r, v, o))),
    ...loops(rules).flatMap(([first, ...rest]) =>
      first
        ? [
            add(
              "loop",
              "chainLoop",
              first,
              { names: [first, ...rest, first].map((r) => `«${r.name}»`).join(" → "), n: CHAIN },
              rest,
            ),
          ]
        : [],
    ),
    ...rules.filter((r) => r.enabled).flatMap((r) => unreachable(r, plant).map(([code, v]) => add("down", code, r, v))),
    ...rules.filter((r) => r.enabled && old30(r) && !fired(r.id)).map((r) => add("idle", "idle", r)),
    ...rules.filter((r) => r.enabled && r.logOnly && days(r) > 7).map((r) => add("watch", "watch", r, { n: days(r) })),
    ...rules.filter(muted).map((r) => add("mute", "mute", r)),
    ...sameEvents(rules, plant).map(([a, b, v]) => add("same", "same", a, v, [b])),
  ];
}
const unitSteps = (r: Rule) => allSteps(r.steps).filter(isUnitStep);

/** Щёлкнули реле — сработал вход того же устройства; выключили камеру — обрыв её потока. */
function deviceLoops(a: Rule, rules: readonly Rule[], plant: Plant) {
  return unitSteps(a).flatMap((s): [Finding["code"], Finding["values"], Rule[]][] => {
    const relay = s.action === "output";
    if (s.target?.fromEvent || !(relay || s.action === "disable")) return [];
    const mine = plant.ofStep(s);
    const hosts = new Map(mine.map((uid) => [plant.host(uid), uid]));
    const hits = rules.flatMap((b) => {
      const ev = b.triggers
        .filter((x) => x.event === (relay ? "io.input" : "silent"))
        .flatMap(plant.ofTrigger)
        .find((uid) => (relay ? hosts.has(plant.host(uid)) : mine.includes(uid)));
      return ev === undefined ? [] : [{ b, ev }];
    });
    const [first] = hits;
    if (!first) return [];
    const host = plant.host(first.ev);
    const values = {
      names: hits.map((h) => `«${h.b.name}»`).join(", "),
      device: plant.name(relay ? (hosts.get(host) ?? "") : first.ev),
      host: plant.name(host),
    };
    return [[relay ? "relayLoop" : "offLoop", values, hits.map((h) => h.b).filter((b) => b.id !== a.id)]];
  });
}

/** Действия включённого правила, которые сейчас не выполнятся. */
function unreachable(r: Rule, plant: Plant) {
  return unitSteps(r).flatMap((s): [Finding["code"], Finding["values"]][] => {
    if (s.target?.fromEvent) return [];
    const all = plant.ofStep(s);
    const bad = all.flatMap((uid) => plant.down(uid, s.action === "disable") ?? []);
    const [first] = bad;
    if (!first) return [];
    const values = {
      step: plant.step(s),
      why: first.text,
      n: bad.length,
      all: all.length,
      offline: bad.every((x) => x.why === "offline") ? "yes" : "no",
    };
    return [[all.length === 1 ? "downOne" : bad.length === all.length ? "downAll" : "downSome", values]];
  });
}

/** Правила, которые по кругу запускают друг друга. */
export function loops(rules: readonly Rule[]): Rule[][] {
  const next = new Map(
    rules.map((r) => [
      r.id,
      allSteps(r.steps).flatMap((s) => (isSystemStep(s) && s.action === "runrule" && s.ruleId ? [s.ruleId] : [])),
    ]),
  );
  const reach = (from: string) => {
    const seen = new Set<string>();
    const queue = [...(next.get(from) ?? [])];
    for (let id = queue.pop(); id !== undefined; id = queue.pop())
      if (!seen.has(id)) {
        seen.add(id);
        queue.push(...(next.get(id) ?? []));
      }
    return seen;
  };
  const reached = new Map(rules.map((r) => [r.id, reach(r.id)]));
  const taken = new Set<string>();
  return rules.flatMap((r) => {
    if (taken.has(r.id) || !reached.get(r.id)?.has(r.id)) return [];
    const loop = rules.filter((x) => reached.get(r.id)?.has(x.id) && reached.get(x.id)?.has(r.id));
    for (const x of loop) taken.add(x.id);
    return [loop];
  });
}

type OfTrigger = Plant["ofTrigger"];
/** Что слушает правило: «событие|устройство». */
function listens(c: Pick<RuleContent, "start" | "triggers">, devices: OfTrigger): string[] {
  if (c.start !== "event") return [];
  return c.triggers.flatMap((t) => devices(t).map((uid) => `${t.source}|${t.event}|${uid}`));
}
/** Правила, которых запускает то же событие того же устройства; порядок — как выполняет сервер. */
export function sharing(id: string, content: RuleContent, rules: readonly Rule[], devices: OfTrigger): Rule[] {
  const mine = new Set(listens(content, devices));
  const all = rules.filter((r) => r.id === id || listens(r, devices).some((x) => mine.has(x)));
  return all.length > 1 ? all.toSorted((a, b) => a.order - b.order) : [];
}
/** Пары правил на одно событие, которые управляют одним устройством. */
function sameEvents(rules: readonly Rule[], plant: Plant) {
  const live = rules
    .filter((r) => r.enabled && r.start === "event")
    .map((rule) => ({
      rule,
      hears: new Set(listens(rule, plant.ofTrigger)),
      drives: new Set(
        unitSteps(rule)
          .filter((s) => !s.target?.fromEvent)
          .flatMap(plant.ofStep),
      ),
    }));
  return live.flatMap((a, i) =>
    live.slice(i + 1).flatMap((b): [Rule, Rule, Finding["values"]][] => {
      if (![...a.hears].some((x) => b.hears.has(x))) return [];
      const both = [...b.drives].filter((x) => a.drives.has(x));
      if (!both.length) return [];
      const names = both.slice(0, 2).map((uid) => `«${plant.name(uid)}»`);
      const [first] = sharing(a.rule.id, a.rule, rules, plant.ofTrigger);
      const values = {
        a: a.rule.name,
        b: b.rule.name,
        devices: names.join(", "),
        more: Math.max(0, both.length - 2),
        first: first?.name ?? a.rule.name,
      };
      return [[a.rule, b.rule, values]];
    }),
  );
}
