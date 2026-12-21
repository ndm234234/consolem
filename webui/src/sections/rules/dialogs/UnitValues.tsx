import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { CommitInput, numberOf } from "../editor/EventField";
import { eventNameOf, type Param, type Template } from "../editor/unitSpec";
import { useTemplates } from "../editor/useTemplates";
import { plain, withMatch } from "../model";

type Match = RuleTrigger["match"];
interface Props {
  match: Match;
  onChange: (match: Match) => void;
}
/** Значения события «Единица СКУД» в пробном запуске: шаблон, событие и детали шаблона (прототип 177). */
export function UnitValues({ match, onChange }: Props) {
  const t = useT();
  const templates = useTemplates();
  const list = [...templates.values()];
  const model = plain(match["model"]);
  const current = templates.get(model);
  const word = plain(match["word"]);
  const pickTemplate = (next: string) => {
    const to = templates.get(next);
    const keep = new Set(["phase", "state", ...(to?.eventParams.map((p) => p.key) ?? [])]);
    const kept = Object.fromEntries(Object.entries(match).filter(([k]) => keep.has(k)));
    const withModel = next ? { ...kept, model: next } : kept;
    onChange(word && (!to || to.events.includes(word)) ? { ...withModel, word } : withModel);
  };
  const none = (label: string) => t("rules.mf.option", { label, value: "—" });
  const names = list.length > 0 && list.every((x) => x.model !== model) && model ? [model] : [];
  return (
    <>
      <div className="rl-f">
        <select aria-label={t("rules.unit.template")} value={model} onChange={(e) => pickTemplate(e.target.value)}>
          <option value="">{none(t("rules.unit.template"))}</option>
          {list.map((x) => (
            <option key={x.model} value={x.model}>
              {x.name}
            </option>
          ))}
          {names.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      </div>
      <div className="rl-f">
        <select
          aria-label={t("rules.unit.word")}
          value={word}
          onChange={(e) => onChange(withMatch(match, "word", e.target.value || undefined))}
        >
          <option value="">{none(t("rules.unit.word"))}</option>
          {(current?.events ?? (word ? [word] : [])).map((w) => (
            <option key={w} value={w}>
              {eventNameOf(current, w)}
            </option>
          ))}
        </select>
      </div>
      {current?.eventParams.map((p) => (
        <Detail key={`${current.model}/${p.key}`} param={p} match={match} onChange={onChange} />
      ))}
    </>
  );
}

function Detail({ param, match, onChange }: { param: Param; match: Match; onChange: (match: Match) => void }) {
  const t = useT();
  const set = (v: unknown) => onChange(withMatch(match, param.key, v));
  if (param.options)
    return (
      <div className="rl-f">
        <select
          aria-label={param.name}
          value={plain(match[param.key])}
          onChange={(e) => set(e.target.value || undefined)}
        >
          <option value="">{t("rules.mf.option", { label: param.name, value: "—" })}</option>
          {param.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>
    );
  const number = param.type === "number";
  return (
    <div className="rl-f rl-ft">
      <span className="rl-lb">{param.name}</span>
      <CommitInput
        type={number ? "number" : "text"}
        aria-label={param.name}
        value={plain(match[param.key])}
        onCommit={(typed) => set(number ? numberOf(typed) : typed || undefined)}
      />
    </div>
  );
}

export type { Template };
