import { compareText } from "../../core/i18n/compare";
import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import type { Level } from "./conditions";

export interface FacetValue<V extends string = string> {
  id: V;
  label: string;
  sub?: string;
  count: number;
  level?: Level;
}
interface Props<V extends string> {
  title: string;
  values: FacetValue<V>[];
  picked: readonly V[];
  hidden?: readonly V[];
  /** Короткий список в своём порядке: без поиска и «Показать ещё» */
  fixed?: boolean;
  active?: boolean;
  /** В панели у кнопки: без своего заголовка */
  bare?: boolean;
  onToggle: (value: V) => void;
  onOnly: (value: V) => void;
  onHide?: (value: V) => void;
  onReset: () => void;
}
const SHORT = 6;
const LONG = 60;

/** Значения одного поля со счётчиками. */
export function Facet<V extends string>(props: Props<V>) {
  const { title, values, picked, hidden = [], fixed = false, bare = false, onReset } = props;
  const t = useT();
  const [unfolded, setOpen] = useState(true);
  const open = unfolded || bare;
  const [long, setLong] = useState(false);
  const [q, setQ] = useState("");
  const chosen = fixed ? 0 : picked.length + hidden.length;
  const list = fixed ? values : found(values, q);
  const size = fixed ? list.length : long ? LONG : SHORT;
  // Выбранное видно всегда
  const tail = list.slice(size).filter((v) => picked.includes(v.id) || hidden.includes(v.id));
  const rest = Math.max(0, list.length - size) - tail.length;
  const reset = (props.active ?? chosen > 0) && (
    <button type="button" className="lk lk-act" onClick={onReset}>
      {t("log.resetField")}
    </button>
  );
  return (
    <div className={open ? "pjb-sec" : "pjb-sec shut"} role="group" aria-label={title}>
      {!bare && (
        <div className="pjb-h">
          <button type="button" className="pjb-tg" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="chevron-right" />
            {title}
            {!open && chosen > 0 && <span className="pjb-cnt">{chosen}</span>}
          </button>
          {reset}
        </div>
      )}
      {open && !fixed && (
        <input
          className="pjb-find"
          type="text"
          placeholder={t("log.find")}
          aria-label={t("log.findIn", { x: title })}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      {open && [...list.slice(0, size), ...tail].map((v) => <FacetRow key={v.id} value={v} q={q} {...props} />)}
      {open && !fixed && !long && rest > 0 && (
        <button type="button" className="lk lk-act pjb-more" onClick={() => setLong(true)}>
          {t("log.showMore", { n: rest })}
        </button>
      )}
      {open && long && (
        <div className="pjb-more">
          <button type="button" className="lk lk-act" onClick={() => setLong(false)}>
            {t("log.fold")}
          </button>
          {rest > 0 && <span className="pj-mu"> {t("log.findRest", { n: rest })}</span>}
        </div>
      )}
      {bare && reset && <div className="pjb-more">{reset}</div>}
    </div>
  );
}

const found = <V extends string>(values: FacetValue<V>[], q: string) =>
  values
    .filter((v) => v.label.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.count - a.count || compareText(a.label, b.label));

function FacetRow<V extends string>(props: Props<V> & { value: FacetValue<V>; q: string }) {
  const { value, q, picked, hidden = [], onToggle, onOnly, onHide } = props;
  const { id, label, sub, count, level } = value;
  const t = useT();
  const on = picked.includes(id);
  const off = hidden.includes(id);
  const cls = ["pjb-r", on && "on", off && "ex", !count && !off && "z"].filter(Boolean).join(" ");
  return (
    <div className={cls} title={off ? t("log.hiddenValue") : undefined}>
      <label className="pjb-lab">
        <input type="checkbox" checked={on} onChange={() => onToggle(id)} />
        {off && (
          <b className="pjb-ne" aria-hidden="true">
            ≠
          </b>
        )}
        {level && <i className={`pj-dot pj-c-${level}`} />}
        <span className="pjb-l" title={sub ? `${label} · ${sub}` : label}>
          <Marked text={label} q={q} />
          {sub && <span className="pj-mu"> · {sub}</span>}
        </span>
      </label>
      <span className="pjb-end">
        <span className="pjb-n">{count}</span>
        <span className="pjb-acts">
          <button type="button" className="pjb-only" title={t("log.onlyTip", { x: label })} onClick={() => onOnly(id)}>
            {t("log.only")}
          </button>
          {onHide && !off && (
            <button
              type="button"
              className="pjb-only"
              title={t("log.hideTip", { x: label })}
              onClick={() => onHide(id)}
            >
              {t("log.hide")}
            </button>
          )}
        </span>
      </span>
    </div>
  );
}
