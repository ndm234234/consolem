import { useState } from "react";
import { FormattedMessage } from "react-intl";
import type { DiscoveryCandidate } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { count, matches, type Dimension, type Picked } from "../detectors/wizard/facets";
import { FilterSum } from "../../ui/FilterSum";
import { ipNumber } from "./addresses";

export interface FoundFilterState {
  picked: Picked;
  from: string;
  to: string;
}
export const NO_FILTER: FoundFilterState = { picked: {}, from: "", to: "" };
const VALUES = { support: "add.dim.support", vendor: "add.dim.vendor", model: "add.dim.model" } as const;
const DIMS = (["support", "vendor", "model"] as const).map((id) => ({
  id,
  label: VALUES[id],
  of: (c: DiscoveryCandidate) => [c[id]],
})) satisfies Dimension<DiscoveryCandidate>[];

/** Подходит ли находка под отбор. Неверный адрес диапазон не применяет. */
export function passes({ picked, from, to }: FoundFilterState, c: DiscoveryCandidate): boolean {
  if (!matches(DIMS, c, picked)) return false;
  const at = ipNumber(c.ip);
  const [first, last] = [ipNumber(from), ipNumber(to)];
  if (wrongRange(from, to) || (first === null && last === null)) return true;
  return at !== null && at >= (first ?? 0) && at <= (last ?? Infinity);
}
function wrongRange(from: string, to: string): "from" | "to" | null {
  const [first, last] = [ipNumber(from), ipNumber(to)];
  if (from.trim() && first === null) return "from";
  return (to.trim() && last === null) || (first !== null && last !== null && first > last) ? "to" : null;
}

interface Props {
  filter: FoundFilterState;
  items: readonly DiscoveryCandidate[];
  shown: number;
  onChange: (filter: FoundFilterState) => void;
  /** Свёрнут: одна строка о выбранном */
  folded?: boolean;
}
const MAX = 6;
/** Отбор найденного: поддержка, производители, модели, диапазон адресов. */
export function FoundFilter({ filter, items, shown, onChange, folded = false }: Props) {
  const t = useT();
  const [more, setMore] = useState<readonly string[]>([]);
  const { picked } = filter;
  const [from, to] = [filter.from.trim(), filter.to.trim()];
  const said = Object.keys(picked).length > 0 || from !== "" || to !== "";
  const inRange = items.filter((c) => passes({ ...filter, picked: {} }, c));
  const text = (id: string, value: string) => (id === "support" ? t(`add.support.${support(value)}`) : value);
  const flip = (id: string, value: string) => {
    const { [id]: was, ...rest } = picked;
    onChange({ ...filter, picked: was === value ? rest : { ...rest, [id]: value } });
  };
  const rows = DIMS.map((dim) => ({ ...dim, values: count(DIMS, inRange, picked, dim) })).filter(
    ({ id, values }) => values.length > 1 || picked[id] !== undefined,
  );
  const words = [
    ...DIMS.flatMap(({ id }) => (picked[id] === undefined ? [] : [text(id, picked[id])])),
    ...(from || to ? [`${from || "…"} — ${to || "…"}`] : []),
  ];
  if (folded)
    return said ? <FilterSum n={shown} total={items.length} what={words} onReset={() => onChange(NO_FILTER)} /> : null;
  return (
    <div className="bk-sum bk-scope dev-scope">
      <div className="bk-scope-h">
        <span className="bk-scope-l">{t("contents.show")}</span>
        <button type="button" className={said ? "stchip" : "stchip on"} onClick={() => onChange(NO_FILTER)}>
          <span className="stchip-lab">{t("contents.all")}</span>
          <span className="stchip-cnt">{items.length}</span>
        </button>
        {rows.length > 0 && <span className="sub bk-scope-or">{t("contents.orPick")}</span>}
      </div>
      {rows.map(({ id, label, values }) => {
        const list =
          more.includes(id) || values.length <= MAX + 1
            ? values
            : values.filter(([v], i) => i < MAX || picked[id] === v);
        return (
          <div className="bk-sum-row bk-facet" key={id}>
            <span className="bk-facet-l">{t(label)}</span>
            {list.map(([value, n]) => (
              <button
                key={value}
                type="button"
                className={picked[id] === value ? "stchip bk-chip on" : "stchip bk-chip"}
                aria-pressed={picked[id] === value}
                onClick={() => flip(id, value)}
              >
                <span className="stchip-lab">{text(id, value)}</span>
                <span className="stchip-cnt">{n}</span>
              </button>
            ))}
            {values.length > list.length && (
              <button type="button" className="lk dl-more" onClick={() => setMore([...more, id])}>
                {t("contents.moreValues", { n: values.length - list.length })}
              </button>
            )}
          </div>
        );
      })}
      <div className="bk-sum-row bk-facet">
        <span className="bk-facet-l">{t("add.dim.ip")}</span>
        <span className="dev-ip-range">
          <RangeIp side="from" filter={filter} onChange={onChange} />
          <span aria-hidden>—</span>
          <RangeIp side="to" filter={filter} onChange={onChange} />
        </span>
      </div>
      <div className={said ? "bk-scope-sum on" : "bk-scope-sum"}>
        <FormattedMessage id="add.shown" values={{ b: (x) => <b>{x}</b>, n: shown, total: items.length }} />
        {words.length > 0 && `: ${words.join(" · ")}`}
      </div>
    </div>
  );
}
function RangeIp({ side, filter, onChange }: Pick<Props, "filter" | "onChange"> & { side: "from" | "to" }) {
  const t = useT();
  const bad = wrongRange(filter.from, filter.to) === side;
  return (
    <span className="dev-ip-f">
      <input
        className={bad ? "dev-inline-input dev-id-bad" : "dev-inline-input"}
        value={filter[side]}
        placeholder={t(`add.ip.${side}`)}
        aria-label={t(`add.ip.${side}Label`)}
        aria-invalid={bad}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange({ ...filter, [side]: e.target.value })}
      />
      <span className="dev-err" aria-live="polite">
        {bad && t(ipNumber(filter[side]) === null ? "add.err.ipFilter" : "add.err.ipOrderFilter")}
      </span>
    </span>
  );
}
export const support = (value: string) => (value === "ok" || value === "manual" ? value : "bad");
