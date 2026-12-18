import { useState } from "react";
import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { containsOf, phraseOf, wordsOf } from "../../../form/rules/contains";
import type { EventField } from "../eventFields";
import { asFields } from "../../../form/schema";
import { eventOf } from "../catalog";
import { plain, withMatch } from "../model";
import { useReference } from "../queries";
import { useUnitsOf } from "../useUnitsOf";
import type { RuleWords } from "../words";
import { CommitInput, NumberField } from "./EventField";
import { MatchJson } from "./MatchJson";
import { templatesOf, type Param, type Template } from "./unitSpec";
import "./unit.css";

type Match = RuleTrigger["match"];
interface Props {
  trigger: RuleTrigger;
  words: RuleWords;
  onChange: (trigger: RuleTrigger) => void;
}
interface Offer {
  template: Template;
  /** Система, чей это шаблон */
  system: string;
}

/**
 * Поля события «Единица СКУД» (прототип 177, F265): шаблон, событие, фаза, состояние и детали шаблона.
 * Остальное — JSON, как у других событий.
 */
export function UnitEventFields({ trigger, words, onChange }: Props) {
  const t = useT();
  const { match } = trigger;
  const { units: systems } = useUnitsOf({ kinds: ["acfa"] });
  // Цель — система: её шаблоны; цели нет или это не система — шаблоны всех систем
  const chosen = new Set(trigger.target?.include.flatMap((i) => (i.area === undefined ? [i.uid] : [])));
  const scope = systems.some((u) => chosen.has(u.uid)) ? systems.filter((u) => chosen.has(u.uid)) : systems;
  const offers = scope
    .flatMap((s) => templatesOf(s.properties["unitOptions"]).map((template): Offer => ({ template, system: s.name })))
    .filter((o, i, all) => all.findIndex((x) => x.template.model === o.template.model) === i);
  const model = typeof match["model"] === "string" ? match["model"] : "";
  const current = offers.find((o) => o.template.model === model)?.template;
  const nameOf = (o: Offer) =>
    scope.length > 1 ? t("rules.unit.templateOf", { name: o.template.name, system: o.system }) : o.template.name;
  const wordList = current ? current.events : [...new Set(offers.flatMap((o) => o.template.events))];

  // Фазы и состояния — из схемы события: чего система не объявила, того нет в списке
  const declared = asFields(eventOf(words.events, trigger)?.event.params ?? {}).properties ?? {};
  const phases = (declared["phase"]?.enum ?? []).map(String);
  const states = (declared["state"]?.enum ?? []).map(String);
  const set = (name: string, value: unknown) => onChange({ ...trigger, match: withMatch(match, name, value) });
  const pickTemplate = (next: string) => {
    const fresh = offers.find((o) => o.template.model === next)?.template;
    const kept = new Set(fresh?.eventParams.map((p) => p.key));
    // Деталей и слова, которых у нового шаблона нет, в правиле не остаётся
    const gone = [
      ...(current?.eventParams.map((p) => p.key) ?? []).filter((k) => !kept.has(k)),
      ...(fresh && typeof match["word"] === "string" && !fresh.events.includes(match["word"]) ? ["word"] : []),
    ];
    const cleared = gone.reduce((m, k) => withMatch(m, k, undefined), match);
    onChange({ ...trigger, match: withMatch(cleared, "model", next || undefined) });
  };
  const hidden = ["model", "word", "phase", "state", ...(current?.eventParams.map((p) => p.key) ?? [])];
  return (
    <>
      <Choice
        label={t("rules.unit.template")}
        any={t("rules.unit.anyTemplate")}
        value={model}
        options={offers.map((o): [string, string] => [o.template.model, nameOf(o)])}
        onChange={pickTemplate}
      />
      <Choice
        label={t("rules.unit.word")}
        any={t("rules.unit.anyWord")}
        value={plain(match["word"])}
        options={wordList.map((w): [string, string] => [w, w])}
        onChange={(v) => set("word", v || undefined)}
      />
      <Choice
        label={t("rules.unit.phase")}
        any={t("rules.unit.anyPhase")}
        value={plain(match["phase"])}
        options={phases.map((p): [string, string] => [p, phaseText(t, p)])}
        onChange={(v) => set("phase", v || undefined)}
      />
      <Choice
        label={t("rules.unit.state")}
        any={t("rules.unit.anyState")}
        value={plain(match["state"])}
        options={states.map((s): [string, string] => [s, stateText(t, s)])}
        onChange={(v) => set("state", v || undefined)}
      />
      {current ? (
        current.eventParams.map((p) => (
          <Detail
            // Другой шаблон — другие поля: их состояние начинается заново
            key={`${current.model}/${p.key}`}
            param={p}
            match={match}
            words={words}
            onChange={(v) => set(p.key, v)}
          />
        ))
      ) : (
        <div className="sub rl-cond-sub">{t("rules.unit.pickTemplate")}</div>
      )}
      <MatchJson
        key="unit"
        label={t("rules.matchJson")}
        match={match}
        hidden={hidden}
        onChange={(next) => onChange({ ...trigger, match: next })}
      />
    </>
  );
}

type Say = ReturnType<typeof useT>;
/** Подпись значения из схемы; значения, которых нет в словаре, показаны как есть. */
function phaseText(t: Say, v: string): string {
  switch (v) {
    case "momentary":
      return t("rules.unit.phase.momentary");
    case "began":
      return t("rules.unit.phase.began");
    case "ended":
      return t("rules.unit.phase.ended");
    case "periodical":
      return t("rules.unit.phase.periodical");
    default:
      return v;
  }
}
function stateText(t: Say, v: string): string {
  switch (v) {
    case "normal":
      return t("rules.unit.state.normal");
    case "warning":
      return t("rules.unit.state.warning");
    case "alarm":
      return t("rules.unit.state.alarm");
    case "failure":
      return t("rules.unit.state.failure");
    default:
      return v;
  }
}

interface ChoiceProps {
  label: string;
  /** Подпись пустого значения: «Любой шаблон» */
  any: string;
  value: string;
  options: readonly (readonly [id: string, label: string])[];
  onChange: (value: string) => void;
}
/** Список с пустым значением «любой». Значения вне списка (другая система) остаются видны. */
function Choice({ label, any, value, options, onChange }: ChoiceProps) {
  const outside = value !== "" && !options.some(([id]) => id === value);
  return (
    <div className="rl-f">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{any}</option>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
        {outside && <option value={value}>{value}</option>}
      </select>
    </div>
  );
}

interface DetailProps {
  param: Param;
  match: Match;
  words: RuleWords;
  onChange: (value: unknown) => void;
}
/** Деталь события шаблона: список, число («от — до») или текст («равно» и «содержит»). */
function Detail({ param, match, words, onChange }: DetailProps) {
  const t = useT();
  const features = useReference()?.ruleFeatures ?? [];
  const { key, name, options, min, max } = param;
  const value = match[key];
  if (options)
    return (
      <div className="rl-f un-detail">
        <span className="rl-lb">{name}</span>
        <select aria-label={name} value={plain(value)} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">{t("rules.unit.anyDetail")}</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>
    );
  if (param.type === "number") {
    const field: EventField = {
      name: key,
      schema: {
        type: "number",
        "x-label": { text: name },
        ...(min !== undefined && { minimum: min }),
        ...(max !== undefined && { maximum: max }),
      },
      type: features.includes("matchRange") ? "range" : "num",
      load: false,
      plain: false,
    };
    return <NumberField field={field} match={match} words={words} onChange={onChange} />;
  }
  return <TextDetail param={param} value={value} contains={features.includes("matchText")} onChange={onChange} />;
}

interface TextProps {
  param: Param;
  value: unknown;
  /** Система понимает «содержит» (matchText) */
  contains: boolean;
  onChange: (value: unknown) => void;
}
/** Текстовая деталь: равно или содержит. Выбранный способ держит само поле: пустое значение его не помнит. */
function TextDetail({ param, value, contains, onChange }: TextProps) {
  const t = useT();
  const words = containsOf(value);
  const [picked, setPicked] = useState<"equals" | "contains" | null>(null);
  const mode = picked ?? (words !== null ? "contains" : "equals");
  const text = words !== null ? phraseOf(words) : plain(value);
  const how = (next: string) => {
    const to = next === "contains" ? "contains" : "equals";
    setPicked(to);
    if (text === "") return;
    onChange(to === "contains" ? { contains: wordsOf(text) } : text);
  };
  return (
    <div className="rl-f un-detail">
      <span className="rl-lb">{param.name}</span>
      {contains && (
        <select
          aria-label={t("rules.unit.how", { name: param.name })}
          value={mode}
          onChange={(e) => how(e.target.value)}
        >
          <option value="equals">{t("rules.unit.equals")}</option>
          <option value="contains">{t("rules.unit.contains")}</option>
        </select>
      )}
      <CommitInput
        type="text"
        aria-label={param.name}
        value={text}
        onCommit={(typed) => {
          if (!typed.trim()) onChange(undefined);
          else onChange(mode === "contains" ? { contains: wordsOf(typed) } : typed);
        }}
      />
    </div>
  );
}
