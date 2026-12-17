import { useState } from "react";
import { modelOf } from "../../../core/units/modelOf";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDomains } from "../../../core/domain/domain";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { editWizard, type WizardDraft } from "./draft";
import { count, matches, type Dimension, type Picked } from "./facets";
import type { WizardPlan } from "./usePlan";

const SHOWN = 4;
const short = ({ properties: { short: n } }: Unit) =>
  (typeof n === "string" || typeof n === "number") && String(n).trim() ? `${n}. ` : "";
const toggle = (uids: readonly string[], on: boolean) =>
  editWizard(({ cameras }) => ({
    cameras: on ? [...new Set([...cameras, ...uids])] : cameras.filter((c) => !uids.includes(c)),
  }));

/** Шаг «На каких камерах». */
export function CamerasStep({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const domains = useDomains().data ?? [];
  const picked = draft.facets ?? {};
  const setPicked = (facets: Picked) => editWizard(() => ({ facets }));
  const { cameras, choice, names, why, query } = plan;
  const serverOf = (c: Unit) => names.servers.get(c.properties["serverId"]) ?? "";
  const chosen = new Set(draft.cameras);
  const refusals = new Map(choice ? cameras.map((c) => [c.uid, why(choice, c)]) : []);
  const dims: Dimension<Unit>[] = [
    { id: "fit", label: t("det.wz.dim.fit"), of: (c) => [t(refusals.get(c.uid) ? "det.wz.unfit" : "det.wz.fit")] },
    { id: "model", label: t("det.wz.dim.model"), of: (c) => [modelOf(c)] },
    { id: "server", label: t("det.wz.dim.server"), of: (c) => [serverOf(c)] },
    {
      id: "folder",
      label: t("det.wz.dim.folder"),
      // Одноимённые папки разных доменов — разные чипы
      of: (c) => (c.folders ?? []).filter((uid) => names.folders.has(uid)),
      name: (uid) => names.folders.get(uid) ?? uid,
    },
    {
      id: "domain",
      label: t("det.wz.dim.domain"),
      of: (c) => (c.domainId ? [c.domainId] : []),
      name: (uid) => domains.find((d) => d.uid === uid)?.name ?? uid,
    },
  ];
  const words = query.trim().toLocaleLowerCase();
  const found = cameras.filter((c) => {
    const text = [c.name, c.properties["ip"], modelOf(c), serverOf(c)].join(" ").toLocaleLowerCase();
    return text.includes(words) && matches(dims, c, picked);
  });
  const able = found.filter((c) => !refusals.get(c.uid)).map((c) => c.uid);
  const all = able.length > 0 && able.every((uid) => chosen.has(uid));
  return (
    <section className="cp-col cp-col-list">
      <div className="bk-sum bk-scope dc-scope">
        <div className="bk-scope-h">
          <button
            type="button"
            className={Object.keys(picked).length ? "stchip" : "stchip on"}
            onClick={() => setPicked({})}
          >
            <span className="stchip-lab">{t("det.wz.allCameras")}</span>
            <span className="stchip-cnt">{cameras.length}</span>
          </button>
          <span className="sub bk-scope-or">{t("det.wz.narrow")}</span>
        </div>
        {dims.map((dim) => (
          <Facet
            key={dim.id}
            dim={dim}
            values={count(dims, cameras, picked, dim)}
            on={picked[dim.id]}
            onPick={(value) => {
              const { [dim.id]: was, ...rest } = picked;
              setPicked(was === value ? rest : { ...rest, [dim.id]: value });
            }}
          />
        ))}
      </div>
      <div className="sq lan-sq cp-sq dc-q">
        <input
          type="text"
          value={query}
          placeholder={t("det.wz.search")}
          aria-label={t("det.wz.search")}
          onChange={(e) => plan.search(e.target.value)}
        />
      </div>
      <div className="cp-tools">
        <label className="cp-all">
          <input type="checkbox" checked={all} disabled={!able.length} onChange={() => toggle(able, !all)} />
          <span>{t(all ? "det.wz.unmark" : "det.wz.mark", { n: able.length })}</span>
        </label>
        <span className="dc-cnt">{t("det.wz.chosen", { n: chosen.size })}</span>
      </div>
      {plan.more && <p className="sub">{t("list.notAll")}</p>}
      <div className="cp-list">
        {found.map((c) => {
          const why = refusals.get(c.uid) ?? "";
          // Подходящая камера с таким детектором называет, каким по счёту будет новый
          const note = why || (choice ? plan.oneMore(choice, c) : "");
          const tip = (why && choice && plan.whyTip(choice, c)) || note;
          const on = chosen.has(c.uid);
          return (
            <label key={c.uid} className={why && !on ? "cp-row dc-off" : "cp-row"}>
              <input
                type="checkbox"
                checked={on}
                disabled={!!why && !on}
                onChange={(e) => toggle([c.uid], e.target.checked)}
              />
              <span className="cp-name">
                <span className="ici ici-camera">
                  <Icon name="cctv" />
                </span>{" "}
                {short(c)}
                {c.name}
              </span>
              <span className="cp-meta">
                {[modelOf(c) || "—", serverOf(c)].filter(Boolean).join(" · ")}
                {plan.world.offline.has(c.properties["serverId"]) && (
                  <>
                    {" "}
                    · <span className="bk-bad">{t("det.wz.no.offline")}</span>
                  </>
                )}
              </span>
              {note && (
                <span className="cp-note" title={tip}>
                  {note}
                </span>
              )}
            </label>
          );
        })}
        {!found.length && <div className="empty">{t(plan.ready ? "common.nothing" : "common.loading")}</div>}
      </div>
    </section>
  );
}

interface FacetProps {
  dim: Dimension<Unit>;
  values: readonly (readonly [string, number])[];
  on: string | undefined;
  onPick: (value: string) => void;
}
function Facet({ dim, values, on, onPick }: FacetProps) {
  const t = useT();
  const [more, setMore] = useState(false);
  if (values.length < 2 && on === undefined) return null;
  const shown = more || values.length <= SHOWN + 1 ? values : values.filter(([v], i) => i < SHOWN || v === on);
  return (
    <div className="bk-sum-row bk-facet">
      <span className="bk-facet-l">{dim.label}</span>
      {shown.map(([value, n]) => (
        <button
          key={value}
          type="button"
          className={value === on ? "stchip bk-chip on" : "stchip bk-chip"}
          aria-pressed={value === on}
          onClick={() => onPick(value)}
        >
          <span className="stchip-lab">{dim.name?.(value) ?? value}</span>
          <span className="stchip-cnt">{n}</span>
        </button>
      ))}
      {shown.length < values.length && (
        <button type="button" className="lk dl-more" onClick={() => setMore(true)}>
          {t("det.wz.more", { n: values.length - shown.length })}
        </button>
      )}
    </div>
  );
}
