import { modelOf } from "../../../core/units/modelOf";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDomains } from "../../../core/domain/domain";
import { useT } from "../../../core/i18n/I18n";
import { useFolders } from "../../../core/units/useFolders";
import { usePlacePages } from "../../../core/variant";
import { FilterSearch } from "../../../ui/FilterSearch";
import { Icon } from "../../../ui/Icon";
import { editWizard, type WizardDraft } from "./draft";
import { Facets, fits, varied, type Facet, type Filter } from "../../Facets";
import type { WizardPlan } from "./usePlan";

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
  const setPicked = (facets: Filter) => editWizard(() => ({ facets }));
  const { cameras, choice, names, why, query } = plan;
  const serverOf = (c: Unit) => names.servers.get(c.properties["serverId"]) ?? "";
  const chosen = new Set(draft.cameras);
  const refusals = new Map(choice ? cameras.map((c) => [c.uid, why(choice, c)]) : []);
  const same = (v: string) => v;
  const tree = useFolders();
  // Папка — вместе с подпапками, как на её странице
  const nested = usePlacePages();
  const facets: Facet[] = [
    {
      id: "fit",
      label: t("det.wz.dim.fit"),
      of: (c) => t(refusals.get(c.uid) ? "det.wz.unfit" : "det.wz.fit"),
      text: same,
    },
    { id: "model", label: t("det.wz.dim.model"), of: modelOf, text: same },
    { id: "server", label: t("det.wz.dim.server"), of: serverOf, text: same },
    {
      id: "folder",
      label: t("det.wz.dim.folder"),
      // Одноимённые папки разных доменов — разные чипы
      of: (c) => {
        const own = (c.folders ?? []).filter((uid) => names.folders.has(uid));
        return nested ? [...new Set(own.flatMap((uid) => tree.chain(uid).map((f) => f.uid)))] : own;
      },
      text: (uid) => names.folders.get(uid) ?? uid,
    },
    {
      id: "domain",
      label: t("det.wz.dim.domain"),
      of: (c) => c.domainId ?? "",
      text: (uid) => domains.find((d) => d.uid === uid)?.name ?? uid,
    },
  ];
  const words = query.trim().toLocaleLowerCase();
  const worded = cameras.filter((c) =>
    [c.name, c.properties["ip"], modelOf(c), serverOf(c)].join(" ").toLocaleLowerCase().includes(words),
  );
  const found = worded.filter((c) => fits(c, facets, picked));
  const able = found.filter((c) => !refusals.get(c.uid)).map((c) => c.uid);
  const all = able.length > 0 && able.every((uid) => chosen.has(uid));
  return (
    <section className="cp-col cp-col-list">
      <FilterSearch
        value={query}
        placeholder={t("det.wz.search")}
        onChange={(text) => plan.search(text)}
        on={Object.keys(picked).length > 0}
        has={varied(cameras, facets)}
        panel={(folded) => (
          <Facets
            className=""
            folded={folded}
            always
            max={4}
            list={worded}
            of={cameras.length}
            facets={facets}
            filter={picked}
            onChange={setPicked}
            why={picked["folder"] !== undefined && picked["folder"] === draft.from ? "det.wz.fromFolder" : undefined}
          />
        )}
      >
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
      </FilterSearch>
    </section>
  );
}
