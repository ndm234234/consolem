import { useState } from "react";
import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { containsOf, phraseOf, wordsOf } from "../../../form/rules/contains";
import type { EventField } from "../eventFields";
import { asFields } from "../../../form/schema";
import { eventOf } from "../catalog";
import { plain, withMatch } from "../model";
import { useReference } from "../queries";
import type { RuleWords } from "../words";
import { CommitInput, NumberField } from "./EventField";
import { MatchJson } from "./MatchJson";
import { useWatchedUnits } from "./useWatched";
import { eventNameOf, phaseText, stateText, mergedTemplates, templatesOf, type Param, type Template } from "./unitSpec";
import { systemsFor, withTemplate } from "./unitMatch";
import { useAcsSystems } from "./useTemplates";
import "./unit.css";

type Match = RuleTrigger["match"];
interface Props {
  trigger: RuleTrigger;
  words: RuleWords;
  onChange: (trigger: RuleTrigger) => void;
}
/**
 * Поля события «Единица СКУД» (прототип 177, F265): шаблон, событие, фаза, состояние и детали шаблона.
 * Остальное — JSON, как у других событий.
 */
export function UnitEventFields({ trigger, words, onChange }: Props) {
  const t = useT();
  const { match } = trigger;
  const systems = useAcsSystems();
  const known = mergedTemplates(systems);
  // Цель — система: её шаблоны; цели нет или это не система — шаблоны всех систем
  const scope = systemsFor(systems, trigger.target);
  const offers = mergedTemplates(scope);
  const model = typeof match["model"] === "string" ? match["model"] : "";
  const current = offers.get(model);
  // Один шаблон у двух систем — правило слышит обе: подпись называет каждую
  const nameOf = (x: Template) =>
    scope.length > 1
      ? t("rules.unit.templateOf", {
          name: x.name,
          system: scope
            .filter((u) => templatesOf(u.properties["unitOptions"]).some((o) => o.model === x.model))
            .map((u) => u.name)
            .join(", "),
        })
      : x.name;
  const wordList = current ? current.events : [...new Set([...offers.values()].flatMap((x) => x.events))];

  // Фазы и состояния — из схемы события: чего система не объявила, того нет в списке
  const declared = asFields(eventOf(words.events, trigger)?.event.params ?? {}).properties ?? {};
  const phases = (declared["phase"]?.enum ?? []).map(String);
  const states = (declared["state"]?.enum ?? []).map(String);
  // Поля, которого система не объявила, форма не предлагает; уже заданное показывает
  const has = (name: string) => name in declared || match[name] !== undefined;
  const set = (name: string, value: unknown) => onChange({ ...trigger, match: withMatch(match, name, value) });
  // Отметка системы охватывает все её объекты: правило называет, сколько их слышит
  const { systems: watchedSystems, ready } = useWatchedUnits({ triggers: [trigger] }, words);
  const pickTemplate = (next: string) => onChange({ ...trigger, match: withTemplate(match, next, offers, known) });
  const hidden = ["model", "word", "phase", "state", ...(current?.eventParams.map((p) => p.key) ?? [])];
  return (
    <>
      {has("model") && (
        <Choice
          label={t("rules.unit.template")}
          any={t("rules.unit.anyTemplate")}
          value={model}
          options={[...offers.values()].map((x): [string, string] => [x.model, nameOf(x)])}
          outside={known.get(model)?.name}
          onChange={pickTemplate}
        />
      )}
      <Choice
        label={t("rules.unit.word")}
        any={t("rules.unit.anyWord")}
        value={plain(match["word"])}
        options={wordList.map((w): [string, string] => [
          w,
          eventNameOf(current ?? [...offers.values()].find((x) => x.eventNames[w]), w),
        ])}
        onChange={(v) => set("word", v || undefined)}
      />
      {has("phase") && (
        <Choice
          label={t("rules.unit.phase")}
          any={t("rules.unit.anyPhase")}
          value={plain(match["phase"])}
          options={phases.map((p): [string, string] => [p, t("rules.unit.sumPhase", { name: phaseText(t, p) })])}
          onChange={(v) => set("phase", v || undefined)}
        />
      )}
      {has("state") && (
        <Choice
          label={t("rules.unit.state")}
          any={t("rules.unit.anyState")}
          value={plain(match["state"])}
          options={states.map((s): [string, string] => [s, t("rules.unit.sumState", { name: stateText(t, s) })])}
          onChange={(v) => set("state", v || undefined)}
        />
      )}
      {current?.eventParams.map((p) => (
        <Detail
          // Другой шаблон — другие поля: их состояние начинается заново
          key={`${current.model}/${p.key}`}
          param={p}
          match={match}
          words={words}
          onChange={(v) => set(p.key, v)}
        />
      ))}
      {!current && has("model") && [...offers.values()].some((x) => x.eventParams.length > 0) && (
        <div className="sub rl-cond-sub">{t("rules.unit.pickTemplate")}</div>
      )}
      {/* Пока единицы не прочитаны все, числа нет: неполное число — неверное */}
      {ready &&
        watchedSystems.map((x) => (
          <div key={x.uid} className="sub rl-cond-sub">
            {current
              ? t("rules.unit.watchSystemModel", { name: x.name, model: current.name, n: x.count })
              : t("rules.unit.watchSystem", { name: x.name, n: x.count })}
          </div>
        ))}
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

interface ChoiceProps {
  label: string;
  /** Подпись пустого значения: «Любой шаблон» */
  any: string;
  value: string;
  options: readonly (readonly [id: string, label: string])[];
  /** Имя значения, которого нет в списке: шаблон другой системы */
  outside?: string | undefined;
  onChange: (value: string) => void;
}
/** Список с пустым значением «любой». Значения вне списка (другая система) остаются видны. */
function Choice({ label, any, value, options, outside, onChange }: ChoiceProps) {
  const isOutside = value !== "" && !options.some(([id]) => id === value);
  return (
    <div className="rl-f">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{any}</option>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
        {isOutside && <option value={value}>{outside ?? value}</option>}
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
