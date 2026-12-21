import { useIntl } from "react-intl";
import type { RuleTrigger } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { containsOf, phraseOf } from "../../form/rules/contains";
import { unitLabel } from "../../form/useValueText";
import { eventName, eventOf, type EventOption } from "./catalog";
import { eventFields, isLeave, isSet, rangeError, rangeOf, type EventField } from "./eventFields";
import { plain } from "./model";
import { useReference } from "./queries";
import { eventNameOf, phaseText, stateText, type Param } from "./editor/unitSpec";
import { useTemplates } from "./editor/useTemplates";
import type { useNamed } from "./words";

type Match = RuleTrigger["match"];
interface Tools {
  events: readonly EventOption[];
  named: ReturnType<typeof useNamed>;
  unit: (uid: string) => string;
  schedule: (id: string) => string;
  /** Имена общих и встроенных расписаний: по ним ищут событие расписания */
  schedules: readonly string[];
}
/** Поля события словами. */
export function useEventWords({ events, named, unit, schedule, schedules }: Tools) {
  const t = useT();
  const text = useText();
  const { messages } = useIntl();
  const features = useReference()?.ruleFeatures ?? [];
  // Шаблоны систем СКУД: в сводке события — подпись шаблона, а не его код (прототип 177, F265)
  const templates = useTemplates();

  const label = (f: EventField) => text(named(f.name, f.schema)["x-label"]);
  const measure = (f: EventField) => {
    const own = f.schema["x-ui-unit"] ?? (f.load ? "%" : "");
    return own && unitLabel(messages, own);
  };
  /** «Возраст, лет» */
  const labelUnit = (f: EventField) => [label(f), measure(f)].filter(Boolean).join(", ");
  /** Значение списком: «мужской»; у «да» и «нет» без подписи — «Лицо живое: да» */
  const option = (f: EventField, v: unknown): string => {
    const own = named(f.name, f.schema)["x-enum-labels"]?.[plain(v)];
    if (own) return text(own);
    return f.type === "bool" ? t("rules.mf.option", { label: label(f), value: yesNo(v) }) : plain(v);
  };
  const yesNo = (v: unknown) => t(v === true ? "common.yes" : "common.no");

  const error = (f: EventField, match: Match): string => {
    // «{ }»: слов нет — правило не сработает никогда
    if (f.type === "contains" && containsOf(match[f.name])?.length === 0) return t("rules.mf.containsEmpty");
    const code = rangeError(f, match);
    return code ? t(`rules.mf.err.${code}`, { min: f.schema.minimum ?? "", max: f.schema.maximum ?? "" }) : "";
  };
  const canLeave = features.includes("matchOutside");
  const hasRange = (m: Match) => Object.values(m).some((v) => isRecord(v) && ("min" in v || "max" in v));
  /** Что не так с полями события */
  const problem = (x: Pick<RuleTrigger, "event" | "kinds" | "match">): string => {
    const o = eventOf(events, x);
    if (!features.includes("matchRange") && hasRange(x.match)) return t("rules.mf.noRange");
    if (!canLeave && Object.values(x.match).some((v) => isRecord(v) && "outside" in v)) return t("rules.mf.noOutside");
    if (!features.includes("matchText") && Object.values(x.match).some((v) => containsOf(v) !== null))
      return t("rules.mf.noText");
    const bad = eventFields(o, x.match).map((f) => error(f, x.match));
    const first = bad.find((e) => e !== "");
    return first && o ? t("rules.mf.bad", { name: eventName(o, text), error: first }) : "";
  };

  const numbers = (f: EventField, v: unknown): string => {
    const { min, max, outside } = rangeOf(v);
    const field = label(f).toLowerCase();
    const unitWord = measure(f);
    if (f.load && typeof v === "number") return `${v} %`;
    if (typeof v === "number") return [field, v, unitWord].filter(isSet).join(" ");
    const which = min === undefined ? "max" : max === undefined ? "min" : "both";
    const values = { field, min: min ?? 0, max: max ?? 0 };
    if (f.load) return t(`rules.mf.${outside ? "out" : "in"}.${which}`, values);
    return [t(`rules.mf.range.${which}`, values), unitWord].filter(Boolean).join(" ");
  };
  const phrase = (f: EventField, v: unknown): string => {
    const field = label(f);
    const words = containsOf(v);
    if (words !== null) return t("rules.mf.contains", { field: field.toLowerCase(), words: phraseOf(words) }).trim();
    const own = named(f.name, f.schema)["x-enum-labels"]?.[plain(v)];
    // Поле по схеме называет себя: «архив «Хранилище — Офис»»
    if (f.schema["x-ref"] && !f.plain) return t("rules.mf.ref", { field: field.toLowerCase(), name: unit(plain(v)) });
    if (f.schema["x-ref"]) return unit(plain(v));
    if (own) return text(own);
    if (f.type === "bool") return t("rules.mf.option", { label: field.toLowerCase(), value: yesNo(v) });
    if (f.type === "num" || f.type === "range") return numbers(f, v);
    if (f.type === "sched") return t("rules.mf.schedule", { field: field.toLowerCase(), name: schedule(plain(v)) });
    if (f.type === "text") return `${field.toLowerCase()} ${plain(v)}`;
    return f.name === "word" ? plain(v) : plain(v) && `${field} ${plain(v)}`;
  };
  /** Событие «Единица СКУД»: шаблон, событие, фаза, состояние и детали шаблона — каждое своей фразой (прототип 177, F265) */
  const unitMatched = (match: Match): string => {
    const template = templates.get(plain(match["model"]));
    // Шаблон не выбран: подпись слова берём у первого шаблона, который её объявил
    const namer = template ?? [...templates.values()].find((x) => x.eventNames[plain(match["word"])]);
    const detail = (p: Param, v: unknown): string => {
      const words = containsOf(v);
      if (words !== null) return t("rules.unit.sumContains", { name: p.name, words: phraseOf(words) });
      if (isRecord(v)) {
        const { min, max } = rangeOf(v);
        if (min !== undefined && max !== undefined) return t("rules.unit.sumBoth", { name: p.name, min, max });
        if (min !== undefined) return t("rules.unit.sumMin", { name: p.name, min });
        if (max !== undefined) return t("rules.unit.sumMax", { name: p.name, max });
      }
      return t("rules.unit.sumParam", { name: p.name, value: plain(v) });
    };
    const parts = [
      template && t("rules.unit.sumTemplate", { name: template.name }),
      isSet(match["word"]) && eventNameOf(namer, plain(match["word"])),
      isSet(match["phase"]) && t("rules.unit.sumPhase", { name: phaseText(t, plain(match["phase"])) }),
      isSet(match["state"]) && t("rules.unit.sumState", { name: stateText(t, plain(match["state"])) }),
      ...(template?.eventParams ?? []).flatMap((p) => (isSet(match[p.key]) ? [detail(p, match[p.key])] : [])),
    ];
    return parts.filter((x): x is string => typeof x === "string" && x !== "").join(", ");
  };
  /** Уточнения события */
  const matched = (x: Pick<RuleTrigger, "event" | "kinds" | "match">): string => {
    if (x.event === "unit") return unitMatched(x.match);
    const set = eventFields(eventOf(events, x), x.match).filter((f) => isSet(x.match[f.name]));
    // Порог нагрузки сам говорит направление
    const load = set.some((f) => f.load);
    return (
      set
        .filter((f) => !(load && f.name === "trend"))
        .map((f) => ({ f, text: phrase(f, x.match[f.name]) }))
        .filter(({ text: said }) => said)
        // «начало, расписание «Ночь»»
        .map(({ f, text: said }, i) => `${i ? (f.type === "sched" ? ", " : " ") : ""}${said}`)
        .join("")
    );
  };
  /** Что ещё найдёт событие в списке: значения его полей */
  const find = (o: EventOption): string => {
    // «Единица СКУД»: шаблоны, подписи их событий и деталей, слова для поиска («дверь», «карта», «тег», «OPC»)
    if (o.event.id === "unit")
      return [
        ...new Set(
          [
            ...t("rules.unit.findEvent").split("|"),
            ...[...templates.values()].flatMap((x) => [
              x.name,
              ...Object.values(x.eventNames),
              ...x.eventParams.map((p) => p.name),
            ]),
          ].filter((w) => w.length > 1),
        ),
      ].join("|");
    const fields = eventFields(o, {});
    const names = fields.some((f) => f.type === "sched") ? schedules : [];
    const listed = o.event.id === "other" ? [] : fields.filter((f) => f.type === "enum");
    const words = listed.flatMap((f) => Object.values(named(f.name, f.schema)["x-enum-labels"] ?? {}).map(text));
    return [...new Set([...words, ...names].filter((w) => w.length > 1))].join("|");
  };
  return {
    label,
    labelUnit,
    option,
    error,
    problem,
    matched,
    find,
    /** Порог нагрузки «вне диапазона» система не понимает */
    noLeave: (f: EventField, match: Match) => isLeave(f, match) && !canLeave,
  };
}
export type EventWords = ReturnType<typeof useEventWords>;
