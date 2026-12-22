import { useRef, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Facets, fits, varied, type Facet, type Filter } from "../../../form/Facets";
import { Button } from "../../../ui/Button";
import { FilterSearch } from "../../../ui/FilterSearch";
import { Icon } from "../../../ui/Icon";
import { kindIcon } from "../../../ui/kindIcon";
import { shiftOnRow, useShift } from "../../../ui/useShift";
import type { Recipient, useRecipients } from "./useRecipients";

/** Сколько строк рисует окно: дальше — поиск и уточнения */
const ROWS = 300;
export type Picked = ReadonlyMap<string, Unit>;

interface Props {
  recipients: ReturnType<typeof useRecipients>;
  value: Picked;
  onChange: (next: Picked) => void;
}
/** Детекторы-получатели: уточнения, поиск, список с галочками. */
export function Picker({ recipients, value, onChange }: Props) {
  const t = useT();
  const { kinds, limits } = useSystem();
  const [typed, setTyped] = useState("");
  const [filter, setFilter] = useState<Filter>({});
  const anchor = useRef("");
  const shift = useShift();
  if (recipients.reading)
    return (
      <p className="sub" role="status">
        {t("det.act.reading")}
      </p>
    );
  if (recipients.failed)
    return (
      <div className="nt err" role="alert">
        {t("det.act.unread")}{" "}
        <Button small onClick={recipients.retry}>
          {t("common.retry")}
        </Button>
      </div>
    );

  const facets: Facet<Recipient>[] = [
    { id: "server", label: t("copy.facet.server"), of: (r) => r.server, text: (v) => v },
    { id: "model", label: t("det.act.models"), of: (r) => r.model, text: (v) => v },
  ];
  const q = typed.trim().toLowerCase();
  const found = recipients.list.filter(
    ({ unit, camera, server, model }) =>
      !q || `${unit.name} ${camera.name} ${server} ${model}`.toLowerCase().includes(q),
  );
  const list = found.filter((r) => fits(r, facets, filter));
  const pick = (rows: readonly Recipient[], on: boolean) => {
    const next = new Map(value);
    for (const { unit } of rows)
      if (on) next.set(unit.uid, unit);
      else next.delete(unit.uid);
    onChange(next);
  };
  const pickRow = (at: number, on: boolean, range: boolean) => {
    const from = range ? list.findIndex((r) => r.unit.uid === anchor.current) : -1;
    pick(from < 0 ? list.slice(at, at + 1) : list.slice(Math.min(from, at), Math.max(from, at) + 1), on);
    anchor.current = list[at]?.unit.uid ?? "";
  };
  const every = list.length > 0 && list.every((r) => value.has(r.unit.uid));
  const narrowed = q !== "" || Object.keys(filter).length > 0;
  return (
    <FilterSearch
      value={typed}
      placeholder={t("det.act.search")}
      onChange={setTyped}
      on={Object.keys(filter).length > 0}
      has={varied(recipients.list, facets)}
      panel={(folded) => (
        <Facets
          className=""
          folded={folded}
          always
          max={4}
          list={found}
          of={recipients.list.length}
          facets={facets}
          filter={filter}
          onChange={setFilter}
        />
      )}
    >
      <div className="cp-tools">
        <label className="cp-all">
          <input type="checkbox" checked={every} disabled={!list.length} onChange={() => pick(list, !every)} />
          <span>{t(every ? "copy.unpick" : narrowed ? "copy.pickShown" : "det.act.pickAll", { n: list.length })}</span>
        </label>
        <span className="sel-cnt">
          {t("copy.picked")} <b>{value.size}</b>
          {value.size > limits.selectMax && (
            <>
              {" · "}
              <span className="dfx-err" role="alert">
                {t("det.act.tooMany", { n: limits.selectMax })}
              </span>
            </>
          )}
        </span>
      </div>
      <div className="cp-list">
        {list.slice(0, ROWS).map(({ unit, camera, server }, i) => {
          const icon = kindIcon(kinds.get(unit.kind)?.icon ?? unit.kind);
          return (
            <label
              key={unit.uid}
              className="cp-row cp-pick"
              onClick={(e) => shiftOnRow(e, () => pickRow(i, !value.has(unit.uid), true))}
            >
              <input
                type="checkbox"
                checked={value.has(unit.uid)}
                onChange={(e) => pickRow(i, e.target.checked, shift.held(e.nativeEvent))}
                onKeyUp={shift.onKeyUp}
              />
              <span className="cp-name">
                {icon && <Icon name={icon} />} {unit.name}
              </span>
              <span className="cp-meta">{[camera.name, server].filter(Boolean).join(" · ")}</span>
            </label>
          );
        })}
        {!list.length && <div className="empty">{t(recipients.list.length ? "common.nothing" : "det.act.nobody")}</div>}
        {list.length > ROWS && <p className="sub">{t("det.act.first", { n: ROWS, all: list.length })}</p>}
      </div>
    </FilterSearch>
  );
}
