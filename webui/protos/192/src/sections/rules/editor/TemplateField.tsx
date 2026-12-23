import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { referenceQuery } from "../../../core/kinds/queries";
import { Menu } from "../../../ui/Menu";
import { MAIN_VARS } from "../catalog";

interface Props {
  label: string;
  value: string;
  example: (text: string) => string;
  /** Проверки, в ветках которых лежит шаг: от них свои подстановки */
  checks?: readonly string[];
  onChange: (value: string) => void;
}
/** Текст с подстановками {имя}: список имён даёт система. */
export function TemplateField({ label, value, example, checks = [], onChange }: Props) {
  const t = useT();
  const text = useText();
  const input = useRef<HTMLInputElement>(null);
  const vars = useQuery(referenceQuery).data?.templateVars ?? [];
  const shown = vars.filter((v) => (v.checks ? v.checks.some((c) => checks.includes(c)) : MAIN_VARS.test(v.name)));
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
          placeholder={label}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {shown.length > 0 && (
          <Menu
            button={
              <button type="button" className="rl-vb" aria-label={t("rules.insertVar")} title={t("rules.insertVar")}>
                {"{…}"}
              </button>
            }
            items={shown.map((v) => ({
              id: v.name,
              label: <span title={v.checks && text(v.label)}>{`{${v.name}}`}</span>,
              onPick: () => insert(v.name),
            }))}
          />
        )}
      </div>
      <div className={/\{[^{}]+\}/.test(value) ? "sub rl-ex on" : "sub rl-ex"}>
        {t("rules.example", { text: example(value) })}
      </div>
    </div>
  );
}
