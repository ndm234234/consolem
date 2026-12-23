import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { referenceQuery } from "../../../core/kinds/queries";
import type { StepContext } from "./context";
import { GroupedSelect } from "./GroupedSelect";
import { fillLabels, fillTimes, misfits, plainTime, VAR_GROUPS, varFits, varGroup } from "./vars";
import "./stepForm.css";

interface Props extends Pick<StepContext, "content" | "words" | "example"> {
  label: string;
  value: string;
  /** Код действия: у экспорта есть свои переменные */
  action?: string;
  /** Проверки, в ветках которых лежит шаг: от них свои подстановки */
  checks?: readonly string[];
  /** Что написано в пустом поле; без него — подпись */
  placeholder?: string;
  /** Имя файла: двоеточия в нём нельзя, и образец времени — без него */
  file?: boolean;
  onChange: (value: string) => void;
}
/** Текст с подстановками {имя}. Список показывает только переменные, у которых в этом правиле будет значение. */
export function TemplateField(props: Props) {
  const {
    label,
    value,
    example,
    content,
    words,
    action,
    checks = [],
    placeholder = label,
    file = false,
    onChange,
  } = props;
  const t = useT();
  const text = useText();
  const input = useRef<HTMLInputElement>(null);
  const vars = useQuery(referenceQuery).data?.templateVars ?? [];
  const place = { content, words, action, checks };
  const options = vars
    .filter((v) => varFits(v, place))
    .toSorted((a, b) => VAR_GROUPS.indexOf(varGroup(a)) - VAR_GROUPS.indexOf(varGroup(b)))
    .map((v) => ({
      id: v.name,
      label: `{${v.name}}`,
      group: t(`rules.varg.${varGroup(v)}`),
      note: text(v.label),
      alias: text(v.label),
    }));
  const empty = misfits(value, vars, place);
  const time = plainTime(value, vars);
  const [now] = useState(() => new Date());
  const sample = file ? "%Y-%m-%d_%H-%M-%S" : "%d.%m.%Y %H:%M";
  const insert = (name: string) => {
    const at = input.current?.selectionStart ?? value.length;
    const to = input.current?.selectionEnd ?? at;
    onChange(`${value.slice(0, at)}{${name}}${value.slice(to)}`);
    // Курсор — за вставленной переменной: следующую вставят следом
    const pos = at + name.length + 2;
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(pos, pos);
    });
  };
  return (
    <div className="rl-f rl-tplf">
      <div className="rl-tpli">
        <input
          ref={input}
          type="text"
          placeholder={placeholder}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {options.length > 0 && (
          <span className="rl-vb rl-vpick" title={t("rules.insertVar")}>
            {"{…}"}
            <GroupedSelect
              label={t("rules.insertVar")}
              value=""
              first={t("rules.insertVar")}
              unknown=""
              options={options}
              onChange={insert}
            />
          </span>
        )}
      </div>
      <div className={/\{[^{}]+\}/.test(value) ? "sub rl-ex on" : "sub rl-ex"}>
        {t("rules.example", { text: fillLabels(example(fillTimes(value, vars, now)), vars, (v) => text(v.label)) })}
      </div>
      {time !== undefined && <div className="sub">{t("rules.varFormat", { sample: `{${time}@${sample}@}` })}</div>}
      {empty.length > 0 && (
        <div className="sub rl-vno">
          {t("rules.varEmpty", { n: empty.length, names: empty.map((name) => `{${name}}`).join(", ") })}
        </div>
      )}
    </div>
  );
}
