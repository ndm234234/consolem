import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { FilterSum } from "../../ui/FilterSum";
import type { Target } from "./levels";
import { countsOf, FACTS, isEmpty, toggled, type Facts, type ObjectFilter } from "./objectFilter";

interface Props {
  /** Найденное поиском, до отбора */
  list: readonly Target[];
  shown: number;
  facts: ReadonlyMap<string, Facts>;
  value: ObjectFilter;
  onChange: (value: ObjectFilter) => void;
  /** Свёрнут: одна строка о выбранном */
  folded: boolean;
}
const FEW = 6;
/** Отбор объектов чипами; у признака можно отметить несколько значений. */
export function ObjectFilterBar({ list, shown, facts, value, onChange, folded }: Props) {
  const t = useT();
  const [more, setMore] = useState<readonly string[]>([]);
  const used = FACTS.flatMap((id) => value[id] ?? []);
  const lines = FACTS.map((id) => ({ id, values: countsOf(list, facts, value, id) })).filter(
    ({ id, values }) => values.length > 1 || value[id]?.length,
  );
  if (folded)
    return used.length ? <FilterSum n={shown} total={list.length} what={used} onReset={() => onChange({})} /> : null;
  return (
    <div className="bk-sum bk-scope eff-facets">
      <div className="bk-scope-h">
        <span className="bk-scope-l">{t("access.eff.show")}</span>
        <Chip plain text={t("access.eff.all")} n={list.length} on={isEmpty(value)} onPick={() => onChange({})} />
        {lines.length > 0 && <span className="sub bk-scope-or">{t("access.eff.narrow")}</span>}
      </div>
      {lines.map(({ id, values }) => (
        <div key={id} className="bk-sum-row bk-facet" role="group" aria-label={t(`access.obj.fact.${id}`)}>
          <span className="bk-facet-l">{t(`access.obj.fact.${id}`)}</span>
          {(more.includes(id) || values.length <= FEW + 1
            ? values
            : values.filter((v, i) => i < FEW || value[id]?.includes(v.value))
          ).map((v) => (
            <Chip
              key={v.value}
              text={v.value}
              n={v.n}
              on={value[id]?.includes(v.value) === true}
              onPick={() => onChange(toggled(value, id, v.value))}
            />
          ))}
          {!more.includes(id) && values.length > FEW + 1 && (
            <button type="button" className="lk dl-more" onClick={() => setMore([...more, id])}>
              {t("access.eff.more", { n: values.length - FEW })}
            </button>
          )}
        </div>
      ))}
      {used.length > 0 && (
        <div className="bk-scope-sum on">
          {t("access.eff.shown")} <b>{t("access.nOf", { n: shown, total: list.length })}</b>
          {`: ${used.join(" · ")}`}
        </div>
      )}
    </div>
  );
}

interface ChipProps {
  text: string;
  n: number;
  on: boolean;
  plain?: boolean;
  onPick: () => void;
}
function Chip({ text, n, on, plain = false, onPick }: ChipProps) {
  return (
    <button
      type="button"
      className={["stchip", !plain && "bk-chip", on && "on"].filter(Boolean).join(" ")}
      aria-pressed={on}
      onClick={onPick}
    >
      <span className="stchip-lab">{text}</span>
      <span className="stchip-cnt">{n}</span>
    </button>
  );
}
