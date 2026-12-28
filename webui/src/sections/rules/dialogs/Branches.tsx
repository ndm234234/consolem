import { useId } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { hasBranches, isControl, type ControlStep } from "../model";
import { yesNo } from "../waits";
import type { RuleWords } from "../words";

interface Fork {
  /** Путь у сервера: «2», «2.yes.0» */
  path: string;
  /** Номер шага в правиле: «3», «3А.1» */
  num: string;
  step: ControlStep;
}
/** Шаги с исходом. */
function forks(steps: readonly RuleStep[], letter: (b: "yes" | "no") => string, at = "", num0 = ""): Fork[] {
  return steps.flatMap((s, i) => {
    const path = `${at}${i}`;
    const num = `${num0}${i + 1}`;
    if (!isControl(s)) return [];
    if (s.control === "escalate") return [{ path, num, step: s }];
    if (!hasBranches(s)) return [];
    const branches = yesNo(s);
    const inner = branches.flatMap(([b, list]) => forks(list, letter, `${path}.${b}.`, `${num}${letter(b)}.`));
    // Без ограничения времени исход один: выбирать нечего
    return branches.length > 1 ? [{ path, num, step: s }, ...inner] : inner;
  });
}

interface Props {
  steps: readonly RuleStep[];
  words: RuleWords;
  fill: (text: string) => string;
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
}
/** Исход шагов пробного запуска: что ответили, дождались ли события. */
export function Branches({ steps, words, fill, value, onChange }: Props) {
  const t = useT();
  const id = useId();
  const list = forks(steps, (b) => t(`rules.branch.letter.${b}`));
  if (!list.length) return null;
  const outs = (s: ControlStep): [string, string][] => {
    switch (s.control) {
      case "waitEvent":
      case "after":
      case "check":
      case "ask":
        return [
          ["yes", t(`rules.branch.${s.control}.yes`)],
          ["no", t(`rules.branch.${s.control}.no`)],
          ...(s.control === "ask" ? [["none", t("rules.out.none")] as [string, string]] : []),
        ];
      case "escalate":
        return [
          ...s.levels.map((_, i): [string, string] => [`ack:${i + 1}`, t("rules.out.ack", { n: i + 1 })]),
          ["none", t("rules.out.noAck")],
          ...(s.stop === "reset" ? [["reset", t("rules.out.reset")] as [string, string]] : []),
        ];
      default:
        return [];
    }
  };
  return (
    <>
      <div className="rl-h">{t("rules.testBranches")}</div>
      <div className="g">
        {list.map(({ path, num, step }) => (
          <div key={path}>
            <label htmlFor={id + path}>{t("rules.testStep", { n: num, what: words.stepBare(step, fill) })}</label>
            <select
              id={id + path}
              value={value[path] ?? outs(step)[0]?.[0] ?? ""}
              onChange={(e) => onChange({ ...value, [path]: e.target.value })}
            >
              {outs(step).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </>
  );
}
