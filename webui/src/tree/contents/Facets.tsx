import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { Binding } from "../../form/storage/archiveCameras";
import { FilterSum } from "../../ui/FilterSum";
import { facets, type Dim, type Faceted, type Filter, type State } from "./items";
import { useKindNames } from "./useKindNames";

/** Есть из чего выбирать. */
export const varied = (items: readonly Faceted[], table = false) => facets(items, {}, table).length > 0;

/** Отбор над таблицей: «все» или значения, которые есть в строках. */
export function Facets({
  items,
  shown,
  filter,
  more,
  max = 6,
  table,
  folded = false,
  onChange,
}: {
  items: readonly Faceted[];
  /** Сколько строк осталось */
  shown: number;
  filter: Filter;
  /** Прочитано не всё: счёт — по прочитанному */
  more: boolean;
  /** Сколько значений в строке, остальные — по «ещё» */
  max?: number;
  /** Таблица устройств: отбор виден всегда, итог считает и поиск. total — строк без поиска */
  table?: { total: number; q: string };
  /** Свёрнут: одна строка о выбранном */
  folded?: boolean;
  onChange: (filter: Filter) => void;
}) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const plural = useKindNames();
  const [open, setOpen] = useState<readonly Dim[]>([]);
  const rows = facets(items, filter, !!table);
  const said = (Object.entries(filter) as [Dim, string][]).filter(([, value]) => value);
  const label = (dim: Dim, value: string) => {
    if (dim === "kind" && !table) return plural(value);
    if (dim === "kind") return text(kinds.get(value)?.labelPlural) || text(kinds.get(value)?.label) || value;
    if (dim === "record") return t(`contents.record.${value as Binding}`);
    if (dim === "state") return t(`contents.${table ? "word" : "state"}.${value as State}`);
    return value;
  };
  const flip = (dim: Dim, value: string) => {
    // Модели — только выбранного производителя
    onChange({ ...filter, ...(dim === "vendor" && { model: "" }), [dim]: filter[dim] === value ? "" : value });
  };
  const cut = (dim: Dim, values: readonly { value: string; n: number }[]) =>
    open.includes(dim) || values.length <= max + 1
      ? values
      : values.filter(({ value }, i) => i < max || filter[dim] === value);
  const total = table?.total ?? items.length;
  const words = said.map(([dim, value]) => label(dim, value));
  const what = words.join(" · ");
  if (folded) return what ? <FilterSum n={shown} total={total} what={words} onReset={() => onChange({})} /> : null;
  const b = (parts: ReactNode[]) => <b>{parts}</b>;
  return (
    <div className={`bk-sum bk-scope ${table ? "lan-scope" : "fl-facets"}`}>
      <div className="bk-scope-h">
        <span className="bk-scope-l">{t("contents.show")}</span>
        <button type="button" className={said.length ? "stchip" : "stchip on"} onClick={() => onChange({})}>
          <span className="stchip-lab">{t("contents.all")}</span>
          <span className="stchip-cnt">
            {items.length}
            {more && "+"}
          </span>
        </button>
        {rows.length > 0 && <span className="sub bk-scope-or">{t("contents.orPick")}</span>}
      </div>
      {rows.map(({ dim, values }) => {
        const visible = cut(dim, values);
        return (
          <div className="bk-sum-row bk-facet" key={dim}>
            <span className="bk-facet-l">{t(`contents.dim.${dim}`)}</span>
            {visible.map(({ value, n }) => (
              <button
                key={value}
                type="button"
                className={filter[dim] === value ? "stchip bk-chip on" : "stchip bk-chip"}
                aria-pressed={filter[dim] === value}
                onClick={() => flip(dim, value)}
              >
                <span className="stchip-lab">{label(dim, value)}</span>
                <span className="stchip-cnt">{n}</span>
              </button>
            ))}
            {visible.length < values.length && (
              <button type="button" className="lk dl-more" onClick={() => setOpen([...open, dim])}>
                {t("contents.moreValues", { n: values.length - visible.length })}
              </button>
            )}
          </div>
        );
      })}
      {(said.length > 0 || table?.q) && (
        <div className="bk-scope-sum on">
          <FormattedMessage id={what ? "contents.filtered" : "contents.shown"} values={{ n: shown, total, what, b }} />
          {more && ` · ${t("contents.byRead")}`}
        </div>
      )}
    </div>
  );
}
