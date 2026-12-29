import type {
  ActionDescriptor,
  EventDescriptor,
  Reference,
  RuleAction,
  RuleTrigger,
  Text,
  UnitKind,
} from "../../core/api/gen/contract.schemas";
import { paramsFit } from "../../form/rules/fit";
import { asFields, entries, solve, type Entry } from "../../form/schema";
import type { ControlStep, UnitStep } from "./model";
import { FROM_EVENT } from "./model";
import { STEPS } from "./stepTable";

type Kinds = ReadonlyMap<string, UnitKind>;

/**
 * Событие, которое запускает правило: одно на все виды, у которых оно есть под этим именем. Имена у видов разные
 * («Конвейер: сбой», «Агент: сбой») — это разные пункты, хотя код один.
 */
export interface EventOption {
  /** Пункт списка. Код события — event.id: у второго имени того же кода key другой */
  key: string;
  event: EventDescriptor;
  /** Имена: у пункта списка — одно, у события правила о разных видах — несколько */
  labels: Text[];
  kinds: string[];
  group: Text;
}
/** Команда объекта. У правила записан только её код: виды с одним кодом — один пункт, подписи рядом. */
interface ActionOption {
  id: string;
  labels: Text[];
  kinds: string[];
  group: Text;
}

// Группы событий по порядку в списке. Группу задаёт таблица кодов системных событий, затем вид источника, а не
// шаблон кода: событие детектора камеры не попадает в группы СКУД (прототип 149, F264, F268)
export const EVENT_GROUPS = [
  "det",
  "alarm",
  "accIn",
  "accOut",
  "accEv",
  "hArch",
  "hCam",
  "hLoad",
  "hSrv",
  "camState",
  "rec",
  "src",
  "sched",
] as const;
type EventGroup = (typeof EVENT_GROUPS)[number];
/** «Работоспособность системы» — родитель четырёх подгрупп; в списке они плоские, в окне «Выбрать события» — вложены */
export const HEALTH_GROUPS = ["hArch", "hCam", "hLoad", "hSrv"] as const;
const SYSTEM_EVENTS: Readonly<Record<string, EventGroup>> = {
  "io.input": "accIn",
  "output.on": "accOut",
  "output.off": "accOut",
  unit: "accEv",
  "volume.error": "hArch",
  "volume.ok": "hArch",
  "device.lost": "hCam",
  "device.restored": "hCam",
  "device.auth": "hCam",
  silent: "hCam",
  "load.high": "hLoad",
  "server.down": "hSrv",
  "server.up": "hSrv",
  "license.lost": "hSrv",
  "license.ok": "hSrv",
  "device.enabled": "camState",
  "device.disabled": "camState",
  "segment.lost": "rec",
  text: "src",
  "sched.edge": "sched",
};
const SYSTEM_PREFIX: readonly [string, EventGroup][] = [
  ["arm.", "camState"],
  ["ptz.", "camState"],
  ["rec.", "rec"],
  ["replication.", "rec"],
  ["alarm", "alarm"],
];
// События, которые консоль называет по-своему; в списке они первые
const EVENTS = ["io.input", "motion", "linecross", "lpr", "other", "text", "unit", "silent", "segment.lost"];
/** У этих событий свои поля: консоль показывает только списки */
export const isPlainEvent = (id: string) => EVENTS.includes(id);
/** Группа события: известная — ключ словаря, иначе подпись вида источника. Регистр кода не важен: ALARM — «Тревоги» */
function eventGroup(id: string, kinds: readonly string[], kindsMap: Kinds): Text {
  const c = id.toLowerCase();
  const known = SYSTEM_EVENTS[c] ?? SYSTEM_PREFIX.find(([p]) => c.startsWith(p))?.[1];
  const group = (g: EventGroup): Text => ({ key: `rules.evg.${g}`, text: g });
  if (known) return group(known);
  if (kinds.some((k) => /^(security_controller|acfa_)/.test(k))) return group("accEv");
  const first = kinds[0];
  if (!first || kinds.some((k) => /^(camera|det|subdet)$/.test(k))) return group("det");
  return kindsMap.get(first)?.label ?? group("det");
}
const groupPlace = (o: EventOption, seen: readonly string[]) => {
  const i = EVENT_GROUPS.findIndex((g) => `rules.evg.${g}` === o.group.key);
  return i >= 0 ? i : EVENT_GROUPS.length + seen.indexOf(o.group.key ?? o.group.text);
};
const eventPlace = (o: EventOption) => (EVENTS.includes(o.key) ? EVENTS.indexOf(o.key) : EVENTS.length);
/** Подгруппа «Работоспособности»: «hArch»… или null */
export const healthOf = (o: EventOption): (typeof HEALTH_GROUPS)[number] | null =>
  HEALTH_GROUPS.find((g) => o.group.key === `rules.evg.${g}`) ?? null;

export function eventOptions(kinds: Kinds): EventOption[] {
  const found = new Map<string, EventOption>();
  const taken = new Set<string>();
  for (const k of kinds.values())
    for (const event of k.events ?? []) {
      if (event.rule === false) continue;
      const label = EVENTS.includes(event.id) ? { ...event.label, key: `rules.ev.${event.id}` } : event.label;
      const id = EVENTS.includes(event.id) ? event.id : `${event.id}@${label.text}`;
      const was = found.get(id);
      if (was) {
        was.kinds.push(k.kind);
        continue;
      }
      const key = taken.has(event.id) ? `${event.id}@${k.kind}` : event.id;
      taken.add(event.id);
      found.set(id, { key, event: { ...event, label }, labels: [label], kinds: [k.kind], group: { text: "" } });
    }
  const list = [...found.values()];
  for (const o of list) o.group = eventGroup(o.event.id, o.kinds, kinds);
  // Группы незнакомых видов — после известных, в порядке появления
  const seen = [...new Set(list.map((o) => o.group.key ?? o.group.text))];
  return list
    .map((o, i) => ({ o, i }))
    .sort((a, b) => groupPlace(a.o, seen) - groupPlace(b.o, seen) || eventPlace(a.o) - eventPlace(b.o) || a.i - b.i)
    .map((x) => x.o);
}

/** Вид, у которого этого события нет: система такое правило не примет */
export const strayKind = (options: readonly EventOption[], { event, kinds }: Pick<RuleTrigger, "event" | "kinds">) =>
  kinds?.find((k) => !options.some((o) => o.event.id === event && o.kinds.includes(k)));
/**
 * Событие правила. Под его код и виды подходят несколько пунктов — одно событие со всеми их именами, без пункта.
 * Есть вид без этого события — тоже без пункта: событие выбирают заново.
 */
export function eventOf(
  options: readonly EventOption[],
  { event, kinds }: Pick<RuleTrigger, "event" | "kinds">,
): EventOption | undefined {
  const all = options.filter((o) => o.event.id === event);
  const own = all.filter((o) => kinds?.some((k) => o.kinds.includes(k)));
  const fit = own.length ? own : all;
  const [first] = fit;
  if (!first || (fit.length === 1 && !kinds?.some((k) => !own.some((o) => o.kinds.includes(k))))) return first;
  return { ...first, key: "", labels: fit.flatMap((o) => o.labels), kinds: fit.flatMap((o) => o.kinds) };
}
/** «Конвейер: сбой, Агент: сбой» */
export const eventName = (o: EventOption, text: (label: Text) => string) => o.labels.map(text).join(", ");

const isCamera = (kinds: Kinds, kind: string) => kinds.get(kind)?.implements?.includes("vms.camera/1") === true;
/** Код шага в словаре: «Выключить камеру», а если команда есть и у других видов — «…Any», «Выключить устройство» */
export const stepCode = (kinds: Kinds, id: string): string =>
  STEPS[id]?.anyKind &&
  [...kinds.values()].some((k) => !isCamera(kinds, k.kind) && k.actions?.some((a) => a.id === id && a.ruleAction))
    ? `${id}Any`
    : id;

/** Команды видов: сначала те, что консоль знает, в её порядке. */
export function actionOptions(kinds: Kinds): ActionOption[] {
  const found = new Map<string, ActionOption>();
  for (const k of kinds.values())
    for (const a of k.actions ?? []) {
      if (!a.ruleAction || a.direct) continue;
      const was = found.get(a.id);
      if (!was) found.set(a.id, { id: a.id, labels: [a.label], kinds: [k.kind], group: k.label });
      else {
        was.kinds.push(k.kind);
        if (!was.labels.some((l) => l.text === a.label.text)) was.labels.push(a.label);
      }
    }
  for (const o of found.values()) {
    const known = STEPS[o.id];
    if (!known) continue;
    o.group = { key: `rules.stepg.${known.group}`, text: known.group };
    o.labels = [{ key: `rules.step.${stepCode(kinds, o.id)}`, text: o.id }];
    // У других видов команда с тем же кодом — своя, кроме тех, что у всех одинаковы (anyKind)
    if (known.group === "camera" && !known.anyKind) o.kinds = o.kinds.filter((k) => isCamera(kinds, k));
  }
  return [...found.values()];
}

const actionsOf = (kinds: Kinds, id: string, kind: string | undefined): ActionDescriptor[] =>
  [...kinds.values()]
    .filter((k) => kind === undefined || k.kind === kind)
    .flatMap((k) => k.actions?.filter((a) => a.id === id && a.ruleAction) ?? []);

/** Поля команды: у вида цели, а пока цель не одна — всех видов с этой командой. */
export function actionFields(
  kinds: Kinds,
  id: string,
  kind: string | undefined,
  values: Readonly<Record<string, unknown>>,
): { fields: Entry[]; required: string[] } {
  const own = actionsOf(kinds, id, kind);
  const all = own.length ? own : actionsOf(kinds, id, undefined);
  const fields = new Map<string, Entry>();
  const required = new Set<string>();
  for (const a of all) {
    const schema = solve(asFields(a.params), values);
    for (const e of entries(schema)) if (!fields.has(e[0])) fields.set(e[0], e);
    for (const name of schema.required ?? []) required.add(name);
  }
  return { fields: [...fields.values()], required: [...required] };
}

/** Подстановки, которые есть в любом тексте правила */
export const MAIN_VARS = /^(камера|устройство|событие|время|правило)$/;

type SystemAction = Reference["ruleActions"][number];
export const systemKey = (a: { source: string; action: string }) => `${a.source}.${a.action}`;

/** С чего начинают новое событие и новый шаг, пока не выбрали другое */
const FIRST = { event: "motion", action: "record" };
export const firstEvent = (options: readonly EventOption[]) =>
  options.find((o) => o.event.id === FIRST.event) ?? options[0];

export const newTrigger = (o: EventOption): RuleTrigger => ({
  source: "unit",
  kinds: o.kinds,
  event: o.event.id,
  target: null,
  match: {},
});
/** Команда нового шага. Запись в правиле по событию — сразу над устройством события, остальным устройство выбирают. */
export function newUnitStep(o: ActionOption, triggers: readonly RuleTrigger[], kinds: Kinds): UnitStep {
  const start = { type: "unitAction", action: o.id } as const;
  if (o.id !== FIRST.action) return { ...start, target: null, params: startOf(kinds, o.id) ?? defaults(kinds, o.id) };
  const fits = triggers.some((t) => t.kinds?.some((k) => o.kinds.includes(k)));
  return { ...start, target: fits ? FROM_EVENT : null, params: recordParams(triggers, kinds) };
}
/** С чем начинает новый шаг таблица. Необязательное поле, которого система не объявила, не уходит: она его отклонит. */
function startOf(kinds: Kinds, id: string): Record<string, unknown> | undefined {
  const step = STEPS[id];
  if (!step?.start) return undefined;
  const declared = new Set(actionFields(kinds, id, undefined, step.start).fields.map(([name]) => name));
  const spare = new Set(step.fields.filter((f) => f.optional && !declared.has(f.id)).map((f) => f.id));
  return Object.fromEntries(Object.entries(step.start).filter(([name]) => !spare.has(name)));
}
/** Значения, с которыми команду объявила система. */
const defaults = (kinds: Kinds, id: string) =>
  Object.fromEntries(
    actionFields(kinds, id, undefined, {}).fields.flatMap(([name, p]) => {
      // Видеостена — сразу первый монитор: его и показывает список
      const value = name === "monitorId" ? p.enum?.[0] : p.default;
      return value === undefined || p.readOnly || (STEPS[id] && name !== "monitorId") ? [] : [[name, value]];
    }),
  );
/** Пока идёт событие; событие без конца — десять минут. */
function recordParams(triggers: readonly RuleTrigger[], kinds: Kinds): Record<string, unknown> {
  const events = eventOptions(kinds);
  return triggers.some((t) => eventOf(events, t)?.event.ends)
    ? recordWhile(kinds, 0)
    : { duration: "min", minutes: 10 };
}

/** Запись «пока идёт событие» и afterSec после него — если система её объявила; иначе — на минуты. */
export function recordWhile(kinds: Kinds, afterSec: number, minutes = 10): Record<string, unknown> {
  const p = { duration: "event", afterSec };
  return paramsFit(kinds, "record", p) ? p : { duration: "min", minutes };
}
export const firstStep = <T extends { id: string }>(options: readonly T[]) =>
  options.find((o) => o.id === `u:${FIRST.action}`) ?? options[0];
export function newSystemStep(a: SystemAction): RuleAction {
  const source = a.source as "client" | "ntf" | "net" | "rule";
  return { source, action: a.action, ...STEPS[systemKey(a)]?.start };
}

interface Ask {
  text: string;
  /** Охрана и старший охраны */
  roles: readonly (string | undefined)[];
}
export function newControl(
  control: string,
  trigger: RuleTrigger,
  checks: Reference["ruleChecks"],
  ask: Ask,
  /** Система знает ветки «Дождаться конца предыдущего шага», и для них здесь есть место */
  afterBranches = false,
): ControlStep | null {
  switch (control) {
    case "wait":
      return { control, sec: 10 };
    case "waitEvent":
      return { control, event: trigger, sec: 30, yes: [], no: [] };
    case "ask":
      return { control, text: ask.text, roleId: ask.roles[0] ?? null, sec: 60, default: "no", yes: [], no: [] };
    case "escalate":
      return {
        control,
        levels: [
          { roleId: ask.roles[0] ?? null, via: "client", waitMin: 5 },
          { roleId: ask.roles[1] ?? null, via: "tg", waitMin: 10 },
        ],
        stop: "ack",
      };
    case "check": {
      const first = checks[0];
      if (!first) return null;
      return { control, what: first.what, target: FROM_EVENT, ...(first.depth && { depthSec: 120 }), yes: [], no: [] };
    }
    case "after":
      return { control, sec: 60, ...(afterBranches && { yes: [], no: [] }) };
    case "abort":
      return { control };
    default:
      return null;
  }
}

/** Виды, у которых есть нужные профили; профилей нет — любые. */
export function kindsWith(kinds: Kinds, profiles: readonly string[] | undefined): string[] | null {
  if (!profiles) return null;
  return [...kinds.values()].filter((k) => k.implements?.some((p) => profiles.includes(p))).map((k) => k.kind);
}
