import { useId, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useKept } from "../../core/kept";
import { useNav } from "../../core/nav/nav";
import { nodePlace } from "../../core/nav/usualTab";
import { EditSections } from "../../form/EditSections";
import { canSwitch, ENABLED, isOn as isUnitOn } from "../../form/enabled";
import { Facets, fits, varied, type Facet, type Filter } from "../../form/Facets";
import { Switch } from "../../form/Field";
import type { FieldSchema } from "../../form/schema";
import { replicationOf } from "../../form/storage/edge";
import { useRulesOf } from "../../form/storage/useRulesOf";
import { toast } from "../../ui/toasts";
import { useCameraSections } from "./useCameraSections";
import { useMark } from "../../tree/selection";
import { Button } from "../../ui/Button";
import { useKindNames } from "../../tree/contents/useKindNames";
import { FilterSearch } from "../../ui/FilterSearch";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { kindIcon } from "../../ui/kindIcon";
import { ModeLine } from "./ModeLine";
import { useCameraParts } from "./useChildren";

type State = "ok" | "bad" | "off";

/** Вкладка «Периферия»: датчики, реле, звук, встроенное хранилище. */
export function IoTab({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const system = useSystem();
  const list = useCameraParts(unit.uid)?.periphery;
  const driver = useCameraSections(unit, schema, "io");
  if (!list) return null;
  return (
    <>
      <ModeLine unit={unit} schema={schema} tab="io" />
      <EditSections
        unit={unit}
        page="camera.io"
        items={[
          {
            id: "list",
            title: t("cam.tab.io"),
            sum: String(list.length),
            mark: list.length > 0 && (
              <span className="sub" style={{ margin: 0 }}>
                {list.length}
              </span>
            ),
            kids: list.filter((u) => canSwitch(system, u)).map((u) => ({ unit: u, path: ENABLED })),
            body: (editing) =>
              list.length ? (
                <Periphery camera={unit} list={list} editing={editing} />
              ) : (
                <p className="sub">{t("cam.io.empty")}</p>
              ),
          },
          ...driver,
        ]}
      />
    </>
  );
}

const ALL: Filter = {};
function Periphery({ camera, list, editing }: { camera: Unit; list: Unit[]; editing: boolean }) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const drafts = useDrafts((s) => s.drafts);
  const [filter, setFilter] = useKept(`cam.io.${camera.uid}`, ALL);
  const [q, setQ] = useKept("cam.io.q", "", camera.uid);
  const mark = useMark();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const isOn = (u: Unit) => isUnitOn(u, drafts[u.uid]);
  const stateOf = (u: Unit): State => (!isOn(u) ? "off" : u.status?.link === "offline" ? "bad" : "ok");
  const label = (kind: string) => text(system.kinds.get(kind)?.label) || kind;
  const plural = useKindNames();
  const facets: Facet[] = [
    { id: "kind", label: t("cam.io.types"), of: (u) => u.kind, text: plural },
    { id: "state", label: t("cam.io.states"), of: stateOf, text: (v) => t(`cam.io.${v as State}`) },
  ];
  const found = list.filter((u) => matches(q, u.name, label(u.kind)));
  const visible = found.filter((u) => fits(u, facets, filter));
  // Строку скрыл фильтр — действие её не коснётся
  const chosen = editing ? visible.filter((u) => picked.has(u.uid)) : [];
  const enable = (on: boolean) => {
    const able = chosen.filter((u) => canSwitch(system, u));
    able.forEach((u) => editUnit(u, ENABLED, on));
    toast(t(on ? "cam.io.enabled" : "cam.io.disabled", { n: able.length }));
  };
  const toggle = (uid: string) =>
    setPicked((was) => {
      const next = new Set(was);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  return (
    <>
      <FilterSearch
        value={q}
        placeholder={t("access.findObject")}
        onChange={setQ}
        on={Object.keys(filter).length > 0}
        has={varied(list, facets)}
        panel={(folded) => (
          <Facets
            className=""
            folded={folded}
            always
            list={found}
            of={list.length}
            facets={facets}
            filter={filter}
            onChange={setFilter}
          />
        )}
      />
      <div className="pf-bar">
        {chosen.length ? (
          <>
            <span className="sub">{t("cam.io.picked", { n: chosen.length })}</span>
            <Button small onClick={() => enable(true)}>
              {t("cam.io.enable")}
            </Button>
            <Button small onClick={() => enable(false)}>
              {t("cam.io.disable")}
            </Button>
            <Button
              small
              onClick={() => {
                mark(
                  chosen.map((u) => u.uid),
                  true,
                  { fresh: true },
                );
                // Отмечен один — его карточка, как в старой; несколько — выборка. Вкладка — та же, что у камеры:
                // у объекта её нет — первая его вкладка, как в старой («Репликация» встроенного хранилища)
                if (chosen.length === 1 && chosen[0])
                  go({ ...nodePlace(place, chosen[0].uid), ...(place.tab !== undefined && { tab: place.tab }) });
              }}
            >
              {t("cam.io.inTree")}
            </Button>
            <button type="button" className="lk lk-act" onClick={() => setPicked(new Set())}>
              {t("cam.io.unpick")}
            </button>
          </>
        ) : (
          <span className="sub">{t("cam.io.check")}</span>
        )}
      </div>
      <table className="pf-tbl">
        <thead>
          <tr>
            <th className="pf-c">
              <input
                type="checkbox"
                aria-label={t("cam.io.pickAll")}
                checked={visible.length > 0 && chosen.length === visible.length}
                disabled={!editing || !visible.length}
                onChange={(e) => setPicked(new Set(e.target.checked ? visible.map((u) => u.uid) : []))}
              />
            </th>
            <th>{t("cam.io.name")}</th>
            <th>{t("cam.io.type")}</th>
            <th>{t("cam.io.state")}</th>
            <th className="pf-c">{t("cam.io.on")}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((u) => (
            <PeripheryRow
              key={u.uid}
              camera={camera}
              unit={u}
              type={label(u.kind)}
              state={stateOf(u)}
              editing={editing}
              picked={picked.has(u.uid)}
              onPick={() => toggle(u.uid)}
              onSwitch={canSwitch(system, u) ? () => editUnit(u, ENABLED, !isOn(u)) : null}
            />
          ))}
          {!visible.length && (
            <tr>
              <td className="empty" colSpan={5}>
                {t("common.nothing")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="sub" style={{ marginBlockStart: 8 }}>
        {t("cam.io.note")}
      </p>
    </>
  );
}

/** Что с репликацией встроенного хранилища. */
function EdgeNote({ camera, edge }: { camera: Unit; edge: Unit }) {
  const t = useT();
  const rules = useRulesOf([camera])(camera.uid).filter((r) => r.action === "replicate").length;
  const text = replicationOf(edge.properties["replication"]).all
    ? t("cam.io.repAll")
    : rules
      ? t("cam.io.repRules", { n: rules })
      : t("cam.io.repOff");
  return <span className="sub"> · {text}</span>;
}

interface RowProps {
  camera: Unit;
  unit: Unit;
  type: string;
  state: State;
  editing: boolean;
  picked: boolean;
  onPick: () => void;
  onSwitch: (() => void) | null;
}
function PeripheryRow({ camera, unit, type, state, editing, picked, onPick, onSwitch }: RowProps) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const { kinds } = system;
  const edge = isOf(system, unit.kind, "vms.edge/1");
  const go = useNav((s) => s.go);
  const icon = kindIcon(kinds.get(unit.kind)?.icon ?? unit.kind);
  return (
    <tr className={picked ? "pf-on" : undefined}>
      <td className="pf-c">
        <input
          type="checkbox"
          checked={editing && picked}
          disabled={!editing}
          aria-label={unit.name}
          onChange={onPick}
        />
      </td>
      <td>
        <button
          type="button"
          className="pf-nm"
          onClick={() => go({ app: "hw", node: unit.uid, tab: edge ? "rep" : "gen" }, { link: true })}
        >
          {icon ? <Icon name={icon} /> : <span className={`ici ici-${unit.kind}`}>•</span>}
          <span id={id}>{unit.name}</span>
        </button>
      </td>
      <td className="sub">{type}</td>
      <td>
        <span className={`pf-st ${state}`}>{t(`cam.io.${state}`)}</span>
        {edge && state !== "off" && <EdgeNote camera={camera} edge={unit} />}
      </td>
      <td className="pf-c">
        {onSwitch && <Switch on={state !== "off"} labelId={id} disabled={!editing} onChange={onSwitch} />}
      </td>
    </tr>
  );
}
