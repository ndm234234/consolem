import { useIntl, type PrimitiveType } from "react-intl";
import { useWord } from "../../core/i18n/useWord";
import { isRecord } from "../../core/draft/draft";
import type {
  RuleCondition,
  RuleContent,
  RuleFire,
  RuleFireChecksItem,
  RuleFireStepsItem,
  RuleMessage,
  RuleTrigger,
  Unit,
} from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { wallDate } from "../../core/zone";

type Dow = 1 | 2 | 3 | 4 | 5 | 6 | 7;
import { useTill } from "./idle";
import { useTimeCondition } from "./useTimeCondition";
import { useIssueText, type RuleWords } from "./words";

type Params = Readonly<Record<string, unknown>>;

const asTrigger = (v: unknown): RuleTrigger | null =>
  isRecord(v) && typeof (v["event"] ?? v["kind"]) === "string"
    ? ({ source: "unit", target: null, match: {}, event: v["kind"], ...v } as RuleTrigger)
    : null;
const asCondition = (v: unknown): RuleCondition | null =>
  isRecord(v) && typeof v["kind"] === "string" ? (v as unknown as RuleCondition) : null;
const isCheck = (v: unknown): v is RuleFireChecksItem => isRecord(v) && typeof v["code"] === "string";
/** Условие режима: консоль его больше не показывает */
export const isModeCheck = (c: RuleFireChecksItem) =>
  c.code === "cond" && asCondition((c.params as Params)["condition"])?.kind === "mode";

/** Удалённое устройство шага: объекта на сервере нет, имя — в самой записи */
export const goneName = (s: RuleFireStepsItem): string => {
  const name = s.reason?.code === "target.gone" ? s.reason.params["name"] : undefined;
  return typeof name === "string" ? name : "";
};
/** Объекты, которые называет трасса: их имён в правиле может не быть. */
export function traceUnits(fires: readonly RuleFire[]): string[] {
  const ids = fires.flatMap((f) => [
    ...f.sourceDeviceIds,
    ...f.events.flatMap((e) => e.deviceId ?? []),
    ...f.steps.flatMap((s) => [s.deviceId, ...idsOf(s.reason?.params), ...idsOf(s.note?.params)]),
    ...f.checks.flatMap((c) => [...idsOf(c.params), ...idsOf(c.reason?.params)]),
  ]);
  return [...new Set(ids.filter((x) => x !== null))].sort();
}
function idsOf(p: Params | undefined): string[] {
  const items = Array.isArray(p?.["items"]) ? (p["items"] as unknown[]) : [];
  return [p, ...items].flatMap((x) =>
    typeof x === "string"
      ? [x]
      : isRecord(x)
        ? ["deviceId", "viaId"].flatMap((k) => (typeof x[k] === "string" ? [x[k]] : []))
        : [],
  );
}

/** Трасса запуска словами: сервер шлёт коды и параметры. Текст кода — в словаре «rules.trace.…». */
export function useTraceText(
  words: RuleWords,
  units: ReadonlyMap<string, Pick<Unit, "name" | "kind">>,
  content?: RuleContent,
) {
  const unitName = (uid: string) => units.get(uid)?.name ?? words.unit(uid);
  const t = useT();
  const word = useWord();
  const intl = useIntl();
  const issueText = useIssueText();
  const text = useText();
  const { kinds } = useSystem();
  const till = useTill();
  const time = useTimeCondition(words);

  // Параметр кода → слово: имя объекта, правила, роли, время
  const say = (name: string, v: unknown): PrimitiveType => {
    if (v === null || v === undefined) return "";
    if (typeof v === "boolean") return v ? "yes" : "no";
    if (typeof v === "number") return v;
    if (name === "trigger" || name === "event") return eventWord(v);
    if (name === "condition") return conditionWord(v);
    if (name === "target") return "";
    if (name === "check") return isCheck(v) ? check(v) : "";
    if (Array.isArray(v))
      return v
        .map((x) => String(say(name === "roleIds" ? "roleId" : "item", x)))
        .join(name === "roleIds" ? " → " : ", ");
    if (isRecord(v)) return itemWord(v);
    if (typeof v !== "string") return "";
    if (name === "deviceId" || name === "viaId" || name === "item") return unitName(v);
    if (name === "ruleId") return words.rule(v);
    if (name === "roleId") return words.role(v);
    if (name === "what") return word(`rules.check.${v}`, v);
    if (name === "at") return intl.formatTime(v, { timeStyle: "medium" });
    // Как «приглушено до» в списке правил и в старой: сегодня — только время, иначе «12.12 10:00»
    if (name === "until") return till(v);
    return v;
  };
  const eventWord = (v: unknown) => {
    const trigger = asTrigger(v);
    if (!trigger) return "";
    return trigger.target ? words.trigger(trigger) : words.event(trigger);
  };
  // Чего окончание ждёт запись, как в старой: «сигнала на входе», «движения»; другое событие — его имя
  const endsOf = (v: unknown): string => {
    const kind = asTrigger(v)?.event;
    const own = kind ? [...kinds.values()].flatMap((k) => k.events ?? []).find((e) => e.id === kind) : undefined;
    const other = t("rules.endsOf.other");
    return kind ? word(`rules.endsOf.${kind}`, own ? text(own.label).toLowerCase() || other : other) : other;
  };
  const conditionWord = (v: unknown) => {
    const c = asCondition(v);
    return c ? words.condition(c) : "";
  };
  // Чего не хватило объекту условия: «Камера 1: снята с охраны»
  const itemWord = (x: Params) => {
    const code = typeof x["code"] === "string" ? x["code"] : "";
    const name = String(say("deviceId", x[code === "offline" ? "viaId" : "deviceId"]));
    return t("rules.trace.item", { name, why: word(`rules.trace.item.${code}`, code) });
  };
  const phrase = (code: string, params: Params): string => {
    const values: Record<string, PrimitiveType> = {};
    for (const [name, v] of Object.entries(params)) values[name] = say(name, v);
    if (code === "branch")
      values["branch"] = word(`rules.branch.${String(values["control"])}.${String(values["branch"])}`, "");
    if (code === "record.untilEnd") values["what"] = endsOf(params["trigger"]);
    return word(`rules.trace.${code}`, word(`rules.issue.${code}`, code), {
      more: 0,
      n: 0,
      name: "",
      reason: "",
      by: "",
      deviceId: t("rules.trace.noDevice"),
      ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "")),
      items: values["items"] ?? "",
      text: values["text"] ?? "",
    });
  };
  // Шаг ждёт одно из событий: «Движение» или «Вход замкнут»
  const waited = ({ event, more, noLimit }: Params) => {
    const all = [event, ...(Array.isArray(more) ? more : []).map((x: unknown) => (isRecord(x) ? x["event"] : null))];
    const names = all.map((x) => t("rules.ctl.quoted", { name: eventWord(x) })).join(` ${t("rules.sum.or")} `);
    return t(noLimit === true ? "rules.trace.waitNoLimit" : "rules.trace.waitFor", { names });
  };
  const message = (m: RuleMessage | null): string => {
    if (!m) return "";
    if (m.code === "ctl.waitEvent") return waited(m.params);
    if (m.code === "ctl.after" && m.params["noLimit"] === true) return t("rules.ctl.afterNoLimit");
    if (m.code === "chain.invalid") return issueText(m.code);
    // «сейчас ср 08:28 — вне расписания»: день и время в поясе системы, как в старой консоли
    if (m.code === "cond.time" && typeof m.params["at"] === "string") {
      const at = wallDate(Date.parse(m.params["at"]));
      const hm = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
      return t("rules.trace.cond.time", { at: `${t(`rules.dow.${(at.getDay() || 7) as Dow}`)} ${hm}` });
    }
    return phrase(m.code, m.params);
  };
  const check = (c: RuleFireChecksItem): string => {
    if (isModeCheck(c)) return t("rules.trace.modeOff");
    const condition = asCondition(c.params["condition"]);
    // Пришедшее событие — без своего устройства: устройство названо после точки
    const trigger = asTrigger(c.params["trigger"]);
    if (c.code === "event.came" && trigger) {
      const uid = typeof c.params["deviceId"] === "string" ? c.params["deviceId"] : null;
      return t("rules.trace.check.event.came", {
        trigger: event({ ...trigger, deviceId: uid }),
        deviceId: uid ? unitName(uid) : t("rules.trace.noDevice"),
      });
    }
    if (c.code === "cond" && condition?.kind === "time")
      return t("rules.trace.check.time", { x: time(condition.scheduleId) });
    return phrase(`check.${c.code}`, c.params);
  };
  const step = (s: RuleFireStepsItem): string =>
    [
      s.action ? words.stepBare(s.action, undefined, content) : message(s.label) || "—",
      s.deviceId && unitName(s.deviceId),
    ]
      .filter(Boolean)
      .join(" · ");
  /** Шаг без устройства: оно рядом ссылкой */
  const bare = (s: RuleFireStepsItem, fill: (text: string) => string): string =>
    s.action ? words.stepBare(s.action, fill, content) : fill(message(s.label) || "—");
  /** Событие — именем своего вида: «Агент: сбой», а не «Конвейер: сбой» с тем же кодом */
  const event = (e: Pick<RuleTrigger, "event" | "kinds" | "match"> & { deviceId: string | null }): string => {
    const kind = e.deviceId && units.get(e.deviceId)?.kind;
    return words.event(kind ? { ...e, kinds: [kind] } : e);
  };
  const eventsOf = (f: RuleFire): string =>
    f.events.map((e) => [event(e), e.deviceId && unitName(e.deviceId)].filter(Boolean).join(" · ")).join(" + ");
  const started = (f: RuleFire): string => {
    const events = eventsOf(f);
    const by = t(`rules.by.${f.by}`);
    return f.by === "event" && events ? events : [by, events].filter(Boolean).join(": ");
  };
  return { message, check, step, bare, started, event, eventsOf };
}
export type TraceText = ReturnType<typeof useTraceText>;
