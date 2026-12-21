import { compareText } from "../core/i18n/compare";
import { useEffect, useState } from "react";
import { FormattedMessage } from "react-intl";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import { Combo, type ComboOption } from "../ui/Combo";
import { FilterSum, type AutoFilter } from "../ui/FilterSum";
import "./facets.css";

/** Признак, по которому сужают список; пустое значение не показываем. */
export interface Facet<T = Unit> {
  id: string;
  label: string;
  /** Значение или несколько */
  of: (item: T) => string | readonly string[];
  text: (value: string) => string;
  /** Выбранное в строке о фильтре; нет — text */
  sum?: (value: string) => string;
  /** Перечень длинный и открытый (папки): вместо чипов — поле, где набирают часть имени */
  field?: {
    /** Пункт, который снимает выбор */
    any: string;
    /** count — сколько строк у значения при остальных выбранных */
    options: (count: (value: string) => number, chosen: string | undefined) => readonly ComboOption[];
  };
}
/** Выбранные значения: признак → значение. */
export type Filter = Readonly<Record<string, string>>;

export const fits = <T,>(unit: T, facets: readonly Facet<T>[], filter: Filter) =>
  facets.every(({ id, of }) => filter[id] === undefined || [of(unit)].flat().includes(filter[id]));

/** Есть из чего выбирать: хотя бы у одного признака два значения. */
export const varied = <T,>(list: readonly T[], facets: readonly Facet<T>[]) =>
  facets.some(({ of }) => new Set(list.flatMap(of).filter(Boolean)).size > 1);

interface Props<T> {
  list: readonly T[];
  facets: readonly Facet<T>[];
  filter: Filter;
  onChange: (filter: Filter) => void;
  className?: string;
  /** Сколько значений признака видно сразу */
  max?: number;
  /** И без значений: одно «все» */
  always?: boolean;
  /** «Показано N из M»: M — сколько до поиска словами; нет — сколько в list */
  of?: number;
  /** Прочитано не всё: счёт — по прочитанному, «750+» */
  more?: boolean;
  /** Свёрнут: одна строка о выбранном */
  folded?: boolean;
  /** Фильтр поставила консоль: строка свёрнутого фильтра называет причину */
  why?: MessageKey | undefined;
  /** Фильтр включился сам при переходе: строка свёрнутого фильтра выделена */
  auto?: AutoFilter | undefined;
}
/** «Показать: все или уточните» — значения признаков со счётчиками. */
export function Facets<T>({
  list,
  facets,
  filter,
  onChange,
  className = "pf-scope",
  max = Infinity,
  always = false,
  of,
  more = false,
  folded = false,
  why,
  auto,
}: Props<T>) {
  const t = useT();
  const [open, setOpen] = useState<readonly string[]>([]);
  const chosen = facets.flatMap(({ id, text, sum = text }) => (filter[id] === undefined ? [] : [sum(filter[id])]));
  const left = list.filter((u) => fits(u, facets, filter)).length;
  // Фильтр открыли — вспышка своё сделала: свернули обратно — не повторяем
  const flashed = auto?.flash === true && !folded ? auto.onFlashed : undefined;
  useEffect(() => flashed?.(), [flashed]);
  // Свёрнутому счётчики не нужны
  if (folded)
    return chosen.length ? (
      <FilterSum n={left} total={of ?? list.length} what={chosen} onReset={() => onChange({})} why={why} auto={auto} />
    ) : null;
  const without = (id: string) => Object.fromEntries(Object.entries(filter).filter(([key]) => key !== id));
  const rows = facets
    .map((f) => ({
      ...f,
      // Счётчик значения — при остальных выбранных
      values: countBy(
        list.filter((u) => fits(u, facets, without(f.id))),
        f.of,
        f.text,
      ),
    }))
    .filter(({ id, values, field }) => field || values.length > 1 || filter[id] !== undefined);
  if (!rows.length && !always) return null;
  return (
    <div className={`bk-sum bk-scope ${className}`.trimEnd()}>
      <div className="bk-scope-h">
        <span className="bk-scope-l">{t("cam.io.show")}</span>
        <Chip
          text={t("cam.io.all")}
          n={more ? `${list.length}+` : list.length}
          on={!chosen.length}
          onPick={() => onChange({})}
        />
        {rows.length > 0 && <span className="sub bk-scope-or">{t("cam.io.narrow")}</span>}
      </div>
      {rows.map(({ id, label, values, text, field }) => {
        if (field) {
          const counts = new Map(values);
          return (
            <div className="bk-sum-row bk-facet" key={id}>
              <span className="bk-facet-l" data-fk={`row:${id}`}>
                {label}
              </span>
              <span className="bk-facet-f">
                <Combo
                  label={label}
                  value={filter[id] ?? ""}
                  placeholder={field.any}
                  options={[{ value: "", label: field.any }, ...field.options((v) => counts.get(v) ?? 0, filter[id])]}
                  onChange={(value) => onChange(value === "" ? without(id) : { ...filter, [id]: value })}
                />
              </span>
            </div>
          );
        }
        const all = open.includes(id) || values.length <= max + 1;
        const shown = all ? values : values.filter(([v], i) => i < max || filter[id] === v);
        return (
          <div className="bk-sum-row bk-facet" key={id}>
            <span className="bk-facet-l" data-fk={`row:${id}`}>
              {label}
            </span>
            {shown.map(([value, n]) => (
              <Chip
                key={value}
                text={text(value)}
                n={n}
                on={filter[id] === value}
                onPick={() => onChange(filter[id] === value ? without(id) : { ...filter, [id]: value })}
              />
            ))}
            {values.length > shown.length && (
              <button type="button" className="lk dl-more" onClick={() => setOpen([...open, id])}>
                {t("contents.moreValues", { n: values.length - shown.length })}
              </button>
            )}
          </div>
        );
      })}
      {chosen.length > 0 && (
        <div className="bk-scope-sum on">
          <FormattedMessage
            id="cam.io.shown"
            values={{
              n: left,
              total: of ?? list.length,
              what: chosen.join(" · "),
              b: (x) => <b>{x}</b>,
            }}
          />
        </div>
      )}
    </div>
  );
}

function Chip({ text, n, on, onPick }: { text: string; n: number | string; on: boolean; onPick: () => void }) {
  return (
    <button type="button" className={on ? "stchip bk-chip on" : "stchip bk-chip"} aria-pressed={on} onClick={onPick}>
      <span className="stchip-lab">{text}</span>
      <span className="stchip-cnt">{n}</span>
    </button>
  );
}

function countBy<T>(list: T[], of: Facet<T>["of"], text: (value: string) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const value of list.flatMap(of)) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || compareText(text(a[0]), text(b[0]), true));
}
