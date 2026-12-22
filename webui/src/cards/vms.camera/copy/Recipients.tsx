import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useRef, useState, type ReactNode } from "react";
import type { ListUnitsParams, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { firstUnitsQuery } from "../../../core/units/lists";
import { modelOf } from "../../../core/units/modelOf";
import { Button } from "../../../ui/Button";
import { FilterSearch } from "../../../ui/FilterSearch";
import { Icon } from "../../../ui/Icon";
import { kindIcon } from "../../../ui/kindIcon";
import { matches } from "../../../ui/pages";
import { shiftOnRow, useShift } from "../../../ui/useShift";
import { Facets, fits, varied, type Facet, type Filter } from "../../../form/Facets";
import type { useOwners } from "./useOwners";

/** Больше получателей консоль не читает: дальше ищет сервер */
const MAX = 5000;
const ROWS = 200;

/** Кому копировать. more — на сервере есть ещё: искать ему. */
export function useCandidates(source: Unit, params: ListUnitsParams, suits: (unit: Unit) => boolean = () => true) {
  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed.trim());
  const start = useQuery(firstUnitsQuery(params, MAX));
  const more = (start.data?.length ?? 0) > MAX;
  const search = useQuery({
    ...firstUnitsQuery({ ...params, q }, MAX),
    enabled: more && q !== "",
    placeholderData: keepPreviousData,
  });
  const { data = [], error, isFetching } = more && q !== "" ? search : start;
  const others = (units: readonly Unit[]) => units.filter((u) => u.uid !== source.uid && suits(u)).slice(0, MAX);
  // known — прочитанное без поиска: по нему видно, из чего выбирать, пока сервер ищет
  return { list: others(data), known: others(start.data ?? []), typed, setTyped, q, more, error, busy: isFetching };
}

interface Props {
  candidates: ReturnType<typeof useCandidates>;
  owners: ReturnType<typeof useOwners>;
  /** Получит хоть что-то из отмеченного */
  canGet?: (unit: Unit) => boolean;
  facets: readonly Facet[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
  /** Фильтр поставила консоль: причина */
  why?: MessageKey | undefined;
  placeholder: string;
  meta: (unit: Unit) => readonly (string | undefined)[];
  /** Чего объект не получит */
  note?: (unit: Unit) => string;
  value: ReadonlyMap<string, Unit>;
  onChange: (next: ReadonlyMap<string, Unit>) => void;
}
/** «Кому»: поиск, отбор и список с галочками. */
export function Recipients({ candidates, owners, canGet = () => true, facets, filter, onFilter, why, ...rest }: Props) {
  const { placeholder, meta, note, value, onChange } = rest;
  const t = useT();
  const { kinds } = useSystem();
  const problemText = useProblemText();
  const [limit, setLimit] = useState(ROWS);
  const { typed, setTyped, q, more } = candidates;
  const all = candidates.list.filter(canGet);
  const hidden = candidates.list.length - all.length;
  const found = more
    ? all
    : all.filter((u) => {
        const device = owners.deviceOf(u);
        const { ip } = u.properties;
        const server = owners.serverOf(u)?.name ?? "";
        const words = [modelOf(u), typeof ip === "string" ? ip : "", server, device?.name ?? ""];
        return matches(q, u.name, ...words, device ? modelOf(device) : "");
      });
  const list = found.filter((u) => fits(u, facets, filter));

  const pick = (units: Unit[], on: boolean) => {
    const next = new Map(value);
    for (const u of units)
      if (on) next.set(u.uid, u);
      else next.delete(u.uid);
    onChange(next);
  };
  const anchor = useRef("");
  const pickRow = (uid: string, on: boolean, range: boolean) => {
    const at = list.findIndex((u) => u.uid === uid);
    const from = range ? list.findIndex((u) => u.uid === anchor.current) : -1;
    pick(from < 0 ? list.slice(at, at + 1) : list.slice(Math.min(from, at), Math.max(from, at) + 1), on);
    anchor.current = uid;
  };
  const every = list.length > 0 && list.every((u) => value.has(u.uid));
  const narrowed = q !== "" || Object.keys(filter).length > 0;
  return (
    <section className="cp-col cp-col-list">
      <FilterSearch
        value={typed}
        placeholder={placeholder}
        onChange={setTyped}
        on={Object.keys(filter).length > 0}
        has={varied(candidates.known.filter(canGet), facets)}
        panel={(folded) => (
          <Facets
            className=""
            folded={folded}
            always
            max={4}
            list={found}
            of={all.length}
            facets={facets}
            filter={filter}
            onChange={onFilter}
            why={why}
          />
        )}
      >
        {hidden > 0 && <p className="sub cp-hint cp-hid">{t("copy.hidden", { n: hidden })}</p>}
        <div className="cp-tools">
          <label className="cp-all">
            <input type="checkbox" checked={every} disabled={!list.length} onChange={() => pick(list, !every)} />
            <span>{t(every ? "copy.unpick" : narrowed ? "copy.pickShown" : "copy.pickAll", { n: list.length })}</span>
          </label>
          <span className="sel-cnt">
            {t("copy.picked")} <b>{[...value.values()].filter(canGet).length}</b>
          </span>
        </div>
        <div className="cp-list">
          {list.slice(0, limit).map((u) => {
            const lost = note?.(u);
            const icon = kindIcon(kinds.get(u.kind)?.icon ?? u.kind);
            const onPick = (on: boolean, range: boolean) => pickRow(u.uid, on, range);
            return (
              <Row key={u.uid} unit={u} icon={icon && <Icon name={icon} />} on={value.has(u.uid)} onPick={onPick}>
                <span className="cp-meta">
                  {meta(u).filter(Boolean).join(" · ")}
                  {owners.serverOf(u)?.status?.link === "offline" && (
                    <>
                      {" · "}
                      <span className="bk-bad">{t("copy.serverOff")}</span>
                    </>
                  )}
                </span>
                {lost && <span className="cp-note">{lost}</span>}
              </Row>
            );
          })}
          {!list.length && (
            <div className="empty">
              {candidates.error
                ? problemText(candidates.error)
                : t(candidates.busy ? "common.loading" : "common.nothing")}
            </div>
          )}
          {list.length > limit && (
            <Button small onClick={() => setLimit(limit + ROWS)}>
              {t("common.more")}
            </Button>
          )}
        </div>
      </FilterSearch>
      <p className="sub cp-hint">{t("copy.shift")}</p>
    </section>
  );
}

interface RowProps {
  unit: Unit;
  icon: ReactNode;
  on: boolean;
  onPick: (on: boolean, range: boolean) => void;
  children: ReactNode;
}
function Row({ unit, icon, on, onPick, children }: RowProps) {
  const shift = useShift();
  return (
    <label className="cp-row cp-pick" onClick={(e) => shiftOnRow(e, () => onPick(!on, true))}>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => onPick(e.target.checked, shift.held(e.nativeEvent))}
        onKeyUp={shift.onKeyUp}
      />
      <span className="cp-name">
        {icon} {titleOf(unit)}
      </span>
      {children}
    </label>
  );
}

/** «2a. Запасной вход»: короткий номер перед именем, как в старой. */
function titleOf({ name, properties: { short } }: Unit): string {
  const text = typeof short === "string" || typeof short === "number" ? String(short).trim() : "";
  return text ? `${text}. ${name}` : name;
}
