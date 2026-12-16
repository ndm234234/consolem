import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import type { Target } from "./levels";
import { countsOf, FACTS, isEmpty, toggled, type Facts, type ObjectFilter } from "./objectFilter";

interface Props {
  /** Найденное поиском, до отбора */
  list: readonly Target[];
  shown: number;
  facts: ReadonlyMap<string, Facts>;
  value: ObjectFilter;
  onChange: (value: ObjectFilter) => void;
  /** Поиск: в одной строке с кнопкой фильтра */
  children: ReactNode;
}
const FEW = 6;
/** Отбор объектов чипами; у признака можно отметить несколько значений. */
export function ObjectFilterBar({ list, shown, facts, value, onChange, children }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState<readonly string[]>([]);
  const used = FACTS.flatMap((id) => value[id] ?? []);
  const lines = FACTS.map((id) => ({ id, values: countsOf(list, facts, value, id) })).filter(
    ({ id, values }) => values.length > 1 || value[id]?.length,
  );
  return (
    <>
      <div className="lst-bar">
        {children}
        <Button small aria-expanded={open} onClick={() => setOpen(!open)}>
          {t(open ? "access.hideFilter" : "access.showFilter")}
          {!open && used.length > 0 && ` · ${used.length}`}
        </Button>
        {used.length > 0 && (
          <>
            <button type="button" className="lk lk-act" onClick={() => onChange({})}>
              {t("access.resetFilter")}
            </button>
            {!open && <span className="sub">{used.join(" · ")}</span>}
          </>
        )}
      </div>
      {open && (
        <div className="bk-sum bk-scope eff-facets">
          <div className="bk-scope-h">
            <span className="bk-scope-l">{t("access.eff.show")}</span>
            <Chip plain text={t("access.eff.all")} n={list.length} on={isEmpty(value)} onPick={() => onChange({})} />
            <span className="sub bk-scope-or">{t("access.eff.narrow")}</span>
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
      )}
    </>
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
