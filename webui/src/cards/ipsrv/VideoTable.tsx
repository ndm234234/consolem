import { useId, useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useKeptQuery } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { canSwitch, ENABLED, isOn } from "../../form/enabled";
import { Facets, fits, varied, type Facet, type Filter } from "../../form/Facets";
import { Switch } from "../../form/Field";
import { useNames } from "../../form/RefField";
import { clearSelection, showSelection, useMark, useSelection } from "../../tree/selection";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { FilterSearch } from "../../ui/FilterSearch";
import { toast } from "../../ui/toasts";
import { LinkCell, Signal } from "./LinkCell";
import { channelNo } from "./parts";
import { recordOf, shownMode, useModeText } from "./record";

const WIDTHS = [36, 60, undefined, 98, 122, 130, 110, 88];

/** «Видеоканалы»: камеры регистратора. Отметки — те же, что в дереве: по ним работает «Настроить отмеченные». */
export function VideoTable({ cameras }: { cameras: readonly Unit[] }) {
  const t = useT();
  const system = useSystem();
  const modeText = useModeText();
  const drafts = useDrafts((s) => s.drafts);
  const mark = useMark();
  const go = useNav((s) => s.go);
  const ids = useSelection((s) => s.ids);
  const [query, setQuery] = useKeptQuery("ipsch");
  const [filter, setFilter] = useState<Filter>({});
  const names = useNames([...new Set(cameras.flatMap((c) => [...foldersOf(c), ...archiveOf(c)]))]);
  const isCameraOn = (c: Unit) => isOn(c, drafts[c.uid]);
  const facets: Facet[] = [
    {
      id: "state",
      label: t("ips.facet.state"),
      of: (c) => (!isCameraOn(c) ? "off" : c.status?.link === "offline" ? "lost" : "run"),
      text: (v) => t(`ips.state.${v as "off" | "lost" | "run"}`),
    },
    {
      id: "folder",
      label: t("ips.facet.folder"),
      of: (c) => foldersOf(c)[0] ?? "none",
      text: (v) => (v === "none" ? t("ips.noFolder") : (names.get(v) ?? v)),
    },
    {
      id: "rec",
      label: t("ips.facet.rec"),
      of: (c) => shownMode(recordOf(c, drafts[c.uid])),
      text: modeText,
    },
    { id: "res", label: t("ips.facet.res"), of: (c) => text(c.properties["res"]), text: (v) => v },
    {
      id: "ptz",
      label: t("ips.facet.ptz"),
      of: (c) => (c.properties["ptz"] === true ? "yes" : "no"),
      text: (v) => t(`ips.ptz.${v as "yes" | "no"}`),
    },
  ];
  const found = cameras.filter((c) => matches(query, c.name, c.properties["short"] ?? "", channelNo(c)));
  const rows = found.filter((c) => fits(c, facets, filter));
  const picked = cameras.filter((c) => ids.has(c.uid));
  const pick = (list: readonly Unit[], on: boolean) => {
    mark(
      list.map((c) => c.uid),
      on,
    );
  };
  const setUp = () => {
    const [only] = picked;
    if (only && picked.length === 1) {
      go({ app: "hw", node: only.uid, tab: "gen" }, { link: true });
      return;
    }
    mark(
      picked.map((c) => c.uid),
      true,
      { fresh: true },
    );
    showSelection();
  };
  const enable = (on: boolean) => {
    const list = picked.filter((c) => canSwitch(system, c) && isCameraOn(c) !== on);
    list.forEach((c) => editUnit(c, ENABLED, on));
    const said = list.length ? (on ? "ips.enabled" : "ips.disabled") : on ? "ips.allOn" : "ips.allOff";
    toast(t(said, { n: list.length }));
  };
  return (
    <>
      <FilterSearch
        value={query}
        placeholder={t("ips.findChannel")}
        onChange={setQuery}
        on={Object.keys(filter).length > 0}
        has={varied(cameras, facets)}
        panel={(folded) => (
          <Facets
            className=""
            folded={folded}
            always
            max={6}
            list={found}
            of={cameras.length}
            facets={facets}
            filter={filter}
            onChange={setFilter}
          />
        )}
      />
      {query.trim() && <p className="sub">{t("disc.shown", { n: rows.length, m: cameras.length })}</p>}
      {picked.length > 0 && (
        <div className="ips-sel">
          <span>
            <FormattedMessage
              id="ips.picked"
              values={{ n: picked.length, total: cameras.length, b: (x: ReactNode) => <b key="n">{x}</b> }}
            />
          </span>
          <Button small onClick={() => enable(true)}>
            {t("cam.io.enable")}
          </Button>
          <Button small onClick={() => enable(false)}>
            {t("cam.io.disable")}
          </Button>
          <Button small primary onClick={setUp}>
            {t("ips.setUp")}
          </Button>
          <button type="button" className="lk lk-act" onClick={clearSelection}>
            {t("cam.io.unpick")}
          </button>
        </div>
      )}
      <div className="ips-ch-wrap">
        <table className="lan-tbl ips-ch">
          <colgroup>
            {WIDTHS.map((width, i) => (
              <col key={i} style={{ width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="lan-chk">
                <input
                  type="checkbox"
                  aria-label={t("cam.io.pickAll")}
                  checked={rows.length > 0 && rows.every((c) => ids.has(c.uid))}
                  onChange={(e) => pick(rows, e.target.checked)}
                />
              </th>
              <th className="ips-no">{t("ips.col.channel")}</th>
              <th>{t("ips.col.camera")}</th>
              <th className="ips-st">{t("ips.col.state")}</th>
              <th>{t("ips.col.folder")}</th>
              <th>{t("ips.col.stream")}</th>
              <th>{t("ips.col.rec")}</th>
              <th className="ips-sw">{t("ips.col.on")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <Row key={c.uid} unit={c} names={names} picked={ids.has(c.uid)} onPick={(on) => pick([c], on)} />
            ))}
            {!rows.length && (
              <tr>
                <td className="empty" colSpan={WIDTHS.length}>
                  {t("common.nothing")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="ips-foot">{t("ips.videoNote")}</div>
    </>
  );
}

interface RowProps {
  unit: Unit;
  names: ReadonlyMap<string, string>;
  picked: boolean;
  onPick: (on: boolean) => void;
}
function Row({ unit, names, picked, onPick }: RowProps) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const modeText = useModeText();
  const go = useNav((s) => s.go);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const on = isOn(unit, draft);
  const { res, fps, codec, short, ptz } = unit.properties;
  const folders = foldersOf(unit);
  const rec = recordOf(unit, draft);
  const { archiveId } = rec;
  const archive = names.get(archiveId) ?? "";
  const stream = [text(res).replaceAll("x", "×"), typeof fps === "number" && t("ips.fps", { n: fps })];
  return (
    <tr
      data-unit={unit.uid}
      className={[!on && "off", picked && "ts-on"].filter(Boolean).join(" ")}
      onClick={() => go({ app: "hw", node: unit.uid, tab: "gen" }, { link: true })}
    >
      <td className="lan-chk" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={picked}
          aria-label={t("ips.pick", { name: unit.name })}
          onChange={(e) => onPick(e.target.checked)}
        />
      </td>
      <td className="ips-no">{channelNo(unit)}</td>
      <LinkCell unit={unit} id={id}>
        {ptz === true && (
          <span className="ips-ptz" role="img" title={t("ips.ptz")} aria-label={t("ips.ptz")}>
            <Icon name="move" size={12} />
          </span>
        )}
        <small>{text(short)}</small>
      </LinkCell>
      <td className="ips-st">
        <Signal unit={unit} on={on} />
      </td>
      <td>
        {folders[0] ? (names.get(folders[0]) ?? "…") : <span className="cs-empty">{t("ips.notSet")}</span>}
        {folders.length > 1 && <span className="sub"> +{folders.length - 1}</span>}
      </td>
      <td title={text(codec)}>{stream.filter(Boolean).join(" · ") || "—"}</td>
      <td title={archive}>
        {!archiveId ? (
          <span className="cs-empty">{t("ips.notRecorded")}</span>
        ) : (
          [modeText(shownMode(rec)), archive].filter(Boolean).join(" · ")
        )}
      </td>
      <td className="ips-sw" onClick={(e) => e.stopPropagation()}>
        <Switch
          on={on}
          labelId={id}
          disabled={!canSwitch(system, unit)}
          onChange={() => editUnit(unit, ENABLED, !on)}
        />
      </td>
    </tr>
  );
}

const text = (v: unknown) => (typeof v === "string" ? v : "");
const foldersOf = (c: Unit) => c.folders ?? [];
const archiveOf = ({ properties: { archiveId } }: Unit) => (typeof archiveId === "string" ? [archiveId] : []);
