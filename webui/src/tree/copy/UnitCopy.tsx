import { compareText } from "../../core/i18n/compare";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDeletions } from "../../core/deletion/deletion";
import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useCardRequest } from "../../core/kinds/cardRequest";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { modelOf } from "../../core/units/modelOf";
import { CopyWizard, type CopyAt } from "../../form/CopyWizard";
import { Facets, fits, varied, type Facet, type Filter } from "../../form/Facets";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { kindIcon } from "../../ui/kindIcon";
import { FilterSearch } from "../../ui/FilterSearch";
import { matches } from "../../ui/pages";
import { toast } from "../../ui/toasts";
import { shiftOnRow, useShift } from "../../ui/useShift";
import { BulkPlanDialog } from "../bulk/BulkPlanDialog";
import { NO_CHANGE, type Change } from "../bulk/plan";
import { useWorld } from "../bulk/useSelected";
import { useOwners } from "./useOwners";
import { useGroups, type Group } from "./useGroups";
import { useAskedFree, useQueueFree } from "../../form/useQueueFree";

const NONE: ReadonlySet<string> = new Set();

/** «Применить к другим…»: настройки объекта — таким же объектам. */
export function UnitCopyButton({ unit }: { unit: Unit }) {
  const t = useT();
  const { can } = useSystem();
  const [open, setOpen] = useState(false);
  const { asked: wanted, done } = useCardRequest(unit.uid, "copy");
  // Идёт операция — окно не открывается, как в старой (openCopyDialog)
  const free = useQueueFree();
  const asked = useAskedFree(wanted, done);
  const all = useQuery({ ...unitsQuery({ kind: unit.kind }), enabled: open || asked }).data;
  if (!can("createOperation") || !can("listUnits")) return null;
  const close = () => {
    setOpen(false);
    done();
  };
  const others = all?.filter((u) => u.uid !== unit.uid);
  return (
    <>
      <Button small title={t("copyUnit.hint")} busy={open && !all} onClick={() => free() && setOpen(true)}>
        {t("copy.open")}…
      </Button>
      {(open || asked) &&
        others &&
        (others.length ? (
          <UnitCopyDialog source={unit} others={others} onClose={close} />
        ) : (
          <NoOthers onClose={close} />
        ))}
    </>
  );
}

function NoOthers({ onClose }: { onClose: () => void }) {
  const t = useT();
  useEffect(() => {
    toast(t("copyUnit.noOthers"));
    onClose();
  }, [t, onClose]);
  return null;
}

interface Props {
  source: Unit;
  others: readonly Unit[];
  onClose: () => void;
}
function UnitCopyDialog({ source, others: all, onClose }: Props) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const world = useWorld(NONE);
  // Кого удаляют или уже меняют, тем не копируем
  const deleting = useDeletions().flatMap((p) => p.ids);
  const others = all
    .filter((u) => !world.busy.has(u.uid) && !deleting.includes(u.uid))
    .toSorted((a, b) => compareText(a.name, b.name, true));
  const [what, setWhat] = useState(NONE);
  const [picked, setPicked] = useState(NONE);
  const [plan, setPlan] = useState<Change | null>(null);
  const [at, setAt] = useState<CopyAt>("what");
  const kind = kinds.get(source.kind);
  const label = text(kind?.label) || source.kind;
  const { owner, server } = useOwners([source])(source);
  const groups = useGroups(source, !owner);
  const flip = (id: string, on: boolean) => {
    const next = new Set(what);
    if (on) next.add(id);
    else next.delete(id);
    setWhat(next);
  };
  const chosen = groups.filter((g) => what.has(g.id));
  const show = () => {
    const change: Change = {
      ...NO_CHANGE,
      values: Object.assign({}, ...chosen.map((g) => g.values)) as Change["values"],
      addMore: chosen.flatMap((g) => g.folders ?? []),
    };
    setPlan(change);
  };
  return (
    <CopyWizard
      title={t("copyUnit.title", { name: source.name, kind: label.toLocaleLowerCase() })}
      at={at}
      onAt={setAt}
      chosen={chosen.map((g) => g.label)}
      count={picked.size}
      busy={false}
      onPlan={show}
      onUnplan={() => setPlan(null)}
      onClose={onClose}
      what={
        <section className="cp-col">
          <div className="cp-scroll">
            {groups.map((g) => (
              <GroupBox key={g.id} group={g} on={what.has(g.id)} onFlip={(on) => flip(g.id, on)} />
            ))}
          </div>
          <p className="sub cp-src">
            {t("copy.source", { source: `${label}, ${server?.name ?? t("copy.noServer")}` })} {t("copyUnit.sameKind")}
          </p>
        </section>
      }
      whom={
        <Recipients
          others={others}
          icon={kind?.icon ?? source.kind}
          model={owner && modelOf(owner)}
          server={server?.name ?? t("copy.noServer")}
          value={picked}
          onChange={setPicked}
        />
      }
      plan={
        plan && (
          <BulkPlanDialog
            units={others.filter((u) => picked.has(u.uid))}
            change={plan}
            world={world}
            onClose={() => {
              setPlan(null);
              setAt("whom");
            }}
            onDone={onClose}
          />
        )
      }
    />
  );
}

function GroupBox({ group, on, onFlip }: { group: Group; on: boolean; onFlip: (on: boolean) => void }) {
  const { label, value, empty } = group;
  return (
    <label className={empty ? "cp-group off" : "cp-group"} title={value}>
      <input type="checkbox" checked={on} disabled={empty} onChange={(e) => onFlip(e.target.checked)} />
      <span>
        <b>{label}</b>
        <small>{value}</small>
      </span>
    </label>
  );
}

interface RecipientsProps {
  others: readonly Unit[];
  icon: string;
  /** Отбор сначала: модель устройства над источником, иначе его сервер */
  model: string | undefined;
  server: string;
  value: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
}
function Recipients({ others, icon, model, server, value, onChange }: RecipientsProps) {
  const t = useT();
  const domains = useDomains().data ?? [];
  const ownersOf = useOwners(others);
  const serverOf = (u: Unit) => ownersOf(u).server?.name ?? t("copy.noServer");
  const modelAbove = (u: Unit) => {
    const { owner } = ownersOf(u);
    return owner ? modelOf(owner) : "";
  };
  const placeOf = (u: Unit) => {
    const name = ownersOf(u).owner?.name;
    return [name, modelAbove(u), serverOf(u)].filter(Boolean).join(" · ");
  };
  const same = (v: string) => v;
  const facets: Facet[] = [
    { id: "model", label: t("contents.dim.model"), of: modelAbove, text: same },
    { id: "srv", label: t("contents.dim.server"), of: serverOf, text: same },
    {
      id: "domain",
      label: t("copyUnit.domains"),
      of: (u) => domains.find((d) => d.uid === u.domainId)?.name ?? "",
      text: same,
    },
  ];
  const [q, setQ] = useState("");
  const [own, setFilter] = useState<Filter | null>(null);
  const start = (): Filter => {
    // Фильтр, который никого не скрывает, не нужен
    const splits = (same: (u: Unit) => boolean) => others.some(same) && !others.every(same);
    if (model && splits((u) => modelAbove(u) === model)) return { model };
    return splits((u) => serverOf(u) === server) ? { srv: server } : {};
  };
  const filter = own ?? start();
  const found = others.filter((u) => matches(q, u.name, modelOf(u), placeOf(u)));
  const list = found.filter((u) => fits(u, facets, filter));
  const every = list.length > 0 && list.every((u) => value.has(u.uid));
  const pick = (units: readonly Unit[], on: boolean) => {
    const uids = new Set(units.map((u) => u.uid));
    onChange(new Set([...[...value].filter((id) => !uids.has(id)), ...(on ? uids : [])]));
  };
  const anchor = useRef("");
  const shift = useShift();
  const pickRow = (uid: string, on: boolean, range: boolean) => {
    const at = list.findIndex((u) => u.uid === uid);
    const from = range ? list.findIndex((u) => u.uid === anchor.current) : -1;
    pick(from < 0 ? list.slice(at, at + 1) : list.slice(Math.min(from, at), Math.max(from, at) + 1), on);
    anchor.current = uid;
  };
  const look = kindIcon(icon);
  const limited = q !== "" || Object.keys(filter).length > 0;
  return (
    <section className="cp-col cp-col-list">
      <FilterSearch
        value={q}
        placeholder={t("copyUnit.search")}
        onChange={setQ}
        on={Object.keys(filter).length > 0}
        has={varied(others, facets)}
        panel={(folded) => (
          <Facets
            className=""
            folded={folded}
            always
            max={4}
            list={found}
            of={others.length}
            facets={facets}
            filter={filter}
            onChange={setFilter}
            why={own ? undefined : filter["model"] === undefined ? "copyUnit.alikeServer" : "copyUnit.alikeModel"}
          />
        )}
      >
        <div className="cp-tools">
          <label className="cp-all">
            <input type="checkbox" checked={every} disabled={!list.length} onChange={() => pick(list, !every)} />
            <span>
              {t(every ? "copyUnit.drop" : limited ? "copy.pickShown" : "copyUnit.pickAll", { n: list.length })}
            </span>
          </label>
          <span className="sel-cnt">
            {t("copy.picked")} <b>{value.size}</b>
          </span>
        </div>
        <div className="cp-list">
          {list.map((u) => (
            <label
              key={u.uid}
              className="cp-row cp-pick"
              onClick={(e) => shiftOnRow(e, () => pickRow(u.uid, !value.has(u.uid), true))}
            >
              <input
                type="checkbox"
                checked={value.has(u.uid)}
                onChange={(e) => pickRow(u.uid, e.target.checked, shift.held(e.nativeEvent))}
                onKeyUp={shift.onKeyUp}
              />
              <span className="cp-name">
                {look && (
                  <span className={`ici ici-${icon}`}>
                    <Icon name={look} />
                  </span>
                )}{" "}
                {u.name}
              </span>
              <span className="cp-meta">
                {placeOf(u)}
                {ownersOf(u).server?.status?.link === "offline" && (
                  <>
                    {" · "}
                    <span className="bk-bad">{t("copy.serverOff")}</span>
                  </>
                )}
              </span>
            </label>
          ))}
          {!list.length && <div className="empty">{t("common.nothing")}</div>}
        </div>
      </FilterSearch>
      <p className="sub cp-hint">{t("copy.shift")}</p>
    </section>
  );
}
